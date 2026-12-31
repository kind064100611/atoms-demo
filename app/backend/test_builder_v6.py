"""Deterministic local contract suite for V6: single App sandbox slot + V5 hardening.

Runs the real builder router on loopback ASGI with disposable SQLite, the real
Runner/Wasmtime/QuickJS and a real Chromium fixture. Hosted deployment limits
are reported separately and are NOT proven by these local tests.
"""
import asyncio
import json
import os
import time
import uuid
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

import httpx
from fastapi import FastAPI, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

os.environ.setdefault('ENVIRONMENT', 'dev')

from routers import builder as b
from services import builder_ai, builder_runner, builder_versions
from services.builder_versions import digest
from models.builder_records import BuilderRecords as Record

HTML = '<html><head><link rel="stylesheet" href="styles.css"><script src="app.js" defer></script></head><body><form><input id="task" required><button>Add</button></form><section></section></body></html>'
CSS = 'body{font-family:sans-serif}button{padding:4px}'
APP = r'''const form=document.querySelector('form');
const input=document.getElementById('task');
const area=document.querySelector('section');
async function refresh(){const res=await appApi.call('list_tasks',{});if(res.status===200){area.innerHTML='';res.body.items.forEach(function(row){const el=document.createElement('article');el.textContent=row.values.text;area.appendChild(el);});}}
async function save(e){e.preventDefault();const text=input.value.trim();if(!text)return;const res=await appApi.call('create_task',{title:text});if(res.status===201){input.value='';refresh();}}
form.addEventListener('submit',save);
refresh();'''

SERVER = r'''var __tick = 0;
function handle(action, input) {
  if (action === 'create_task') {
    var title = typeof input.title === 'string' ? input.title.trim() : '';
    if (!title || title.length > 2000) return {status: 422, body: {error: 'invalid title'}};
    return {status: 201, body: {item: records.create({text: title, done: 'no'})}};
  }
  if (action === 'list_tasks') return {status: 200, body: {items: records.list()}};
  if (action === 'leak') { __tick++; return {status: 200, body: {value: __tick}}; }
  if (action === 'fail_after_create') {
    if (input.boom !== 'yes') return {status: 200, body: {ok: true}};
    records.create({text: 'should not commit'});
    throw new Error('failed after queuing');
  }
  if (action === 'ops_500') {
    if (input.boom !== 'yes') return {status: 200, body: {ok: true}};
    records.create({text: 'should not commit'});
    return {status: 500, body: {error: 'server said no'}};
  }
  if (action === 'spin') { if (input.loop === 'yes') { while (true) {} } return {status: 200, body: {ok: true}}; }
  if (action === 'second_action') { return {status: 200, body: {ok: true}}; }
  return {status: 404, body: {error: 'unknown'}};
}'''
ACTIONS = ['create_task', 'list_tasks', 'leak', 'fail_after_create', 'ops_500', 'spin', 'second_action']


def bundle(server=SERVER, actions=ACTIONS, title='Tasks'):
    return {'title': title, 'files': {
        'index.html': HTML, 'styles.css': CSS, 'app.js': APP,
        'server.js': server, 'manifest.json': json.dumps({'actions': actions}),
    }}


class Fixture:
    def __init__(self):
        self.systems = {}

    async def gentxt(self, req):
        ctx = json.loads(req.messages[1].content)
        text = ctx['request']
        if req.max_tokens == 900:
            return SimpleNamespace(content=json.dumps(dict(outcome='ready', overview='Build', interactions='Test', persistence='Keep rows')))
        self.systems[text] = req.messages[0].content
        if text == 'always 500':
            data = bundle("function handle(action, input) { return {status: 500, body: {error: 'no'}}; }", ['create_task'])
        elif text == 'second throws':
            data = bundle(SERVER.replace("if (action === 'second_action') { return {status: 200, body: {ok: true}}; }",
                                         "if (action === 'second_action') { throw new Error('second is broken'); }"))
        elif text == 'throw candidate':
            data = bundle("function handle(action, input) { throw new Error('boom'); }", ['create_task'])
        elif text == 'edit title':
            data = bundle(SERVER.replace('invalid title', 'title required'), title='Tasks v2')
        else:
            data = bundle()
        return SimpleNamespace(content=json.dumps(data))


