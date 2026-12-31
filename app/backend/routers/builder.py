import asyncio
import json
import logging
import os
from datetime import datetime, timezone
from contextlib import ExitStack, asynccontextmanager
from contextvars import ContextVar
from time import monotonic
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from pydantic import Field, StringConstraints
from sqlalchemy import select, update
from sqlalchemy.exc import SQLAlchemyError

from core.database import db_manager
from dependencies.auth import get_current_user
from models.auth import User
from models.builder_projects import BuilderProjects as Project
from models.builder_records import BuilderRecords as Record
from services.builder_ai import generate, plan
from services.starter_archive import extract, TITLES
from routers import resume as resumes
from pydantic import ValidationError
from time import time
from services.builder_context import active_context, answer_intent, intent
from typing import Literal
from services.builder_versions import artifact, digest, executable, is_sandbox, metadata, profile_for, selected
from services.builder_runner import (
    POLICY, SLOT, RunnerError, clean_json, encode_json, ensure_binding, invoke_active,
    probe_candidate, runtime_profile, validate_dispatch,
)
from services.builder_rules import Operation, Strict

logger = logging.getLogger(__name__)
trace = ContextVar('builder_trace', default='local')
stage = ContextVar('builder_stage', default='AUTH')


class BuilderRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def traced(request: Request):
            ref = uuid4().hex[:12]
            token = trace.set(ref)
            phase = stage.set('AUTH')
            start = monotonic()
            status = 500
            try:
                response = await handler(request)
                status = response.status_code
                response.headers['X-Builder-Trace'] = ref
                return response
            except HTTPException as exc:
                status = exc.status_code
                if status >= 500:
                    raise HTTPException(status, f'{exc.detail} [{stage.get()}-{ref}]') from None
                raise
            except RequestValidationError:
                status = 422
                raise
            except Exception as exc:
                logger.error('builder ref=%s stage=%s exception=%s', ref, stage.get(), type(exc).__name__)
                raise HTTPException(500, f'项目请求失败，请保留诊断编号 [{stage.get()}-{ref}]') from None
            finally:
                logger.info('builder ref=%s method=%s route=%s stage=%s status=%s ms=%d',
                            ref, request.method, self.path, stage.get(), status, (monotonic()-start)*1000)
                trace.reset(token)
                stage.reset(phase)
        return traced


router = APIRouter(prefix='/api/v1/builder', tags=['builder'], route_class=BuilderRoute)
Owner = Annotated[User, Depends(get_current_user)]


@asynccontextmanager
async def store(write=False):
    stage.set('DB_WRITE' if write else 'DB_READ')
    try:
        async with db_manager.session() as db:
            try:
                yield db
                if write:
                    await db.commit()
            except BaseException:
                try:
                    await db.rollback()
                except Exception:
                    pass
                raise
    except (SQLAlchemyError, OSError, TimeoutError) as exc:
        cause = getattr(exc, 'orig', exc)
        logger.error('builder ref=%s stage=%s exception=%s sqlstate=%s', trace.get(), stage.get(),
                     type(cause).__name__, getattr(cause, 'sqlstate', None))
        raise HTTPException(503, '项目数据库暂时不可用，请稍后重试。') from None


class Idea(Strict):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class Repair(Strict):
    action: str = Field(min_length=1, max_length=160)
    expected: str = Field(min_length=1, max_length=200)
    actual: str = Field(min_length=1, max_length=200)
    diagnostic: Literal['unknown','no-request','validation','revision','version','saved','saved-no-render','runtime','unavailable','cancelled'] = 'unknown'


class Change(Idea):
    revision: int = Field(ge=0)
    repair: Repair | None = None


DEV_ROLLOUT = 'BUILDER_SANDBOX_ROLLOUT'


def environment():
    return os.environ.get('ENVIRONMENT', 'dev') or 'dev'


def sandbox_rollout_enabled():
    """Server-only development gate. Off unless explicitly enabled outside production."""
    if environment().lower() in ('prod', 'production'):
        return False
    if (os.environ.get('WEB_CONCURRENCY') or '1').strip() not in ('', '1'):
        return False
    return os.environ.get(DEV_ROLLOUT, '').strip().lower() in ('1', 'true', 'yes', 'on')


def sandbox_execution_enabled():
    """One runtime-execution gate for sandbox open, actions, probes and restores."""
    return sandbox_rollout_enabled()


def require_sandbox_execution():
    if not sandbox_execution_enabled():
        raise HTTPException(409, 'The sandbox runtime is disabled in this deployment. Source, history and export remain available.')


@asynccontextmanager
async def fenced_store():
    # A fence entered after reading the row must outlive commit or rollback.
    with ExitStack() as fence:
        try:
            async with store(True) as db:
                yield db, fence
        except RunnerError as exc:
            raise HTTPException(exc.status, str(exc)) from None


async def settle_write(write):
    """The transaction task owns its fence even if the HTTP request is cancelled."""
    task = asyncio.create_task(write)
    try:
        return await asyncio.shield(task)
    except asyncio.CancelledError:
        def observe_result(done):
            if not done.cancelled() and done.exception() is not None:
                logger.info('Interrupted runtime request did not commit: %s', type(done.exception()).__name__)
        task.add_done_callback(observe_result)
        raise


