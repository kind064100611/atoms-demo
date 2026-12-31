"""Deterministic local contract suite for the V5/V6 co-deployed app sandbox.

Runs the real FastAPI builder router on loopback ASGI with disposable SQLite.
The single-store lifecycle is exercised through the authenticated runtime
open/close operations. Hosted probe evidence is recorded separately.
"""
import asyncio
import json
import os
import socket
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace

import httpx
import uvicorn
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

os.environ.setdefault('ENVIRONMENT', 'dev')

from routers import builder as b
from services import builder_ai, builder_runner, builder_versions, builder_wasm_probe
from models.builder_records import BuilderRecords as Record

HTML = '<html><head><link rel="stylesheet" href="styles.css"><script src="app.js" defer></script></head><body><form><input id="task" required><button>Add</button></form><section></section></body></html>'
CSS = 'body{font-family:sans-serif}button{padding:4px}'
APP = r'''const form=document.querySelector('form');
const input=document.getElementById('task');
const area=document.querySelector('section');
function render(list){
  area.innerHTML='';
  list.forEach(function(row){
    const el=document.createElement('article');
    el.textContent=row.values.text;
    const check=document.createElement('input');check.type='checkbox';check.checked=row.values.done==='yes';
    check.onchange=async function(){await appApi.call('toggle_task',{id:row.id,done:check.checked?'yes':'no'});refresh();};
    const remove=document.createElement('button');remove.textContent='Delete';
    remove.onclick=async function(){await appApi.call('delete_task',{id:row.id});refresh();};
    el.appendChild(check);el.appendChild(remove);area.appendChild(el);
  });
}
async function refresh(){const res=await appApi.call('list_tasks',{});if(res.status===200)render(res.body.items);}
async function save(e){e.preventDefault();const text=input.value.trim();if(!text)return;const res=await appApi.call('create_task',{title:text});if(res.status===201){input.value='';refresh();}}
form.addEventListener('submit',save);
refresh();'''

SERVER = r'''function handle(action, input) {
  if (action === 'create_task') {
    var title = typeof input.title === 'string' ? input.title.trim() : '';
    if (!title || title.length > 2000) return {status: 422, body: {error: 'Use a non-empty task title up to 2000 characters'}};
    var item = records.create({text: title, done: 'no'});
    return {status: 201, body: {item: item}};
  }
  if (action === 'list_tasks') return {status: 200, body: {items: records.list()}};
  if (action === 'toggle_task') {
    var rows = records.list(); var found = null;
    for (var i = 0; i < rows.length; i++) if (rows[i].id === input.id) found = rows[i];
    if (!found) return {status: 404, body: {error: 'Not found'}};
    var item = records.update(found.id, found.version, {done: input.done === 'yes' ? 'no' : 'yes'});
    return {status: 200, body: {item: item}};
  }
  if (action === 'delete_task') {
    var rows = records.list(); var found = null;
    for (var i = 0; i < rows.length; i++) if (rows[i].id === input.id) found = rows[i];
    if (!found) return {status: 404, body: {error: 'Not found'}};
    records.delete(found.id, found.version);
    return {status: 200, body: {deleted: found.id}};
  }
  if (action === 'leak') { leakCount = (typeof leakCount === 'number' ? leakCount : 0) + 1; return {status: 200, body: {value: leakCount}}; }
  if (action === 'big_output') {
    if (input.big !== 'yes') return {status: 200, body: {text: 'small'}};
    var s = 'x'; for (var i = 0; i < 20; i++) s += s; return {status: 200, body: {text: s}};
  }
  if (action === 'spin') { if (input.loop === 'yes') { while (true) {} } return {status: 200, body: {ok: true}}; }
  if (action === 'bomb') {
    if (input.bomb !== 'yes') return {status: 200, body: {ok: true}};
    var a = []; while (true) { a.push(new Array(100000).fill('x')); }
  }
  return {status: 404, body: {error: 'Unknown action'}};
}'''

ACTIONS = ['create_task', 'list_tasks', 'toggle_task', 'delete_task', 'leak', 'big_output', 'spin', 'bomb']


def sandbox_bundle(server=SERVER, actions=ACTIONS, title='Tasks'):
    return {'title': title, 'files': {
        'index.html': HTML, 'styles.css': CSS, 'app.js': APP,
        'server.js': server, 'manifest.json': json.dumps({'actions': actions}),
    }}