def build_app(engine, fixture):
    app = FastAPI()

    def owner(request: Request):
        if request.headers.get('X-Fixture') == 'second':
            return SimpleNamespace(id='test-b', role='user')
        if request.headers.get('X-Fixture') == 'other':
            return SimpleNamespace(id='intruder', role='user')
        if request.headers.get('X-Fixture') == 'admin':
            return SimpleNamespace(id='test-a', role='admin')
        return SimpleNamespace(id='test-a', role='user')

    app.include_router(b.router)
    app.dependency_overrides[b.get_current_user] = owner
    return app


async def call(client, method, path, data=None, headers=None, expected=200):
    response = await client.request(method, path, json=data, headers=headers or {})
    if response.status_code != expected:
        raise AssertionError(f'{method} {path} -> {response.status_code} {response.text[:300]} (expected {expected})')
    return response.json() if response.content else None


async def build(client, pid, text='build', revision=0, started=True, session=None):
    turn = await call(client, 'POST', f'/api/v1/builder/{pid}/plan', {'text': text, 'revision': revision})
    job = {'job': turn['job'], 'revision': revision}
    if session:
        await call(client, 'POST', f'/api/v1/builder/{pid}/generate', {**job, 'session': session})
    else:
        await call(client, 'POST', f'/api/v1/builder/{pid}/generate', job)
    return await call(client, 'POST', f'/api/v1/builder/{pid}/startup', {**job, 'started': started})


async def open_lease(client, pid, session, revision, expected=200, headers=None):
    return await call(client, 'POST', f'/api/v1/builder/{pid}/runtime/open',
                      {'session': session, 'revision': revision}, headers=headers, expected=expected)


async def close_lease(client, pid, session, generation, expected=200):
    return await call(client, 'POST', f'/api/v1/builder/{pid}/runtime/close',
                      {'session': session, 'generation': generation}, expected=expected)


def action_body(session, lease, revision, action, payload=None):
    return {'action': action, 'input': payload or {}, 'revision': revision,
            'generation': lease['generation'], 'session': session}


async def act(client, pid, session, lease, action, payload=None, revision=None, expected=200, headers=None):
    body = action_body(session, lease, revision, action, payload)
    response = await client.post(f'/api/v1/builder/{pid}/actions', json=body, headers=headers or {})
    if response.status_code != expected:
        raise AssertionError(f'action {action} -> {response.status_code} {response.text[:300]} (expected {expected})')
    return response.json()


async def body_of(pid):
    async with b.store() as db:
        row = await db.scalar(select(b.Project).where(b.Project.project_key == pid))
        return json.loads(row.body)


async def rows(pid):
    async with b.store() as db:
        return await b.records(db, 'test-a', pid)


def tele():
    return builder_runner.SLOT.telemetry()