async def compare_project_body(db, row, owner, pid, p):
    result = await db.execute(
        update(Project)
        .where(Project.project_key == pid, Project.user_id == owner, Project.body == row.body)
        .values(body=json.dumps(p), updated_at=datetime.now(timezone.utc)))
    return result.rowcount == 1


async def remember_lease(owner, pid, session, lease):
    """Do not let an obsolete open overwrite the current project's binding."""
    async with fenced_store() as (db, fence):
        row, p = await load(db, owner, pid, lease['revision'], lock=True)
        if not is_sandbox_project(p):
            raise HTTPException(409, 'This project does not use the backend sandbox.')
        fence.enter_context(SLOT.lease_fence(owner, environment(), session, pid, lease['generation'], lease['epoch']))
        runtime = binding_for(p, owner, pid)
        runtime['lease'] = lease['generation']
        runtime['lease_epoch'] = lease['epoch']
        if not await compare_project_body(db, row, owner, pid, p):
            raise HTTPException(409, 'The project changed while opening the runtime. Reopen the app.')


async def revoke_lease(owner, pid, epoch, generation=None):
    """Durably revoke a stored lease epoch; never revoke a newer lease."""
    try:
        async with store(True) as db:
            row, p = await load(db, owner, pid, lock=True)
            if not is_sandbox_project(p):
                return
            runtime = p.get('runtime') if isinstance(p.get('runtime'), dict) else {}
            current = int(runtime.get('lease') or 0)
            if not current:
                return
            if generation is not None and current != generation:
                return
            runtime['lease'] = 0
            runtime['lease_epoch'] = int(epoch)
            p['runtime'] = runtime
            await compare_project_body(db, row, owner, pid, p)
    except HTTPException:
        pass


async def probe_sandbox(owner, session, source, manifest, profile):
    """Probe through the slot and durably revoke whichever lease the drain released."""
    before = SLOT.epoch_now()
    previous = SLOT.identity()
    try:
        return await probe_candidate(owner, session, source, manifest, profile, environment())
    finally:
        after = SLOT.epoch_now()
        if after != before and previous is not None:
            await revoke_lease(previous['owner'], previous['app_id'], after, previous['lease'])


async def load(db, owner, pid, revision=None, lock=False):
    query = select(Project).where(Project.user_id == owner, Project.project_key == pid)
    row = await db.scalar(query.with_for_update() if lock else query)
    if row is None:
        raise HTTPException(404, '未找到项目。')
    p = json.loads(row.body)
    if is_sandbox_project(p):
        runtime = p.get('runtime') if isinstance(p.get('runtime'), dict) else {}
        if runtime.get('environment') != environment():
            raise HTTPException(404, '未找到项目。')
        if runtime.get('owner_id') != owner or runtime.get('app_id') != pid:
            raise HTTPException(409, 'Project binding does not match this workspace.')
    if revision is not None and p['revision'] != revision:
        raise HTTPException(409, '项目版本已更新，请刷新页面。')
    return row, p


async def records(db, owner, pid):
    rows = await db.scalars(select(Record).where(Record.user_id == owner, Record.project_key == pid).order_by(Record.id.desc()))
    return [dict(id=row.record_key, **json.loads(row.body)) for row in rows]


def view(p):
    p.pop('staged', None)
    versions = p.pop('versions')
    latest = versions[-1] if versions else {}
    private = p.pop('private_draft', None)
    p.pop('runtime', None)
    p.pop('active', None)
    if p.get('starter') and p['revision'] == 1:
        return dict(**p, files=latest['files'], execution='pinned', draft=private['draft_id'] if private else None)
    p.pop('starter', None)
    p.pop('values', None)
    history = [item for n, v in enumerate(versions, 1) if (item := metadata(p, n, v))]
    execution = p.pop('execution', 'isolated-vm')
    return dict(**p, files=latest.get('files'), artifact=artifact(latest), history=history, execution=execution)


def is_sandbox_project(p):
    return p.get('execution') == 'app-sandbox'


def binding_for(p, owner, pid):
    runtime = p.get('runtime')
    if not isinstance(runtime, dict):
        runtime = ensure_binding(environment(), owner, pid)
        p['runtime'] = runtime
    return runtime


@router.get('')
async def projects(user: Owner):
    async with store() as db:
        rows = await db.execute(select(Project.project_key, Project.title, Project.body).where(Project.user_id == user.id).order_by(Project.id.desc()))
        out = []
        for k, t, body in rows:
            try:
                p = json.loads(body)
            except ValueError:
                continue
            if is_sandbox_project(p):
                runtime = p.get('runtime') if isinstance(p.get('runtime'), dict) else {}
                if runtime.get('environment') != environment() or runtime.get('owner_id') != user.id or runtime.get('app_id') != k:
                    continue
            out.append(dict(id=k, title=t))
        return out


@router.post('')
async def create(body: Idea, user: Owner):
    execution = 'app-sandbox' if sandbox_rollout_enabled() else 'isolated-vm'
    p = dict(id=str(uuid4()), title=body.text[:60], idea=body.text, messages=[], revision=0, versions=[],
             execution=execution)
    if execution == 'app-sandbox':
        p['runtime'] = ensure_binding(environment(), user.id, p['id'])
    async with store(True) as db:
        db.add(Project(user_id=user.id, project_key=p['id'], title=p['title'], body=json.dumps(p)))
    return view(p)