class Fixture:
    counts = {}

    async def gentxt(self, req):
        ctx = json.loads(req.messages[1].content)
        text = ctx['request']
        if req.max_tokens == 900:
            return SimpleNamespace(content=json.dumps(dict(outcome='ready', overview='Build', interactions='Test', persistence='Keep rows')))
        self.counts[text] = self.counts.get(text, 0) + 1
        if text == 'throw candidate':
            data = sandbox_bundle("function handle(action, input) { throw new Error('boom'); }", ['create_task'])
        elif text == 'forbidden server':
            data = sandbox_bundle("function handle(action, input) { fetch('http://x'); return {status: 200, body: {}}; }", ['create_task'])
        elif text == 'edit title':
            data = sandbox_bundle(SERVER.replace('Use a non-empty task title up to 2000 characters', 'Title is required'), title='Tasks v2')
        else:
            data = sandbox_bundle()
        return SimpleNamespace(content=json.dumps(data))


def build_app(engine):
    app = FastAPI()

    def owner(request: Request):
        if request.headers.get('X-Fixture') == 'second':
            return SimpleNamespace(id='test-b', role='user')
        if request.headers.get('X-Fixture') == 'admin':
            return SimpleNamespace(id='test-a', role='admin')
        return SimpleNamespace(id='test-a', role='user')

    app.include_router(b.router)
    app.add_middleware(CORSMiddleware, allow_origins=['null'], allow_methods=['GET', 'POST'], allow_headers=['Content-Type'])
    app.dependency_overrides[b.get_current_user] = owner
    return app


async def call(client, method, path, data=None, headers=None, expected=200):
    response = await client.request(method, path, json=data, headers=headers or {})
    if response.status_code != expected:
        raise AssertionError(f'{method} {path} -> {response.status_code} {response.text[:300]} (expected {expected})')
    return response.json() if response.content else None


async def build(client, pid, text='build', revision=0, started=True, session='session-v5-a'):
    turn = await call(client, 'POST', f'/api/v1/builder/{pid}/plan', {'text': text, 'revision': revision})
    job = {'job': turn['job'], 'revision': revision}
    await call(client, 'POST', f'/api/v1/builder/{pid}/generate', {**job, 'session': session})
    return await call(client, 'POST', f'/api/v1/builder/{pid}/startup', {**job, 'started': started})


async def open_lease(client, pid, session, revision):
    return await call(client, 'POST', f'/api/v1/builder/{pid}/runtime/open', {'session': session, 'revision': revision})


async def act(client, pid, session, lease, action, payload=None, revision=None, expected=200):
    body = {'action': action, 'input': payload or {}, 'revision': revision, 'generation': lease['generation'], 'session': session}
    response = await client.post(f'/api/v1/builder/{pid}/actions', json=body)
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


