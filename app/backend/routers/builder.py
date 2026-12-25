import json
import logging
from contextlib import asynccontextmanager
from contextvars import ContextVar
from time import monotonic
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from pydantic import Field, StringConstraints
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from core.database import db_manager
from dependencies.auth import get_current_user
from models.auth import User
from models.builder_projects import BuilderProjects as Project
from models.builder_records import BuilderRecords as Record
from services.builder_ai import Arcade, generate
from services.builder_rules import Definition, Operation, Strict, apply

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
            yield db
            if write:
                await db.commit()
    except (SQLAlchemyError, OSError, TimeoutError) as exc:
        cause = getattr(exc, 'orig', exc)
        logger.error('builder ref=%s stage=%s exception=%s sqlstate=%s', trace.get(), stage.get(),
                     type(cause).__name__, getattr(cause, 'sqlstate', None))
        raise HTTPException(503, '项目数据库暂时不可用，请稍后重试。') from None


class Idea(Strict):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class Change(Idea):
    revision: int = Field(ge=0)


async def load(db, owner, pid, revision=None, lock=False):
    query = select(Project).where(Project.user_id == owner, Project.project_key == pid)
    row = await db.scalar(query.with_for_update() if lock else query)
    if row is None:
        raise HTTPException(404, '未找到项目。')
    p = json.loads(row.body)
    if revision is not None and p['revision'] != revision:
        raise HTTPException(409, '项目版本已更新，请刷新页面。')
    return row, p


async def records(db, owner, pid):
    rows = await db.scalars(select(Record).where(Record.user_id == owner, Record.project_key == pid).order_by(Record.id.desc()))
    return [dict(id=row.record_key, **json.loads(row.body)) for row in rows]


def view(p):
    versions = p.pop('versions')
    return dict(**p, definition=versions[-1] if versions else None)


@router.get('')
async def projects(user: Owner):
    async with store() as db:
        rows = await db.execute(select(Project.project_key, Project.title).where(Project.user_id == user.id).order_by(Project.id.desc()))
        return [dict(id=k, title=t) for k, t in rows]


@router.post('')
async def create(body: Idea, user: Owner):
    p = dict(id=str(uuid4()), title=body.text[:60], idea=body.text, messages=[], revision=0, versions=[])
    async with store(True) as db:
        db.add(Project(user_id=user.id, project_key=p['id'], title=p['title'], body=json.dumps(p)))
    return view(p)


@router.get('/{pid}')
async def project(pid: str, user: Owner):
    async with store() as db:
        _, p = await load(db, user.id, pid)
        return dict(**view(p), records=await records(db, user.id, pid))


@router.post('/{pid}/generate')
async def revise(pid: str, body: Change, user: Owner):
    async with store() as db:
        _, current = await load(db, user.id, pid, body.revision)
    stage.set('AI')
    logger.info('builder ref=%s stage=AI start', trace.get())
    spec = await generate(view(current)['definition'], body.text)
    logger.info('builder ref=%s stage=AI validated', trace.get())
    async with store(True) as db:
        row, p = await load(db, user.id, pid, body.revision, lock=True)
        p['versions'].append(spec.model_dump())
        p['revision'] += 1
        p['title'] = row.title = spec.title
        if isinstance(spec, Arcade):
            summary = f'目标 {spec.target} 分，速度 {spec.speed}，生命 {spec.lives}。'
        else:
            summary = '操作：' + '、'.join([spec.add, *[a.label for a in spec.actions]])
        p['messages'].append(dict(request=body.text, reply=f'{spec.title} · 第 {p["revision"]} 版已生成。{summary}'))
        row.body = json.dumps(p)
        return dict(**view(p), records=await records(db, user.id, pid))


@router.post('/{pid}/records')
async def mutate(pid: str, body: Operation, user: Owner):
    async with store(True) as db:
        _, p = await load(db, user.id, pid, body.revision, lock=True)
        latest = p['versions'][-1]
        if latest.get('kind') == 'game':
            if body.op != 'create' or body.id or body.action or body.version or set(body.values) != {'score'}:
                raise HTTPException(422, '游戏仅可保存成绩。')
            score = body.values['score']
            if not score.isascii() or not score.isdecimal() or int(score) > latest['target']:
                raise HTTPException(422, '成绩超出范围。')
            row = await db.scalar(select(Record).where(Record.user_id == user.id, Record.project_key == pid))
            best = max(int(score), json.loads(row.body)['score'] if row else 0)
            if row is None:
                row = Record(user_id=user.id, project_key=pid, record_key=str(uuid4()))
                db.add(row)
            row.body = json.dumps(dict(score=best))
        else:
            row = None
            if body.op != 'create':
                row = await db.scalar(select(Record).where(Record.user_id == user.id, Record.project_key == pid,
                                                           Record.record_key == body.id))
                if row is None:
                    raise HTTPException(404, '未找到记录。')
            try:
                data = apply(Definition.model_validate(latest), body, json.loads(row.body) if row else None)
            except ValueError as exc:
                raise HTTPException(409, str(exc)) from None
            if data is None:
                await db.delete(row)
            elif row is None:
                db.add(Record(user_id=user.id, project_key=pid, record_key=str(uuid4()), body=json.dumps(data)))
            else:
                row.body = json.dumps(data)
        await db.flush()
        return await records(db, user.id, pid)