async def run(folder):
    engine = create_async_engine(f'sqlite+aiosqlite:///{folder}/v6.db')
    async with engine.begin() as conn:
        for model in (b.Project, Record):
            await conn.run_sync(model.__table__.create)
    b.db_manager = SimpleNamespace(session=async_sessionmaker(engine, expire_on_commit=False))
    fixture = Fixture()
    builder_ai.AIHubService = lambda: fixture
    app = build_app(engine, fixture)
    transport = httpx.ASGITransport(app=app)
    client = httpx.AsyncClient(transport=transport, base_url='http://v6')
    admin = {'X-Fixture': 'admin'}
    other = {'X-Fixture': 'other'}
    sess_a, sess_b = 'session-alpha', 'session-beta'
    try:
        a = await call(client, 'POST', '/api/v1/builder', {'text': 'App A'})
        bproj = await call(client, 'POST', '/api/v1/builder', {'text': 'App B'})
        cproj = await call(client, 'POST', '/api/v1/builder', {'text': 'App C'})
        a = await build(client, a['id'], session=sess_a)
        bproj = await build(client, bproj['id'], session=sess_a)
        cproj = await build(client, cproj['id'], session=sess_a)
        assert a['revision'] == 1 and bproj['revision'] == 1 and cproj['revision'] == 1

        # ---------------- Case 1: A -> B -> reopen A (ordering + data) ----------------
        lease_a = await open_lease(client, a['id'], sess_a, 1)
        assert tele()['active']['app'] == a['id'] and tele()['live_stores'] == 1
        created = await act(client, a['id'], sess_a, lease_a, 'create_task', {'title': 'persisted A'}, 1)
        assert created['status'] == 201
        await close_lease(client, a['id'], sess_a, lease_a['generation'])
        assert tele()['live_stores'] == 0 and tele()['state'] == 'empty'
        lease_b = await open_lease(client, bproj['id'], sess_a, 1)
        assert tele()['live_stores'] == 1 and tele()['active']['app'] == bproj['id']
        assert await act(client, bproj['id'], sess_a, lease_b, 'list_tasks', {}, 1) == {'status': 200, 'body': {'items': []}}
        await close_lease(client, bproj['id'], sess_a, lease_b['generation'])
        assert tele()['live_stores'] == 0
        lease_a2 = await open_lease(client, a['id'], sess_a, 1)
        listed = await act(client, a['id'], sess_a, lease_a2, 'list_tasks', {}, 1)
        assert [r['values']['text'] for r in listed['body']['items']] == ['persisted A']
        # Clean JS heap after dispose: counter restarts.
        assert (await act(client, a['id'], sess_a, lease_a2, 'leak', {}, 1))['body']['value'] == 1
        await close_lease(client, a['id'], sess_a, lease_a2['generation'])
        assert tele()['peak_active_stores'] == 1, tele()
        print('Case1 A->B->reopen A: A open -> A disposed -> B open -> B disposed -> A open; record persisted; peak=1')

        # ---------------- Case 2: rapid switching, contention, authorization ----------------
        # Duplicate open is idempotent and reuses the same lease.
        lease_a = await open_lease(client, a['id'], sess_a, 1)
        again = await open_lease(client, a['id'], sess_a, 1)
        assert again['generation'] == lease_a['generation']
        # Another workspace session cannot evict or act on the active guest.
        await open_lease(client, bproj['id'], sess_b, 1, expected=503)
        assert tele()['active']['app'] == a['id'] and tele()['live_stores'] == 1
        stale = await act(client, a['id'], sess_b, lease_a, 'list_tasks', {}, 1, expected=409)
        assert 'changed' in stale['detail'].lower()
        # A different owner cannot even see the project or open it.
        await call(client, 'GET', f"/api/v1/builder/{a['id']}", headers=other, expected=404)
        await open_lease(client, a['id'], sess_b, 1, expected=404, headers=other)
        # Stale lease generation is rejected before execution.
        await act(client, a['id'], sess_a, {'generation': lease_a['generation'] - 1}, 'list_tasks', {}, 1, expected=409)
        # Rapid switches through the same session keep the peak at 1.
        for target in (bproj, cproj, a, bproj, cproj):
            lease = await open_lease(client, target['id'], sess_a, 1)
            assert tele()['live_stores'] == 1 and tele()['active']['app'] == target['id']
            assert (await act(client, target['id'], sess_a, lease, 'list_tasks', {}, 1))['status'] == 200
        await close_lease(client, cproj['id'], sess_a, tele()['active']['lease'])
        assert tele()['peak_active_stores'] == 1 and tele()['live_stores'] == 0
        print('Case2 contention: idempotent open, other session busy 503, forged/stale 409, other owner 404, peak=1')

        # ---------------- Case 3: in-flight action and teardown failure ----------------
        lease_a = await open_lease(client, a['id'], sess_a, 1)
        slow = asyncio.create_task(client.post(f"/api/v1/builder/{a['id']}/actions",
                                               json=action_body(sess_a, lease_a, 1, 'spin', {'loop': 'yes'})))
        await asyncio.sleep(0.05)
        # Switching to B must wait for A's bounded action, and the peak stays 1 while it does.
        lease_b = await open_lease(client, bproj['id'], sess_a, 1)
        assert lease_b['revision'] == 1 and tele()['live_stores'] == 1 and tele()['active']['app'] == bproj['id']
        assert tele()['peak_active_stores'] == 1
        assert (await slow).status_code == 500
        # Teardown failure: B cannot open until disposal of the active guest is confirmed.
        failed = {'armed': True}

        def fail_dispose():
            if failed['armed']:
                raise RuntimeError('simulated disposal failure')

        builder_runner.SLOT.hooks['before_dispose'] = fail_dispose
        closed = await client.post(f"/api/v1/builder/{bproj['id']}/runtime/close",
                                   json={'session': sess_a, 'generation': lease_b['generation']})
        assert closed.status_code == 503, closed.text
        assert tele()['state'] == 'failed' and tele()['live_stores'] == 1
        assert tele()['teardown_failed'] >= 1
        blocked = await client.post(f"/api/v1/builder/{cproj['id']}/runtime/open", json={'session': sess_a, 'revision': 1})
        assert blocked.status_code == 503 and tele()['active'] is None
        assert tele()['live_stores'] == 1
        failed['armed'] = False
        builder_runner.SLOT.hooks.pop('before_dispose', None)
        assert builder_runner.SLOT.recover() == 'empty'
        assert tele()['live_stores'] == 0 and tele()['teardown_ok'] >= 1
        lease_c = await open_lease(client, cproj['id'], sess_a, 1)
        await close_lease(client, cproj['id'], sess_a, lease_c['generation'])
        print('Case3 teardown: switch waits for bounded in-flight action; failed disposal blocks replacement until confirmed')

        # ---------------- Case 4: close and idle expiry ----------------
        lease_a = await open_lease(client, a['id'], sess_a, 1)
        await close_lease(client, a['id'], sess_a, lease_a['generation'])
        assert tele()['live_stores'] == 0
        os.environ['BUILDER_SANDBOX_IDLE_SECONDS'] = '0.3'
        try:
            lease_a = await open_lease(client, a['id'], sess_a, 1)
            assert tele()['live_stores'] == 1
            deadline = time.monotonic() + 4
            while time.monotonic() < deadline and tele()['live_stores'] != 0:
                await asyncio.sleep(0.05)
            assert tele()['live_stores'] == 0 and tele()['state'] == 'empty', tele()
            assert tele()['idle_expired'] >= 1
        finally:
            os.environ.pop('BUILDER_SANDBOX_IDLE_SECONDS', None)
        lease_a = await open_lease(client, a['id'], sess_a, 1)
        listed = await act(client, a['id'], sess_a, lease_a, 'list_tasks', {}, 1)
        assert any(r['values']['text'] == 'persisted A' for r in listed['body']['items'])
        print('Case4 close/idle: normal close -> live 0; abandoned tab -> server idle expiry -> live 0; data persists')

        # ---------------- Case 5: edit / restore / candidate failure with App open ----------------
        peak_before = tele()['peak_active_stores']
        edited = await build(client, a['id'], 'edit title', revision=1, session=sess_a)
        assert edited['revision'] == 2
        assert tele()['live_stores'] == 0, 'candidate probe released the active store and disposed the candidate'
        lease_a = await open_lease(client, a['id'], sess_a, 2)
        before_rows = await rows(a['id'])
        # Failing candidate keeps the previous revision and its data.
        before_rev = (await call(client, 'GET', f"/api/v1/builder/{a['id']}"))['revision']
        plan = await call(client, 'POST', f"/api/v1/builder/{a['id']}/plan", {'text': 'throw candidate', 'revision': before_rev})
        gen = await client.post(f"/api/v1/builder/{a['id']}/generate", json={'job': plan['job'], 'revision': before_rev, 'session': sess_a})
        assert gen.status_code == 422, gen.text
        assert (await call(client, 'GET', f"/api/v1/builder/{a['id']}"))['revision'] == before_rev
        lease_a = await open_lease(client, a['id'], sess_a, before_rev)
        assert (await act(client, a['id'], sess_a, lease_a, 'list_tasks', {}, before_rev))['status'] == 200
        assert await rows(a['id']) == before_rows
        # Failed restore keeps records and revision.
        state = await body_of(a['id'])
        old = state['versions'][0]
        old['files']['server.js'] = "function handle(action, input) { throw new Error('boom'); }"
        old['digest'] = digest(old)
        async with b.store(True) as db:
            row = await db.scalar(select(b.Project).where(b.Project.project_key == a['id']))
            current = json.loads(row.body)
            current['versions'][0] = old
            row.body = json.dumps(current)
        restored = await client.post(f"/api/v1/builder/{a['id']}/restore",
                                     json={'key': f"{a['id']}:1:{old['digest']}", 'revision': before_rev, 'session': sess_a})
        assert restored.status_code == 422, restored.text
        assert (await call(client, 'GET', f"/api/v1/builder/{a['id']}"))['revision'] == before_rev
        assert await rows(a['id']) == before_rows
        assert tele()['peak_active_stores'] <= 1 and peak_before <= 1
        # Reopen last good revision after candidate failure.
        lease_a = await open_lease(client, a['id'], sess_a, before_rev)
        assert (await act(client, a['id'], sess_a, lease_a, 'list_tasks', {}, before_rev))['status'] == 200
        print('Case5 edit/restore: peak stays 1; failed candidate and restore release the store, old revision/data intact')

        # ---------------- B01: failed actions never write ----------------
        rows_before = len(await rows(a['id']))
        fail = await client.post(f"/api/v1/builder/{a['id']}/actions",
                                 json=action_body(sess_a, lease_a, before_rev, 'fail_after_create', {'boom': 'yes'}))
        assert fail.status_code == 500
        assert len(await rows(a['id'])) == rows_before, 'guest exception must not commit'
        five = await client.post(f"/api/v1/builder/{a['id']}/actions",
                                 json=action_body(sess_a, lease_a, before_rev, 'ops_500', {'boom': 'yes'}))
        assert five.status_code == 200, five.text
        assert five.json() == {'status': 500, 'body': {'error': 'server said no'}}
        assert len(await rows(a['id'])) == rows_before, 'non-2xx body status must not commit'
        bad = await act(client, a['id'], sess_a, lease_a, 'create_task', {'title': '   '}, before_rev)
        assert bad['status'] == 422 and len(await rows(a['id'])) == rows_before
        print('B01: 422/500-after-queue and guest exception persist zero rows')

        # ---------------- B02: overlapping creates, one commits ----------------
        gate = asyncio.Event()
        first_arrival = asyncio.Event()
        release = asyncio.Event()
        arrived = {'n': 0}

        async def pause(pid):
            arrived['n'] += 1
            if arrived['n'] == 1:
                first_arrival.set()
            if arrived['n'] >= 2:
                gate.set()
            await release.wait()

        b.hooks['before_action_tx'] = pause
        try:
            before = len(await rows(a['id']))
            t1 = asyncio.create_task(client.post(f"/api/v1/builder/{a['id']}/actions",
                                                 json=action_body(sess_a, lease_a, before_rev, 'create_task', {'title': 'race one'})))
            # t1 is paused at the commit fence (after the guest call); t2 now reads the same snapshot.
            await asyncio.wait_for(first_arrival.wait(), 5)
            t2 = asyncio.create_task(client.post(f"/api/v1/builder/{a['id']}/actions",
                                                 json=action_body(sess_a, lease_a, before_rev, 'create_task', {'title': 'race two'})))
            await asyncio.wait_for(gate.wait(), 5)
            release.set()
            r1, r2 = await asyncio.gather(t1, t2)
            codes = sorted([r1.status_code, r2.status_code])
            assert codes == [200, 409], (r1.status_code, r1.text, r2.status_code, r2.text)
            assert len(await rows(a['id'])) == before + 1, 'only one overlapping create may commit'
        finally:
            b.hooks['before_action_tx'] = None
        # The rejected request must be retried by the user, never replayed automatically: nothing else committed.
        print('B02: two overlapping creates reading the same snapshot -> exactly one commit, one 409')

        # ---------------- B04: candidate gates ----------------
        before_rev = (await call(client, 'GET', f"/api/v1/builder/{a['id']}"))['revision']
        for text in ('always 500', 'second throws'):
            plan = await call(client, 'POST', f"/api/v1/builder/{a['id']}/plan", {'text': text, 'revision': before_rev})
            gen = await client.post(f"/api/v1/builder/{a['id']}/generate", json={'job': plan['job'], 'revision': before_rev, 'session': sess_a})
            assert gen.status_code == 422, (text, gen.text)
            assert (await call(client, 'GET', f"/api/v1/builder/{a['id']}"))['revision'] == before_rev
        # Valid backend verdict but failed UI startup (started:false): previous revision stays active.
        plan = await call(client, 'POST', f"/api/v1/builder/{a['id']}/plan", {'text': 'build', 'revision': before_rev})
        job = {'job': plan['job'], 'revision': before_rev}
        await call(client, 'POST', f"/api/v1/builder/{a['id']}/generate", {**job, 'session': sess_a})
        failed_ui = await call(client, 'POST', f"/api/v1/builder/{a['id']}/startup", {**job, 'started': False})
        assert failed_ui['revision'] == before_rev
        assert (await call(client, 'GET', f"/api/v1/builder/{a['id']}"))['revision'] == before_rev
        # Forged browser started:true without server evidence still fails.
        plan = await call(client, 'POST', f"/api/v1/builder/{a['id']}/plan", {'text': 'build', 'revision': before_rev})
        job = {'job': plan['job'], 'revision': before_rev}
        await call(client, 'POST', f"/api/v1/builder/{a['id']}/generate", {**job, 'session': sess_a})
        async with b.store(True) as db:
            row = await db.scalar(select(b.Project).where(b.Project.project_key == a['id']))
            current = json.loads(row.body)
            current['staged'].pop('probe', None)
            row.body = json.dumps(current)
        await call(client, 'POST', f"/api/v1/builder/{a['id']}/startup", {**job, 'started': True}, expected=409)
        assert (await call(client, 'GET', f"/api/v1/builder/{a['id']}"))['revision'] == before_rev
        print('B04: always-500 and throwing-second-action candidates rejected; failed UI startup keeps previous revision; forged started:true rejected')

        # ---------------- B05: stale r1 Preview cannot invoke r2 ----------------
        lease_a = await open_lease(client, a['id'], sess_a, before_rev)
        plan = await call(client, 'POST', f"/api/v1/builder/{a['id']}/plan", {'text': 'build', 'revision': before_rev})
        job = {'job': plan['job'], 'revision': before_rev}
        await call(client, 'POST', f"/api/v1/builder/{a['id']}/generate", {**job, 'session': sess_a})
        newer = await call(client, 'POST', f"/api/v1/builder/{a['id']}/startup", {**job, 'started': True})
        assert newer['revision'] == before_rev + 1
        stale_meta = await act(client, a['id'], sess_a, lease_a, 'list_tasks', {}, before_rev, expected=409)
        assert 'revision' in stale_meta['detail'].lower() or 'changed' in stale_meta['detail'].lower()
        print('B05: r1 tab after r2 activation rejected with 409 before guest execution')

        # ---------------- B06: capacity limits and recovery delete ----------------
        before_rev = newer['revision']
        existing = len(await rows(a['id']))
        async with b.db_manager.session() as db:
            for i in range(existing, 200):
                db.add(Record(user_id='test-a', project_key=a['id'], record_key=str(uuid.uuid4()),
                              body=json.dumps({'version': 1, 'values': {'text': f'row {i}', 'done': 'no'}})))
            await db.commit()
        assert len(await rows(a['id'])) == 200
        lease_a = await open_lease(client, a['id'], sess_a, before_rev)
        over = await act(client, a['id'], sess_a, lease_a, 'create_task', {'title': 'row 201'}, before_rev, expected=422)
        assert 'capacity' in over['detail'].lower(), over
        assert len(await rows(a['id'])) == 200
        listed = await act(client, a['id'], sess_a, lease_a, 'list_tasks', {}, before_rev)
        assert len(listed['body']['items']) == 200, 'project stays readable at capacity'
        target = listed['body']['items'][0]
        deleted = await call(client, 'POST', f"/api/v1/builder/{a['id']}/records/delete",
                             {'id': target['id'], 'version': target['version']})
        assert deleted == {'deleted': target['id']}
        assert len(await rows(a['id'])) == 199
        created = await act(client, a['id'], sess_a, lease_a, 'create_task', {'title': 'row 200 again'}, before_rev)
        assert created['status'] == 201 and len(await rows(a['id'])) == 200
        # Already oversized data: actions refuse, owner-scoped delete still works without loading the snapshot.
        async with b.db_manager.session() as db:
            for i in range(3):
                db.add(Record(user_id='test-a', project_key=a['id'], record_key=str(uuid.uuid4()),
                              body=json.dumps({'version': 1, 'values': {'text': f'extra {i}'}})))
            await db.commit()
        too_many = await act(client, a['id'], sess_a, lease_a, 'list_tasks', {}, before_rev, expected=413)
        assert 'Too many records' in too_many['detail']
        any_row = (await rows(a['id']))[0]
        await call(client, 'POST', f"/api/v1/builder/{a['id']}/records/delete", {'id': any_row['id'], 'version': any_row['version']})
        assert len(await rows(a['id'])) == 202
        over_capacity = await act(client, a['id'], sess_a, lease_a, 'list_tasks', {}, before_rev, expected=413)
        assert 'Too many records' in over_capacity['detail']
        # Clear the synthetic capacity rows so later sections run against normal data.
        from sqlalchemy import delete as sql_delete
        async with b.db_manager.session() as db:
            await db.execute(sql_delete(Record).where(
                Record.user_id == 'test-a', Record.project_key == a['id'],
                (Record.body.like('%"row %')) | (Record.body.like('%"extra %'))))
            await db.commit()
        assert len(await rows(a['id'])) < 50
        print('B06: row 201 rejected before commit, project readable, owner recovery delete works even when oversized')

        # ---------------- B10: malformed input -> controlled 4xx, no guest/no writes ----------------
        before_rows = len(await rows(a['id']))
        surrogate = ('{"action":"list_tasks","input":{"x":"\\ud800"},"revision":%d,"generation":%d,"session":"%s"}'
                     % (before_rev, lease_a['generation'], sess_a))
        r = await client.post(f"/api/v1/builder/{a['id']}/actions", content=surrogate,
                              headers={'Content-Type': 'application/json'})
        assert r.status_code == 422, (r.status_code, r.text)
        nonfinite = ('{"action":"create_task","input":{"title":"x","n":NaN},"revision":%d,"generation":%d,"session":"%s"}'
                     % (before_rev, lease_a['generation'], sess_a))
        r2 = await client.post(f"/api/v1/builder/{a['id']}/actions", content=nonfinite,
                               headers={'Content-Type': 'application/json'})
        assert r2.status_code == 422, (r2.status_code, r2.text)
        assert len(await rows(a['id'])) == before_rows
        print('B10: lone surrogate and non-finite input -> 422 with no guest execution or writes')

        # ---------------- B07: mandatory sandbox and environment binding ----------------
        with patch.dict(os.environ, {'BUILDER_SANDBOX_ROLLOUT': 'false'}):
            default = await call(client, 'POST', '/api/v1/builder', {'text': 'Sandbox is mandatory'})
            assert default['execution'] == 'app-sandbox', default  # obsolete switches have no effect
        saved_projects = await call(client, 'GET', '/api/v1/builder')
        for deployment in ({'ENVIRONMENT': ''}, {'ENVIRONMENT': 'prod'}, {'WEB_CONCURRENCY': '2'},
                           {'IS_LAMBDA': 'true'}, {'AWS_LAMBDA_FUNCTION_NAME': 'test-function'}):
            with patch.dict(os.environ, deployment):
                rejected = await call(client, 'POST', '/api/v1/builder', {'text': 'No sandbox available'}, expected=409)
                assert 'requires a single-worker development backend' in rejected['detail']
        assert await call(client, 'GET', '/api/v1/builder') == saved_projects

        with patch.dict(os.environ, {'WEB_CONCURRENCY': '2'}):
            # Existing sandbox projects are not downgraded; source/history/export stay readable.
            state = await call(client, 'GET', f"/api/v1/builder/{a['id']}")
            assert state['execution'] == 'app-sandbox' and state['history']
            exported = await call(client, 'POST', f"/api/v1/builder/{a['id']}/export", {'key': state['history'][-1]['key']})
            assert exported['files']['server.js'] and exported['executable'] is True
            # One runtime-execution gate blocks actions, probes and opens.
            blocked = await client.post(f"/api/v1/builder/{a['id']}/actions",
                                        json=action_body(sess_a, lease_a, before_rev, 'list_tasks'))
            assert blocked.status_code == 409 and 'requires a single-worker development backend' in blocked.text, blocked.text
            await open_lease(client, a['id'], sess_a, before_rev, expected=409)
            plan = await call(client, 'POST', f"/api/v1/builder/{a['id']}/plan", {'text': 'build', 'revision': before_rev})
            gen = await client.post(f"/api/v1/builder/{a['id']}/generate", json={'job': plan['job'], 'revision': before_rev, 'session': sess_a})
            assert gen.status_code == 409, gen.text
        # Cleaning up a lease opened before the deployment guard rejected execution is still allowed.
        assert await close_lease(client, a['id'], sess_a, lease_a['generation']) == {'closed': True}
        assert tele()['live_stores'] == 0
        os.environ['ENVIRONMENT'] = 'second-env'
        try:
            await call(client, 'GET', f"/api/v1/builder/{a['id']}", expected=404)
            await call(client, 'GET', '/api/v1/builder', expected=200)
            names = [p['id'] for p in await call(client, 'GET', '/api/v1/builder')]
            assert a['id'] not in names, 'cross-environment list leak'
            await open_lease(client, a['id'], sess_a, before_rev, expected=404)
            resp = await client.post(f"/api/v1/builder/{a['id']}/actions", json=action_body(sess_a, lease_a, before_rev, 'list_tasks'))
            assert resp.status_code == 404
        finally:
            os.environ['ENVIRONMENT'] = 'dev'
        print('B07: new apps require a sandbox; incompatible deployments are rejected without creating a project; cross-environment access denied')

        # ---------------- B08: policy upgrade keeps history/export readable ----------------
        old_deadline = builder_runner.POLICY['deadline_ms']
        builder_runner.POLICY['deadline_ms'] = old_deadline + 123
        try:
            state = await call(client, 'GET', f"/api/v1/builder/{a['id']}")
            assert state['revision'] == before_rev and state['history'], 'history must stay readable after a policy change'
            exported = await call(client, 'POST', f"/api/v1/builder/{a['id']}/export", {'key': state['history'][-1]['key']})
            assert exported['files']['server.js'] and exported['artifact']['policy']['deadline_ms'] == old_deadline
            assert exported['executable'] is False
            await open_lease(client, a['id'], sess_a, before_rev, expected=409)
            store_before = await rows(a['id'])
            assert len(store_before) > 0
        finally:
            builder_runner.POLICY['deadline_ms'] = old_deadline
        # Historical V5 revision without a stored profile verifies against the pinned V5 profile.
        async with b.store(True) as db:
            row = await db.scalar(select(b.Project).where(b.Project.project_key == a['id']))
            current = json.loads(row.body)
            historical = dict(current['versions'][-1])
            historical.pop('profile', None)
            historical['digest'] = digest(historical)
            current['versions'][-1] = historical
            row.body = json.dumps(current)
        state = await call(client, 'GET', f"/api/v1/builder/{a['id']}")
        assert state['history']
        assert state['artifact']['policy']['deadline_ms'] == builder_runner.V5_PROFILE['policy']['deadline_ms']
        # A V5-profile revision stays readable, but execution under the current profile is explicitly unavailable.
        await open_lease(client, a['id'], sess_a, before_rev, expected=409)
        print('B08: policy upgrade keeps Code/history/export; execution explicitly unavailable until profile matches; V5 revision verified with pinned profile')

        # ---------------- telemetry ----------------
        t = await call(client, 'GET', '/api/v1/builder/diagnostics/runtime', headers=admin)
        for key in ('live_stores', 'peak_active_stores', 'stores_created', 'stores_disposed', 'teardown_ok', 'teardown_failed'):
            assert key in t, key
        assert t['peak_active_stores'] == 1, t
        await call(client, 'GET', '/api/v1/builder/diagnostics/runtime', expected=404)
        print('Telemetry:', {k: t[k] for k in ('live_stores', 'peak_active_stores', 'stores_created', 'stores_disposed', 'teardown_ok', 'teardown_failed')})
    finally:
        await client.aclose()
        # leave the slot empty for the next suite
        builder_runner.SLOT.hooks.clear()
        if builder_runner.SLOT.state != 'empty':
            builder_runner.SLOT.recover()
        await engine.dispose()
    print('V6 backend contract suite passed')