async def run(folder):
    engine = create_async_engine(f'sqlite+aiosqlite:///{folder}/v5.db')
    async with engine.begin() as conn:
        for model in (b.Project, Record):
            await conn.run_sync(model.__table__.create)
    b.db_manager = SimpleNamespace(session=async_sessionmaker(engine, expire_on_commit=False))
    builder_ai.AIHubService = Fixture
    app = build_app(engine)
    transport = httpx.ASGITransport(app=app)
    session = 'session-v5-a'

    async with httpx.AsyncClient(transport=transport, base_url='http://v5') as client:
        # --- Local probe module sanity (hosted evidence is recorded separately) ---
        probe = builder_wasm_probe.probe()
        assert probe['status'] == 'pass' and all(c['status'] == 'pass' for c in probe['checks'].values()), probe
        print('Probe module (local): load=42, fuel/deadline trap, memory grow -1, unlinked WASI import fails')

        # --- Row 1: Backend execution, no browser ---
        a = await call(client, 'POST', '/api/v1/builder', {'text': 'Task list A'})
        bproj = await call(client, 'POST', '/api/v1/builder', {'text': 'Task list B'})
        assert a['execution'] == 'app-sandbox' and bproj['execution'] == 'app-sandbox'
        assert 'runtime' not in a and 'runtime' not in bproj
        a = await build(client, a['id'])
        bproj = await build(client, bproj['id'])
        assert a['revision'] == 1 and bproj['revision'] == 1

        state_a = await body_of(a['id'])
        key_a = state_a['runtime']['key']
        key_b = (await body_of(bproj['id']))['runtime']['key']
        assert key_a == f"{b.SANDBOX_NAMESPACE}:test-a:{a['id']}"
        assert key_b == f"{b.SANDBOX_NAMESPACE}:test-a:{bproj['id']}" and key_a != key_b
        assert state_a['runtime']['generation'] == 1

        lease_a = await open_lease(client, a['id'], session, 1)
        assert lease_a['revision'] == 1
        empty = await act(client, a['id'], session, lease_a, 'create_task', {'title': '   '}, 1)
        assert empty == {'status': 422, 'body': {'error': 'Use a non-empty task title up to 2000 characters'}}
        assert await rows(a['id']) == [], 'B01: body-level 422 must not commit queued creates'
        created = await act(client, a['id'], session, lease_a, 'create_task', {'title': '  first task  '}, 1)
        assert created['status'] == 201 and created['body']['item']['values'] == {'text': 'first task', 'done': 'no'}
        stored = await rows(a['id'])
        assert len(stored) == 1 and stored[0]['values']['text'] == 'first task'
        assert 'records' not in created
        print(f"Row1 backend execution: app={a['id']} revision=1 action=create_task binding={key_a}")

        # --- Row 2: Isolation and stable binding ---
        await call(client, 'POST', f"/api/v1/builder/{a['id']}/runtime/close", {'session': session, 'generation': lease_a['generation']})
        lease_b = await open_lease(client, bproj['id'], session, 1)
        assert await act(client, bproj['id'], session, lease_b, 'list_tasks', {}, 1) == {'status': 200, 'body': {'items': []}}
        await call(client, 'POST', f"/api/v1/builder/{bproj['id']}/runtime/close", {'session': session, 'generation': lease_b['generation']})
        lease_a = await open_lease(client, a['id'], session, 1)
        listed = await act(client, a['id'], session, lease_a, 'list_tasks', {}, 1)
        assert len(listed['body']['items']) == 1
        # A reopened App gets a clean JS heap; ephemeral state does not leak across releases.
        leak_a1 = await act(client, a['id'], session, lease_a, 'leak', {}, 1)
        await call(client, 'POST', f"/api/v1/builder/{a['id']}/runtime/close", {'session': session, 'generation': lease_a['generation']})
        lease_a = await open_lease(client, a['id'], session, 1)
        leak_a2 = await act(client, a['id'], session, lease_a, 'leak', {}, 1)
        assert leak_a1['body']['value'] == 1 and leak_a2['body']['value'] == 1, 'fresh guest per lease'

        before_calls = await body_of(a['id'])
        for _ in range(3):
            await act(client, a['id'], session, lease_a, 'list_tasks', {}, 1)
        after_calls = await body_of(a['id'])
        assert after_calls['runtime'] == before_calls['runtime'], 'No per-request provisioning'

        lease_a = await open_lease(client, a['id'], session, 1)
        edited = await build(client, a['id'], 'edit title', revision=1)
        assert edited['revision'] == 2
        edited_state = await body_of(a['id'])
        assert edited_state['runtime']['key'] == key_a and edited_state['runtime']['generation'] == 2
        assert len(await rows(a['id'])) == 1
        # Old lease cannot act against the new revision.
        await act(client, a['id'], session, lease_a, 'list_tasks', {}, 1, expected=409)

        reopened = await call(client, 'GET', f"/api/v1/builder/{a['id']}")
        assert reopened['records'] == [] and reopened['revision'] == 2 and reopened['execution'] == 'app-sandbox'
        assert 'runtime' not in reopened

        # Simulated trusted backend restart: a brand-new FastAPI app on the same database.
        lease_a = await open_lease(client, a['id'], session, 2)
        restarted = build_app(engine)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=restarted), base_url='http://v5') as client2:
            again = await act(client2, a['id'], session, lease_a, 'list_tasks', {}, 2)
            assert len(again['body']['items']) == 1
            state_after = await body_of(a['id'])
            assert state_after['runtime']['key'] == key_a
        print('Row2 isolation/binding: distinct keys, isolated snapshots, clean heap per lease, stable binding after edit/reopen')

        # --- Row 3: Capability and resource limits ---
        started_at = asyncio.get_event_loop().time()
        spin = await act(client, a['id'], session, lease_a, 'spin', {'loop': 'yes'}, 2, expected=500)
        elapsed = asyncio.get_event_loop().time() - started_at
        assert elapsed < 3, elapsed
        bomb = await act(client, a['id'], session, lease_a, 'bomb', {'bomb': 'yes'}, 2, expected=500)
        big = await act(client, a['id'], session, lease_a, 'big_output', {'big': 'yes'}, 2, expected=500)
        too_big = await act(client, a['id'], session, lease_a, 'create_task', {'title': 'x' * 30000}, 2, expected=413)
        unknown = await act(client, a['id'], session, lease_a, 'not_declared', {}, 2, expected=404)
        assert 'Guest trapped' in spin['detail'] and 'out of memory' in bomb['detail'].lower(), (spin, bomb)
        assert 'exceeds limit' in too_big['detail'] and 'Unknown action' in unknown['detail']
        # The trapped guest was discarded and reopened cleanly in the same slot.
        healthy_after = await act(client, a['id'], session, lease_a, 'list_tasks', {}, 2)
        assert healthy_after['status'] == 200
        assert builder_runner.SLOT.counters['peak_active_stores'] <= 1

        # Static server validation rejects ambient capabilities.
        plan = await call(client, 'POST', f"/api/v1/builder/{a['id']}/plan", {'text': 'forbidden server', 'revision': 2})
        await call(client, 'POST', f"/api/v1/builder/{a['id']}/generate", {'job': plan['job'], 'revision': 2}, expected=422)
        assert (await call(client, 'GET', f"/api/v1/builder/{a['id']}"))['revision'] == 2
        print(f'Row3 limits: spin trapped in {elapsed:.2f}s, memory bomb rejected, output/input bounded, unknown action 404, trap-reopen healthy')

        # --- Row 4: Activation and write safety ---
        rev_before = (await call(client, 'GET', f"/api/v1/builder/{a['id']}"))['revision']
        plan = await call(client, 'POST', f"/api/v1/builder/{a['id']}/plan", {'text': 'throw candidate', 'revision': rev_before})
        await call(client, 'POST', f"/api/v1/builder/{a['id']}/generate", {'job': plan['job'], 'revision': rev_before, 'session': session}, expected=422)
        assert (await call(client, 'GET', f"/api/v1/builder/{a['id']}"))['revision'] == rev_before

        # Wrong digest and missing probe cannot promote even with started:true.
        plan = await call(client, 'POST', f"/api/v1/builder/{a['id']}/plan", {'text': 'build', 'revision': rev_before})
        await call(client, 'POST', f"/api/v1/builder/{a['id']}/generate", {'job': plan['job'], 'revision': rev_before, 'session': session})
        async with b.store(True) as db:
            row = await db.scalar(select(b.Project).where(b.Project.project_key == a['id']))
            state = json.loads(row.body)
            state['staged']['digest'] = '0' * 64
            row.body = json.dumps(state)
        await call(client, 'POST', f"/api/v1/builder/{a['id']}/startup", {'job': plan['job'], 'revision': rev_before, 'started': True}, expected=409)
        assert (await call(client, 'GET', f"/api/v1/builder/{a['id']}"))['revision'] == rev_before

        plan = await call(client, 'POST', f"/api/v1/builder/{a['id']}/plan", {'text': 'build', 'revision': rev_before})
        await call(client, 'POST', f"/api/v1/builder/{a['id']}/generate", {'job': plan['job'], 'revision': rev_before, 'session': session})
        async with b.store(True) as db:
            row = await db.scalar(select(b.Project).where(b.Project.project_key == a['id']))
            state = json.loads(row.body)
            state['staged'].pop('probe', None)
            row.body = json.dumps(state)
        await call(client, 'POST', f"/api/v1/builder/{a['id']}/startup", {'job': plan['job'], 'revision': rev_before, 'started': True}, expected=409)
        assert (await call(client, 'GET', f"/api/v1/builder/{a['id']}"))['revision'] == rev_before

        # Stale job cannot promote.
        await call(client, 'POST', f"/api/v1/builder/{a['id']}/plan", {'text': 'build', 'revision': rev_before})
        await call(client, 'POST', f"/api/v1/builder/{a['id']}/startup", {'job': plan['job'], 'revision': rev_before, 'started': True}, expected=409)

        # Failed restore keeps the old revision.
        state = await body_of(a['id'])
        old = state['versions'][0]
        old['files']['server.js'] = "function handle(action, input) { throw new Error('boom'); }"
        old['digest'] = builder_versions.digest(old)
        async with b.store(True) as db:
            row = await db.scalar(select(b.Project).where(b.Project.project_key == a['id']))
            current = json.loads(row.body)
            current['versions'][0] = old
            row.body = json.dumps(current)
        key = f"{a['id']}:1:{old['digest']}"
        await call(client, 'POST', f"/api/v1/builder/{a['id']}/restore", {'key': key, 'revision': rev_before, 'session': session}, expected=422)
        assert (await call(client, 'GET', f"/api/v1/builder/{a['id']}"))['revision'] == rev_before

        # Pause an old write after the fence read (inside the transaction), activate a new revision, resume: CAS must reject.
        gate = asyncio.Event()
        release = asyncio.Event()

        async def pause(pid):
            gate.set()
            await release.wait()

        lease_a = await open_lease(client, a['id'], session, rev_before)
        b.hooks['after_fence_read'] = pause
        try:
            before_rows = len(await rows(a['id']))
            pending = asyncio.create_task(act(client, a['id'], session, lease_a, 'create_task', {'title': 'must not commit'}, rev_before, expected=409))
            await asyncio.wait_for(gate.wait(), 5)
            # Activation while the old transaction holds its read: CAS body compare must fail afterwards.
            promoted = await build(client, a['id'], 'build', revision=rev_before)
            assert promoted['revision'] == rev_before + 1
            release.set()
            stale = await pending
            assert 'changed' in stale['detail'] or 'changed' in stale['detail'].lower(), stale
            after_rows = await rows(a['id'])
            assert len(after_rows) == before_rows and all(r['values'].get('text') != 'must not commit' for r in after_rows)
        finally:
            b.hooks['after_fence_read'] = None
        print('Row4 activation/write safety: throwing candidate, wrong digest, missing probe, stale job rejected; failed restore keeps revision; paused write fenced by CAS')

        # --- Sandbox mode has no legacy fallback routes ---
        await call(client, 'POST', f"/api/v1/builder/{a['id']}/records", {'revision': 1, 'op': 'create', 'values': {'text': 'x'}}, expected=409)
        await act(client, a['id'], session, lease_a, 'list_tasks', {}, rev_before, expected=409)
        final = await call(client, 'GET', f"/api/v1/builder/{a['id']}")
        assert final['execution'] == 'app-sandbox' and final['records'] == []
        exported = await call(client, 'POST', f"/api/v1/builder/{a['id']}/export", {'key': final['history'][-1]['key']})
        assert exported['files']['server.js'] and exported['artifact']['interpreter']['sha256'] == builder_runner.INTERPRETER['sha256']
        assert exported['artifact']['policy']['deadline_ms'] == builder_runner.POLICY['deadline_ms']
        print('Sandbox legacy routes rejected (409), export carries active server.js and pinned interpreter profile')

    # --- Row 5: Interactive Preview uses the backend actions (real Chromium fixture) ---
    browser_app = build_app(engine)
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        server = uvicorn.Server(uvicorn.Config(browser_app, log_level='error', lifespan='off'))
        task = asyncio.create_task(server.serve(sockets=[sock]))
        try:
            for _ in range(100):
                if server.started:
                    break
                await asyncio.sleep(0.02)
            assert server.started
            proc = await asyncio.create_subprocess_exec(
                'node', 'scripts/sandbox-http.mjs', str(sock.getsockname()[1]), folder, cwd='../frontend')
            code = await proc.wait()
            assert code == 0, f'sandbox browser fixture failed with {code}'
        finally:
            server.should_exit = True
            await task
    await engine.dispose()


if __name__ == '__main__':
    with TemporaryDirectory() as directory:
        asyncio.run(run(directory))
    print('V5 sandbox local contract suite passed')