@router.post('/starters/{sid}')
async def import_starter(sid: str, user: Owner):
    files = extract(sid)
    title = TITLES[sid]
    pid = str(uuid4())
    project_data = dict(id=pid, title=title, idea=title, starter=sid, revision=1, messages=[],
                        versions=[dict(title=title, files=files)], values={})
    async with store(True) as db:
        db.add(Project(user_id=user.id, project_key=pid, title=title, body=json.dumps(project_data)))
    return {'id':pid}


class StarterState(Strict):
    value: str = Field(max_length=8000)


@router.post('/{pid}/state')
async def starter_state(pid: str, body: StarterState, user: Owner):
    async with store(True) as db:
        row, p = await load(db, user.id, pid, 1, lock=True)
        if p.get('starter') == 'snake' and body.value.isdecimal() and len(body.value) <= 3:
            p['values']['demo:best'] = str(max(int(body.value), int(p['values'].get('demo:best', 0))))
        elif p.get('starter') == 'calculator':
            try:
                history = json.loads(body.value)
            except ValueError:
                history = None
            if not isinstance(history, list) or len(history)>60 or not all(isinstance(v,str) for v in history):
                raise HTTPException(422,'Invalid calculation history.')
            p['values']['demo:math'] = body.value
        else:
            raise HTTPException(409,'Unavailable starter operation.')
        row.body = json.dumps(p)
    return {'saved':True}


@router.post('/{pid}/resume/{action}')
async def project_resume(pid: str, action: str, payload: dict, request: Request, user: Owner):
    async with store() as db:
        _, p = await load(db, user.id, pid, 1)
        if p.get('starter') != 'draftline-resume':
            raise HTTPException(403, 'This project does not have a résumé service.')
        binding = p.get('private_draft')
    try:
        if action == 'build':
            body = resumes.BuildResumeRequest.model_validate(payload)
            async with store() as db:
                result = await resumes.build_content(body, request, db, demo=True)
            token = result.pop('access_token')
            async with store(True) as db:
                row, current = await load(db, user.id, pid, 1, lock=True)
                current['private_draft'] = dict(draft_id=result['draft_id'], access_token=token)
                row.body = json.dumps(current)
            return result
        if not binding or payload.get('draft_id') != binding['draft_id']:
            raise HTTPException(404, 'No matching draft in this project.')
        handlers = {'answer': (resumes.AnswerRequest, resumes.answer_questions),
                    'load': (resumes.DraftTokenRequest, resumes.get_draft),
                    'save': (resumes.UpdateDraftRequest, resumes.update_draft),
                    'delete': (resumes.DraftTokenRequest, resumes.delete_draft),
                    'export': (resumes.ExportRequest, resumes.demo_export)}
        if action not in handlers:
            raise HTTPException(404, 'Unknown résumé action.')
        schema, handler = handlers[action]
        body = schema.model_validate({**payload, **binding})
        async with store() as db:
            result = await handler(body, db)
        if action == 'delete':
            async with store(True) as db:
                row, current = await load(db, user.id, pid, 1, lock=True)
                if current.get('private_draft') == binding:
                    current.pop('private_draft')
                    row.body = json.dumps(current)
        return result
    except ValidationError:
        raise HTTPException(422, 'Check your résumé fields and selected layout.') from None


@router.get('/{pid}')
async def project(pid: str, user: Owner):
    async with store() as db:
        _, p = await load(db, user.id, pid)
        if is_sandbox_project(p):
            return dict(**view(p), records=[])
        return dict(**view(p), records=await records(db, user.id, pid))


class Selection(Strict):
    key: str = Field(max_length=130)


class Restore(Selection):
    revision: int = Field(ge=1)
    session: str | None = Field(default=None, min_length=8, max_length=64, pattern=r'^[A-Za-z0-9_-]+$')


@router.post('/{pid}/export')
async def export_revision(pid: str, body: Selection, user: Owner):
    async with store() as db:
        _, p = await load(db, user.id, pid)
        _, version = selected(p, body.key)
        return dict(files=version['files'], artifact=artifact(version), executable=executable(version))


def interrupt_abandoned(p, *, restoring=False):
    last = p['messages'][-1] if p['messages'] else {}
    state = last.get('state')
    if state not in ('planning','planned','generating','staged'):
        return
    if (restoring or state in ('planning','generating')) and time()-last.get('updated',0)<240:
        raise HTTPException(409, 'Another build is already running.')
    p.pop('staged', None)
    last.update(state='failed', error='The previous build was interrupted.')
    last.setdefault('events', []).append('Build interrupted')