async def prompts():
    """B09: each mode builds its own non-conflicting system prompt."""
    captured = {}

    class Stub:
        async def gentxt(self, req):
            captured[req.messages[0].content] = True
            system = req.messages[0].content
            if 'five full files' in system:
                payload = bundle()
            else:
                payload = {'title': 'Legacy', 'files': {
                    'index.html': '<html><head><link rel="stylesheet" href="styles.css"><script src="app.js" defer></script></head><body><button id="go">Go</button></body></html>',
                    'styles.css': 'body{color:black}',
                    'app.js': "document.getElementById('go').addEventListener('click',async function(){await draftline.list()});"}}
            return SimpleNamespace(content=json.dumps(payload))

    builder_ai.AIHubService = Stub

    async def noop():
        return None

    await builder_ai.generate(None, 'build', {'sandbox': True, 'framework': 'vanilla', 'idea': 'x'}, noop)
    sandbox_prompt = next(p for p in captured if 'five full files' in p)
    await builder_ai.generate(None, 'build', {'sandbox': False, 'framework': 'vanilla', 'idea': 'x'}, noop)
    legacy_prompt = next(p for p in captured if 'five full files' not in p)
    for banned in ('draftline.list', 'three full files', 'exactly three files', 'The target host provides window.draftline'):
        assert banned not in sandbox_prompt, banned
    for banned in ('appApi.call', 'server.js', 'manifest.json', 'five full files'):
        assert banned not in legacy_prompt, banned
    assert 'appApi.call' in sandbox_prompt and 'window.draftline' in legacy_prompt
    print('B09: sandbox prompt has no legacy three-file/draftline rules; legacy prompt has no sandbox rules')


if __name__ == '__main__':
    with TemporaryDirectory() as directory:
        asyncio.run(run(directory))
    asyncio.run(prompts())
    print('V6 suite complete')