@router.post('/{pid}/restore')
async def restore(pid: str, body: Restore, user: Owner):
    async with store() as db:
        _, probe_p = await load(db, user.id, pid, body.revision)
        sandbox = is_sandbox_project(probe_p)
        n, version = selected(probe_p, body.key)
        if n >= probe_p['revision']:
            raise HTTPException(409, 'Select an earlier revision.')
        if sandbox:
            require_sandbox_execution()
            if not is_sandbox(version.get('files')):
                raise HTTPException(409, 'Select an earlier sandbox revision.')
            if not executable(version):
                raise HTTPException(409, 'This revision was built for a different runtime profile and cannot be restored here.')
            if not body.session:
                raise HTTPException(422, 'A workspace session is required to probe a sandbox revision.')
    if sandbox:
        try:
            # Through the single slot: releases the active Store, probes with synthetic data only.
            await probe_sandbox(user.id, body.session, version['files']['server.js'],
                                version['files']['manifest.json'], profile_for(version))
        except RunnerError as exc:
            raise HTTPException(exc.status if exc.status in (409, 503) else 422,
                                f'Restored source failed the sandbox probe: {exc}') from None
    async with store(True) as db:
        row, p = await load(db, user.id, pid, body.revision, lock=True)
        if is_sandbox_project(p) != sandbox:
            raise HTTPException(409, 'Project changed. Reload and retry.')
        n, version = selected(p, body.key)
        if n >= p['revision']:
            raise HTTPException(409, 'Select an earlier revision.')
        interrupt_abandoned(p, restoring=True)
        p['versions'].append({**version, 'parent_revision': n, 'restored_from': n})
        p['revision'] += 1
        if sandbox:
            runtime = binding_for(p, user.id, pid)
            runtime['generation'] = int(runtime.get('generation', 0)) + 1
        p['title'] = row.title = version['title']
        note = f'Restored revision {n}. Use this source as the base, not superseded changes.'
        p['messages'].append(dict(job=str(uuid4()), request=note, state='saved', revision=p['revision'],
                                  events=['Revision saved'], files=list(version['files']), updated=time()))
        p['requirements'], _ = active_context(p, n)
        row.body = json.dumps(p)
        if sandbox:
            return dict(**view(p), records=[])
        return dict(**view(p), records=await records(db, user.id, pid))


class Job(Strict):
    job: str = Field(min_length=36, max_length=36)
    revision: int = Field(ge=0)
    session: str | None = Field(default=None, min_length=8, max_length=64, pattern=r'^[A-Za-z0-9_-]+$')


def context_for(p, text):
    history = p['messages']
    if history and history[-1].get('state') == 'generating':
        history = history[:-1]
    requirements, recent = active_context(p,p['revision'])
    context = dict(idea=p['idea'], request=text, requirements=requirements[-12:],
                   recent=recent[-8:], revision=p['revision'], current=p['versions'][-1] if p['versions'] else None,
                   sandbox=is_sandbox_project(p))
    if p.get('starter') and p['revision'] == 1:
        context['current'] = {'title':p['title'], 'files':{k:v for k,v in context['current']['files'].items() if k in ('Demo.tsx','Index.tsx','ResumeStudio.tsx')}}
    if history and history[-1].get('state') == 'question':
        prior = history[-1]
        chain = list(prior.get('chain') or []) + [dict(question=prior.get('plan', {}).get('question', ''), answer=text)]
        context['clarification'] = dict(original=prior.get('original', prior['request']), question=chain[-1]['question'],
                                        answer=text, chain=chain, repair=prior.get('repair'))
    return context


def last_job(p, job):
    if not p['messages'] or p['messages'][-1].get('job') != job:
        raise HTTPException(409, 'A newer request has replaced this build. Reload to continue.')
    return p['messages'][-1]


async def progress(owner, pid, job, event, **fields):
    async with store(True) as db:
        row, p = await load(db, owner, pid, lock=True)
        turn = last_job(p, job)
        if event not in turn['events']:
            turn['events'].append(event)
        turn.update(fields, updated=time())
        row.body = json.dumps(p)
        return turn


async def failure(owner, pid, job, exc):
    detail = exc.detail if isinstance(exc, HTTPException) else 'Could not complete the build. Retry your request.'
    await progress(owner, pid, job, 'Build failed', error=detail, state='failed')
    if not isinstance(exc, HTTPException):
        raise HTTPException(503, detail) from None


@router.post('/{pid}/plan')
async def prepare(pid: str, body: Change, user: Owner):
    job = str(uuid4())
    async with store(True) as db:
        row, p = await load(db, user.id, pid, body.revision, lock=True)
        history = p['messages']
        last = history[-1] if history else {}
        interrupt_abandoned(p)
        context = context_for(p, body.text)
        answering = 'clarification' in context
        choice = intent(body.text)
        if answering and choice == 'preserve':
            prior_choice = last.get('intent', 'preserve')
            choice = (answer_intent(body.text) or 'clarify') if prior_choice == 'clarify' else prior_choice
        current = (context['current'] or {}).get('framework', 'vanilla')
        framework = {'switch-react': 'react', 'switch-vanilla': 'vanilla'}.get(choice, current)
        if 'repair' in body.model_fields_set:
            repair = body.repair.model_dump() if body.repair else None
        elif answering:
            repair = last.get('repair')
        else:
            repair = None
        original = context['clarification']['original'] if answering else body.text
        chain = context['clarification']['chain'] if answering else []
        context.update(framework=framework, intent=choice, repair=repair)
        if answering:
            context['clarification']['repair'] = repair
        history.append(dict(job=job, request=body.text, events=['Request received'], state='planning', updated=time(),
                            framework=framework, intent=choice, repair=repair, original=original, chain=chain))
        row.body = json.dumps(p)
    try:
        stage.set('PLAN')
        if p.get('starter') == 'draftline-resume':
            return await progress(user.id, pid, job, 'Blocked', state='blocked', plan=dict(outcome='blocked', reason='Generated code cannot inherit this trusted résumé service or its PDF permissions.', alternative='Edit résumé content directly in Preview.'))
        if choice == 'clarify':
            question = ('这个项目使用 React 还是原生 JavaScript？请回复 React 或原生 JavaScript。'
                        if any('\u4e00' <= c <= '\u9fff' for c in body.text)
                        else 'Use React or vanilla JavaScript? Reply React or vanilla JavaScript.')
            public = dict(outcome='clarification', question=question)
        else:
            public = await plan(context)
        event, state = {'ready': ('Plan ready', 'planned'), 'clarification': ('Clarification needed', 'question'),
                        'blocked': ('Blocked', 'blocked')}[public['outcome']]
        return await progress(user.id, pid, job, event, plan=public, state=state, original=original)
    except Exception as exc:
        await failure(user.id, pid, job, exc)
        raise


@router.get('/{pid}/timeline')
async def timeline(pid: str, user: Owner):
    async with store() as db:
        _, p = await load(db, user.id, pid)
        return dict(messages=p['messages'],revision=p['revision'])


@router.post('/{pid}/generate')
async def revise(pid: str, body: Job, user: Owner):
    async with store(True) as db:
        row, p = await load(db, user.id, pid, body.revision, lock=True)
        turn = last_job(p, body.job)
        if turn['state'] != 'planned':
            raise HTTPException(409, 'This plan is not awaiting generation.')
        sandbox = is_sandbox_project(p)
        if sandbox:
            require_sandbox_execution()
            if not body.session:
                raise HTTPException(422, 'A workspace session is required to probe a sandbox candidate.')
        turn.update(state='generating', updated=time())
        turn['events'].append('Generating source')
        row.body = json.dumps(p)
        context = context_for(p, turn['request'])
        context.update(plan=turn['plan'], framework=turn.get('framework','vanilla'), intent=turn.get('intent','preserve'), repair=turn.get('repair'))
        previous = context.pop('current')

    async def candidate():
        await progress(user.id, pid, body.job, 'Candidate received')

    try:
        stage.set('AI')
        spec = await generate(previous, turn['request'], context, candidate)
        saved = spec.model_dump(by_alias=True)
        saved['framework'] = context['framework']
        if sandbox:
            # Immutable runtime profile is part of this revision's identity (V6-B08).
            saved['profile'] = runtime_profile()
        saved['digest'] = digest(saved)
        if sandbox:
            try:
                probe = await probe_sandbox(user.id, body.session, saved['files']['server.js'],
                                            saved['files']['manifest.json'], saved['profile'])
            except RunnerError as exc:
                status = exc.status if exc.status in (409, 503) else 422
                raise HTTPException(status, f'Source not saved: candidate failed the sandbox probe ({exc}). Please simplify or retry.') from None
            saved['probe'] = dict(ok=True, job=body.job, digest=saved['digest'], base_revision=body.revision,
                                  interpreter=probe['interpreter'], profile=probe.get('profile'),
                                  actions=probe.get('actions', []))
        async with store(True) as db:
            row, p = await load(db, user.id, pid, body.revision, lock=True)
            turn = last_job(p, body.job)
            p['staged'] = saved
            turn['events'].append('Validation passed')
            if sandbox:
                turn['events'].append('Sandbox probe passed')
            turn.update(state='staged', updated=time())
            row.body = json.dumps(p)
            return dict(files=saved['files'], artifact=artifact(saved),
                        records=[] if sandbox else await records(db, user.id, pid))
    except Exception as exc:
        await failure(user.id, pid, body.job, exc)
        raise


class Startup(Job):
    started: bool


@router.post('/{pid}/startup')
async def startup(pid: str, body: Startup, user: Owner):
    async with store(True) as db:
        row, p = await load(db, user.id, pid, body.revision, lock=True)
        turn = last_job(p, body.job)
        if turn['state'] != 'staged' or not p.get('staged'):
            raise HTTPException(409, 'This candidate is no longer pending.')
        sandbox = is_sandbox_project(p)
        saved = p['staged']
        if sandbox:
            probe = saved.get('probe') or {}
            if (not body.started):
                # Backend verdict may be valid, but the UI startup failed: keep the previous revision.
                p.pop('staged')
                turn['events'].append('Preview startup failed')
                reason = ('React did not mount visible content in #root. Return a visible element from App and check its effects.'
                          if saved.get('framework') == 'react' else 'The candidate could not start in isolation. Check browser support or simplify the request.')
                turn.update(state='failed', error=reason + ' No revision was changed.', updated=time())
                row.body = json.dumps(p)
                return dict(**view(p), records=[])
            from services.builder_runner import profile_key as _profile_key
            if (probe.get('ok') is not True or probe.get('job') != body.job
                    or probe.get('digest') != saved.get('digest') or digest(saved) != saved.get('digest')
                    or probe.get('base_revision') != body.revision or probe.get('base_revision') != p['revision']
                    or probe.get('profile') != _profile_key(profile_for(saved))
                    or profile_for(saved) != runtime_profile()
                    or not is_sandbox(saved.get('files'))):
                raise HTTPException(409, 'Candidate verification failed. No revision was changed.')
            p.pop('staged')
            saved = {k: v for k, v in saved.items() if k != 'probe'}
            before = p['versions'][-1].get('files', {}) if p['versions'] else {}
            changed = [name for name, value in saved['files'].items() if before.get(name) != value]
            saved['parent_revision'] = p['revision']
            p['versions'].append(saved)
            p['revision'] += 1
            runtime = binding_for(p, user.id, pid)
            runtime['generation'] = int(runtime.get('generation', 0)) + 1
            p['title'] = row.title = saved['title']
            p.setdefault('requirements', []).append(dict(original=turn['original'], request=turn['request'], plan=turn['plan']))
            turn['events'].append('Revision saved')
            turn.update(revision=p['revision'], files=changed, state='saved', updated=time())
            row.body = json.dumps(p)
            return dict(**view(p), records=[])
        saved = p.pop('staged')
        if not body.started:
            turn['events'].append('Preview startup failed')
            reason = ('React did not mount visible content in #root. Return a visible element from App and check its effects.'
                      if saved.get('framework')=='react' else 'The candidate could not start in isolation. Check browser support or simplify the request.')
            turn.update(state='failed', error=reason+' No revision was changed.', updated=time())
        else:
            before = p['versions'][-1].get('files', {}) if p['versions'] else {}
            changed = [name for name, value in saved['files'].items() if before.get(name) != value]
            saved['parent_revision'] = p['revision']
            p['versions'].append(saved)
            p['revision'] += 1
            p['title'] = row.title = saved['title']
            p.setdefault('requirements', []).append(dict(original=turn['original'], request=turn['request'], plan=turn['plan']))
            turn['events'].append('Revision saved')
            turn.update(revision=p['revision'], files=changed, state='saved', updated=time())
        row.body = json.dumps(p)
        return dict(**view(p), records=await records(db, user.id, pid))


@router.post('/{pid}/loaded')
async def preview_loaded(pid: str, body: Job, user: Owner):
    async with store(True) as db:
        row, p = await load(db, user.id, pid, body.revision, lock=True)
        for turn in reversed(p['messages']):
            if turn.get('job') == body.job and turn.get('revision') == body.revision:
                if 'Preview loaded' not in turn['events']:
                    turn['events'].append('Preview loaded')
                    row.body = json.dumps(p)
                return turn
        raise HTTPException(404, 'Revision not found.')


@router.post('/{pid}/records')
async def mutate(pid: str, body: Operation, user: Owner):
    async with store(True) as db:
        _, p = await load(db, user.id, pid, body.revision, lock=True)
        if is_sandbox_project(p):
            raise HTTPException(409, 'This project uses backend actions; direct record edits are disabled.')
        if not p['versions'] or 'files' not in p['versions'][-1]:
            raise HTTPException(409, 'Generate a source revision before changing records.')
        if body.op == 'create':
            db.add(Record(user_id=user.id, project_key=pid, record_key=str(uuid4()),
                          body=json.dumps(dict(version=1, values=body.values))))
        else:
            row = await db.scalar(select(Record).where(Record.user_id == user.id, Record.project_key == pid,
                                                       Record.record_key == body.id))
            if row is None:
                raise HTTPException(404, 'Record not found.')
            data = json.loads(row.body)
            if body.version != data.get('version', 1):
                raise HTTPException(409, 'Record changed. Reload before editing.')
            if body.op == 'delete':
                await db.delete(row)
            else:
                values = data.setdefault('values', {})
                values.update(body.values)
                if len(values) > 32:
                    raise HTTPException(422, 'Record field limit exceeded.')
                data['version'] = body.version + 1
                row.body = json.dumps(data)
        await db.flush()
        return await records(db, user.id, pid)


hooks = {'before_action_tx': None, 'after_fence_read': None}


class ActionCall(Strict):
    action: str = Field(min_length=1, max_length=48)
    input: dict = Field(default_factory=dict)
    revision: int = Field(ge=1)
    generation: int = Field(ge=1)
    session: str = Field(min_length=8, max_length=64, pattern=r'^[A-Za-z0-9_-]+$')


def resulting_rows(snapshot, ops):
    """Apply guest ops to a copy of the snapshot and enforce the ABI capacity before commit."""
    rows = {row['id']: {'id': row['id'], 'version': row['version'], 'values': dict(row['values'])}
            for row in snapshot}
    for op in ops:
        if op['op'] == 'create':
            if op['id'] in rows:
                raise HTTPException(409, 'Record id conflict. Retry the action.')
            rows[op['id']] = {'id': op['id'], 'version': 1, 'values': dict(op['values'])}
            continue
        row = rows.get(op['id'])
        if row is None:
            raise HTTPException(404, 'Record not found.')
        if op['version'] != row['version']:
            raise HTTPException(409, 'Record changed. Retry the action.')
        if op['op'] == 'delete':
            del rows[op['id']]
        else:
            values = {**row['values'], **op['values']}
            if len(values) > 32:
                raise HTTPException(422, 'Record field limit exceeded.')
            rows[op['id']] = {'id': row['id'], 'version': op['version'] + 1, 'values': values}
    result = list(rows.values())
    if len(result) > POLICY['max_records']:
        raise HTTPException(422, 'Record capacity exceeded: this app keeps at most '
                             f"{POLICY['max_records']} rows. Delete a row first.")
    if len(encode_json(result).encode('utf-8')) > POLICY['max_records_bytes']:
        raise HTTPException(422, 'Record capacity exceeded: stored data is too large for one action. Delete a row first.')
    return result


async def apply_ops(db, owner, pid, ops):
    for op in ops:
        if op['op'] == 'create':
            exists = await db.scalar(select(Record).where(Record.record_key == op['id']))
            if exists is not None:
                raise HTTPException(409, 'Record id conflict. Retry the action.')
            db.add(Record(user_id=owner, project_key=pid, record_key=op['id'],
                          body=json.dumps(dict(version=1, values=op['values']))))
            await db.flush()
            continue
        await db.flush()
        row = await db.scalar(select(Record).where(Record.user_id == owner, Record.project_key == pid,
                                                   Record.record_key == op['id']))
        if row is None:
            raise HTTPException(404, 'Record not found.')
        data = json.loads(row.body)
        if op['version'] != data.get('version', 1):
            raise HTTPException(409, 'Record changed. Retry the action.')
        if op['op'] == 'delete':
            await db.delete(row)
        else:
            values = data.setdefault('values', {})
            values.update(op['values'])
            if len(values) > 32:
                raise HTTPException(422, 'Record field limit exceeded.')
            data['version'] = op['version'] + 1
            row.body = json.dumps(data)
    await db.flush()


@router.post('/{pid}/actions')
async def app_action(pid: str, body: ActionCall, user: Owner):
    require_sandbox_execution()
    # B10: payload shape/encodability is validated at admission, before any Store is touched.
    try:
        clean_json(body.input)
        if len(encode_json(body.input).encode('utf-8')) > POLICY['max_input_bytes']:
            raise HTTPException(413, 'Action input exceeds limit.')
    except RunnerError as exc:
        raise HTTPException(exc.status, str(exc)) from None
    async with store() as db:
        _, p = await load(db, user.id, pid)
        if not is_sandbox_project(p):
            raise HTTPException(409, 'This project does not use the backend sandbox.')
        if not p['versions'] or not is_sandbox(p['versions'][-1].get('files')):
            raise HTTPException(409, 'Generate and activate a sandbox revision first.')
        if p['revision'] != body.revision:
            raise HTTPException(409, 'The active revision changed. Reload the app before retrying.')
        runtime = p.get('runtime') or {}
        generation = int(runtime.get('generation', 0))
        lease = int(runtime.get('lease') or 0)
        lease_epoch = int(runtime.get('lease_epoch') or 0)
        version = p['versions'][-1]
        if not executable(version):
            raise HTTPException(409, 'This revision runs under a different runtime profile.')
        if lease != body.generation:
            raise HTTPException(409, 'The app runtime lease changed. Reopen the app.')
        source = version['files']['server.js']
        manifest = version['files']['manifest.json']
        profile = profile_for(version)
        revision = p['revision']
        snapshot = await records(db, user.id, pid)
        records_generation = int(runtime.get('records_generation', 0))
    try:
        # Admission + execution both go through the single runtime slot; no DB lock is held.
        result = await invoke_active(user.id, environment(), body.session, pid, revision, body.generation,
                                     digest(version), profile, source, manifest, body.action, body.input,
                                     snapshot, lease_epoch)
    except RunnerError as exc:
        raise HTTPException(exc.status, str(exc)) from None
    if not 200 <= result['status'] < 300:
        # B01: a body-level application status never commits queued operations.
        return {'status': result['status'], 'body': result['body']}
    resulting_rows(snapshot, result['ops'])
    if not result['ops']:
        # A successful read-only action persists nothing and advances no generation.
        return {'status': result['status'], 'body': result['body']}
    hook = hooks.get('before_action_tx')
    if hook is not None:
        await hook(pid)
    async def commit_action():
        async with fenced_store() as (db, fence):
            row, p = await load(db, user.id, pid, lock=True)
            if not is_sandbox_project(p) or p['revision'] != revision:
                raise HTTPException(409, 'The active revision changed. Retry the action.')
            runtime = p.get('runtime') or {}
            if int(runtime.get('generation', 0)) != generation:
                raise HTTPException(409, 'The active app generation changed. Retry the action.')
            if int(runtime.get('lease') or 0) != body.generation or int(runtime.get('lease_epoch') or 0) != lease_epoch:
                raise HTTPException(409, 'The app runtime lease changed or was revoked. Reopen the app before retrying.')
            if int(runtime.get('records_generation', 0)) != records_generation:
                raise HTTPException(409, 'Records changed. Reload the app before retrying.')
            if not p['versions'] or digest(p['versions'][-1]) != digest(version):
                raise HTTPException(409, 'The active artifact changed. Retry the action.')
            after_read = hooks.get('after_fence_read')
            if after_read is not None:
                await after_read(pid)
            fence.enter_context(SLOT.lease_fence(user.id, environment(), body.session, pid, body.generation, lease_epoch))
            # Compare-and-swap is the first write; the lease fence stays held through COMMIT.
            runtime['records_generation'] = records_generation + 1
            p['runtime'] = runtime
            if not await compare_project_body(db, row, user.id, pid, p):
                raise HTTPException(409, 'The project changed before commit. Reload the app before retrying.')
            await apply_ops(db, user.id, pid, result['ops'])

    await settle_write(commit_action())
    return {'status': result['status'], 'body': result['body']}


# ------------------------------------------------------------ runtime lifecycle

class RuntimeOpen(Strict):
    session: str = Field(min_length=8, max_length=64, pattern=r'^[A-Za-z0-9_-]+$')
    revision: int = Field(ge=1)


class RuntimeLease(Strict):
    session: str = Field(min_length=8, max_length=64, pattern=r'^[A-Za-z0-9_-]+$')
    generation: int = Field(ge=1)


@router.post('/{pid}/runtime/open')
async def runtime_open(pid: str, body: RuntimeOpen, user: Owner):
    require_sandbox_execution()
    async with store() as db:
        _, p = await load(db, user.id, pid)
        if not is_sandbox_project(p):
            raise HTTPException(409, 'This project does not use the backend sandbox.')
        if p['revision'] != body.revision or not p['versions']:
            raise HTTPException(409, 'The active revision changed. Reload the app.')
        version = p['versions'][-1]
        if not is_sandbox(version.get('files')):
            raise HTTPException(409, 'Generate and activate a sandbox revision first.')
        if not executable(version):
            raise HTTPException(409, 'This revision runs under a different runtime profile.')
        source = version['files']['server.js']
        manifest = version['files']['manifest.json']
        profile = profile_for(version)
    previous = SLOT.identity()
    try:
        lease = await asyncio.to_thread(
            SLOT.open, user.id, body.session, pid, environment(), body.revision, digest(version),
            profile, source, manifest)
    except RunnerError as exc:
        raise HTTPException(exc.status, str(exc)) from None
    await settle_write(remember_lease(user.id, pid, body.session, lease))
    if previous is not None and (previous['owner'] != user.id or previous['app_id'] != pid):
        # Switching apps/sessions: durably revoke the previous project's lease epoch.
        await revoke_lease(previous['owner'], previous['app_id'], lease['epoch'], previous['lease'])
    return {'generation': lease['generation'], 'revision': lease['revision'], 'app': lease['app']}


@router.post('/{pid}/runtime/renew')
async def runtime_renew(pid: str, body: RuntimeLease, user: Owner):
    async with store() as db:
        await load(db, user.id, pid)
    try:
        return SLOT.touch(user.id, environment(), body.session, pid, body.generation)
    except RunnerError as exc:
        raise HTTPException(exc.status, str(exc)) from None


@router.post('/{pid}/runtime/close')
async def runtime_close(pid: str, body: RuntimeLease, user: Owner):
    async with store() as db:
        await load(db, user.id, pid)
    try:
        result = await asyncio.to_thread(SLOT.close, user.id, environment(), body.session, pid, body.generation)
    except RunnerError as exc:
        raise HTTPException(exc.status, str(exc)) from None
    if result.get('revoked') == body.generation:
        await revoke_lease(user.id, pid, SLOT.epoch_now(), body.generation)
    return {'closed': True}


@router.get('/diagnostics/runtime')
async def runtime_telemetry(user: Owner):
    if not sandbox_rollout_enabled() or getattr(user, 'role', 'user') != 'admin':
        raise HTTPException(404, 'Not found.')
    return SLOT.telemetry()


# --------------------------------------------- owner-scoped recovery for oversized data

class RecordKey(Strict):
    id: str = Field(min_length=36, max_length=36)
    version: int = Field(ge=1)


@router.post('/{pid}/records/delete')
async def recovery_delete(pid: str, body: RecordKey, user: Owner):
    """Delete one selected row without loading the whole snapshot (works when actions are over capacity)."""
    async with store(True) as db:
        row, p = await load(db, user.id, pid, lock=True)
        if is_sandbox_project(p) and p['versions'] and not executable(p['versions'][-1]):
            raise HTTPException(409, 'This revision runs under a different runtime profile.')
        record = await db.scalar(select(Record).where(Record.user_id == user.id, Record.project_key == pid,
                                                       Record.record_key == body.id))
        if record is None:
            raise HTTPException(404, 'Record not found.')
        data = json.loads(record.body)
        if body.version != data.get('version', 1):
            raise HTTPException(409, 'Record changed. Reload before deleting.')
        await db.delete(record)
        await db.flush()
        if is_sandbox_project(p):
            runtime = binding_for(p, user.id, pid)
            runtime['records_generation'] = int(runtime.get('records_generation', 0)) + 1
            row.body = json.dumps(p)
        return {'deleted': body.id}


@router.get('/{pid}/records/row/{rid}')
async def recovery_row(pid: str, rid: str, user: Owner):
    async with store() as db:
        await load(db, user.id, pid)
        record = await db.scalar(select(Record).where(Record.user_id == user.id, Record.project_key == pid,
                                                       Record.record_key == rid))
        if record is None:
            raise HTTPException(404, 'Record not found.')
        return dict(id=record.record_key, **json.loads(record.body))
