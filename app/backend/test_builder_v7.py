"""Deterministic V7 regression suite: runtime ownership, lease fencing, gates, V5 digest.

Runs the real builder router on loopback ASGI with disposable SQLite and the
real Runner/Wasmtime/QuickJS. Hosted topology is reported separately and is
NOT proven by these local tests.
"""
import asyncio
import json
import os
import threading
import time
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.sql.dml import Update

os.environ.setdefault('ENVIRONMENT', 'dev')
os.environ['BUILDER_SANDBOX_ROLLOUT'] = 'true'

from test_builder_v6 import (  # noqa: E402
    Fixture, Record, action_body, act, b, body_of, build, build_app, builder_ai,
    builder_runner, builder_versions, call, close_lease, open_lease, rows, tele,
)

# Independently computed with the actual V5 implementation (f43996f): its POLICY
# literal includes max_concurrency=4 and queue_timeout_s=1.0 and no mount key.
V5_FILES = {
    'index.html': '<html><head><link rel="stylesheet" href="styles.css"><script src="app.js" defer></script></head><body><form><input id="task" required><button>Add</button></form><section></section></body></html>',
    'styles.css': 'body{font-family:sans-serif}button{padding:4px}',
    'app.js': "console.log('v5 fixture');",
    'server.js': "function handle(action, input) {\n  if (action === 'list_tasks') return {status: 200, body: {items: records.list()}};\n  if (action === 'create_task') { var title = typeof input.title === 'string' ? input.title.trim() : ''; if (!title) return {status: 422, body: {error: 'invalid'}}; return {status: 201, body: {item: records.create({text: title, done: 'no'})}}; }\n  return {status: 404, body: {error: 'unknown'}};\n}",
    'manifest.json': json.dumps({'actions': ['create_task', 'list_tasks']}),
}
V5_DIGEST = 'd5380a436d844678e6d890c3d422dff46292f7756502dafe70d510736fe8f470'


async def plan_job(client, pid, revision, text='build'):
    turn = await call(client, 'POST', f'/api/v1/builder/{pid}/plan', {'text': text, 'revision': revision})
    return turn['job']


async def run(folder):
    engine = create_async_engine(f'sqlite+aiosqlite:///{folder}/v7.db')
    async with engine.begin() as conn:
        for model in (b.Project, Record):
            await conn.run_sync(model.__table__.create)
    b.db_manager = SimpleNamespace(session=async_sessionmaker(engine, expire_on_commit=False))
    fixture = Fixture()
    builder_ai.AIHubService = lambda: fixture
    app = build_app(engine, fixture)
    client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://v7')
    admin = {'X-Fixture': 'admin'}
    sess_a, sess_b = 'session-alpha', 'session-beta'
    try:
        a = await call(client, 'POST', '/api/v1/builder', {'text': 'App A'})
        bproj = await call(client, 'POST', '/api/v1/builder', {'text': 'App B'})
        a = await build(client, a['id'], session=sess_a)
        bproj = await build(client, bproj['id'], session=sess_a)
        assert a['revision'] == 1 and bproj['revision'] == 1

        # ---------------- R01: exclusive lifecycle transition during construction ----------------
        entered = threading.Event()
        release = threading.Event()

        def pause_construct():
            if not entered.is_set():
                entered.set()
                release.wait(10)

        builder_runner.SLOT.hooks['after_construct'] = pause_construct
        opening = asyncio.create_task(open_lease(client, a['id'], sess_a, 1))
        deadline = time.monotonic() + 5
        while not entered.is_set() and time.monotonic() < deadline:
            await asyncio.sleep(0.01)
        assert entered.is_set(), 'constructor hook never ran'
        assert tele()['state'] == 'opening' and tele()['live_stores'] == 1, tele()
        busy_open = await client.post(f"/api/v1/builder/{bproj['id']}/runtime/open",
                                      json={'session': sess_a, 'revision': 1})
        assert busy_open.status_code == 503, busy_open.text
        busy_close = await client.post(f"/api/v1/builder/{a['id']}/runtime/close",
                                       json={'session': sess_a, 'generation': 1})
        assert busy_close.status_code == 503, busy_close.text
        state_a = await body_of(a['id'])
        version_a = state_a['versions'][-1]
        profile_a = builder_versions.profile_for(version_a)
        try:
            await asyncio.to_thread(builder_runner.SLOT.probe, 'test-a', sess_a,
                                    version_a['files']['server.js'], version_a['files']['manifest.json'],
                                    profile_a, None, 'dev')
            raise AssertionError('probe should be rejected while construction holds the transition')
        except builder_runner.RunnerError as exc:
            assert exc.status == 503, exc
        assert tele()['state'] == 'opening' and tele()['live_stores'] == 1, tele()
        assert tele()['peak_active_stores'] == 1, tele()
        release.set()
        lease_a = await opening
        assert lease_a['revision'] == 1 and tele()['state'] == 'active' and tele()['live_stores'] == 1
        builder_runner.SLOT.hooks.pop('after_construct', None)

        # A failing constructor must dispose its Store before clearing 'opening'.
        boom = {'armed': True}

        def fail_construct():
            if boom['armed']:
                boom['armed'] = False
                raise RuntimeError('simulated constructor failure')

        builder_runner.SLOT.hooks['after_construct'] = fail_construct
        failed = await client.post(f"/api/v1/builder/{bproj['id']}/runtime/open",
                                   json={'session': sess_a, 'revision': 1})
        assert failed.status_code == 500, failed.text
        assert tele()['live_stores'] == 0 and tele()['state'] == 'empty', tele()
        builder_runner.SLOT.hooks.pop('after_construct', None)
        assert tele()['peak_active_stores'] == 1, tele()
        lease_b = await open_lease(client, bproj['id'], sess_a, 1)
        assert tele()['live_stores'] == 1 and tele()['active']['app'] == bproj['id']
        print('R01: paused constructor keeps state=opening and one Store; open/probe/close rejected busy; constructor failure disposes before empty')

        # ---------------- R02: stale action cannot execute in the replacement App's guest ----------------
        lease_a = await open_lease(client, a['id'], sess_a, 1)
        await act(client, a['id'], sess_a, lease_a, 'create_task', {'title': 'MARKER-A'}, 1)
        state_b = await body_of(bproj['id'])
        version_b = state_b['versions'][-1]
        profile_b = builder_versions.profile_for(version_b)
        digest_b = builder_versions.digest(version_b)
        real_action = builder_runner.SLOT._action
        fired = {'done': False}

        class RacingLock:
            def acquire(self, *args, **kwargs):
                if not fired['done']:
                    fired['done'] = True
                    # Simulates the old interleaving: a switch lands after the stale
                    # caller's pre-admission check but before it acquires the action lock.
                    builder_runner.SLOT.open('test-a', sess_a, bproj['id'], 'dev', 1, digest_b,
                                             profile_b, version_b['files']['server.js'],
                                             version_b['files']['manifest.json'])
                return real_action.acquire(*args, **kwargs)

            def release(self):
                return real_action.release()

        builder_runner.SLOT._action = RacingLock()
        try:
            raced = await client.post(f"/api/v1/builder/{a['id']}/actions",
                                      json=action_body(sess_a, lease_a, 1, 'leak'))
        finally:
            builder_runner.SLOT._action = real_action
        assert fired['done'], 'race hook never fired'
        assert raced.status_code == 409, raced.text
        assert tele()['active']['app'] == bproj['id'] and tele()['live_stores'] == 1, tele()
        # B's guest must not have executed A's action/snapshot: its heap counter is still fresh.
        lease_b2 = await open_lease(client, bproj['id'], sess_a, 1)
        leak_b = await act(client, bproj['id'], sess_a, lease_b2, 'leak', {}, 1)
        assert leak_b['body']['value'] == 1, f"A's action ran in B's guest: {leak_b}"
        listed_b = await act(client, bproj['id'], sess_a, lease_b2, 'list_tasks', {}, 1)
        assert listed_b['body']['items'] == [], listed_b
        print('R02: stale action rejected 409 after admission; replacement guest never received the old snapshot')

        # ---------------- R03: switch A->B without revision change revokes A's write ----------------
        lease_a = await open_lease(client, a['id'], sess_a, 1)
        gate = asyncio.Event()
        release2 = asyncio.Event()

        async def pause(pid):
            gate.set()
            await release2.wait()

        b.hooks['before_action_tx'] = pause
        try:
            pending = asyncio.create_task(client.post(
                f"/api/v1/builder/{a['id']}/actions",
                json=action_body(sess_a, lease_a, 1, 'create_task', {'title': 'stale-A-write'})))
            await asyncio.wait_for(gate.wait(), 5)
            lease_b3 = await open_lease(client, bproj['id'], sess_a, 1)
            assert tele()['active']['app'] == bproj['id'], tele()
            release2.set()
            stale = await pending
            assert stale.status_code == 409, stale.text
            assert 'changed' in stale.text.lower() or 'revoked' in stale.text.lower(), stale.text
            assert all(r['values'].get('text') != 'stale-A-write' for r in await rows(a['id']))
            # A stale close of the old lease must not close or revoke B.
            assert await close_lease(client, a['id'], sess_a, lease_a['generation']) == {'closed': True}
            assert tele()['active']['app'] == bproj['id'] and tele()['live_stores'] == 1, tele()
            assert (await act(client, bproj['id'], sess_a, lease_b3, 'list_tasks', {}, 1))['status'] == 200
        finally:
            b.hooks['before_action_tx'] = None
        print('R03: A paused after guest execution, switch A->B without revision change, A rejected 409 and wrote nothing; stale close left B usable')

        # Pause after the final lease check, rather than before the action transaction.
        lease_a = await open_lease(client, a['id'], sess_a, 1)
        checked, finish_write, committed = asyncio.Event(), asyncio.Event(), asyncio.Event()
        execute, commit = AsyncSession.execute, AsyncSession.commit
        writer = None

        async def pause_cas(self, statement, *args, **kwargs):
            nonlocal writer
            if writer is None and isinstance(statement, Update) and statement.table.name == 'builder_projects':
                writer = self
                checked.set()
                await finish_write.wait()
            return await execute(self, statement, *args, **kwargs)

        async def observe_commit(self):
            await commit(self)
            if self is writer:
                committed.set()

        with patch.object(AsyncSession, 'execute', pause_cas), patch.object(AsyncSession, 'commit', observe_commit):
            pending = asyncio.create_task(act(client, a['id'], sess_a, lease_a, 'create_task',
                                              {'title': 'commit before switching'}, 1))
            try:
                await asyncio.wait_for(checked.wait(), 5)
                # Cancellation must not release the fence while the database operation can still land.
                pending.cancel()
                result = await asyncio.gather(pending, return_exceptions=True)
                assert isinstance(result[0], asyncio.CancelledError), result
                await open_lease(client, bproj['id'], sess_a, 1, expected=503)
                assert tele()['active']['app'] == a['id']
            finally:
                finish_write.set()
                if not pending.done():
                    await asyncio.gather(pending, return_exceptions=True)
            await asyncio.wait_for(committed.wait(), 5)
        lease_b = await open_lease(client, bproj['id'], sess_a, 1)
        assert any(r['values'].get('text') == 'commit before switching' for r in await rows(a['id']))
        wrong_lease = {'session': sess_a, 'generation': lease_b['generation']}
        for endpoint in ('close', 'renew'):
            await call(client, 'POST', f"/api/v1/builder/{a['id']}/runtime/{endpoint}", wrong_lease, expected=409)
        assert tele()['active']['app'] == bproj['id']

        # A delayed open must not persist over a newer lease for the same app.
        delayed, complete = asyncio.Event(), asyncio.Event()
        remember = b.remember_lease

        async def delay_remember(owner, pid, session, lease):
            if pid == a['id'] and not delayed.is_set():
                delayed.set()
                await complete.wait()
            return await remember(owner, pid, session, lease)

        with patch.object(b, 'remember_lease', delay_remember):
            first_open = asyncio.create_task(client.post(f"/api/v1/builder/{a['id']}/runtime/open",
                                                         json={'session': sess_a, 'revision': 1}))
            try:
                await asyncio.wait_for(delayed.wait(), 5)
                await open_lease(client, bproj['id'], sess_a, 1)
                current_a = await open_lease(client, a['id'], sess_a, 1)
            finally:
                complete.set()
            obsolete = await first_open
        assert obsolete.status_code == 409, obsolete.text
        assert (await body_of(a['id']))['runtime']['lease'] == current_a['generation']
        assert (await act(client, a['id'], sess_a, current_a, 'create_task', {'title': 'current lease'}, 1))['status'] == 201
        print('Late commit/open checks: switch stays blocked until commit settles; wrong-App renew/close and outdated open rejected')

        # ---------------- R04: workspace session is required and checked before any drain ----------------
        lease_a = await open_lease(client, a['id'], sess_a, 1)
        job = await plan_job(client, bproj['id'], 1, 'edit title')
        fixture.systems.pop('edit title', None)
        missing = await client.post(f"/api/v1/builder/{bproj['id']}/generate",
                                    json={'job': job, 'revision': 1})
        assert missing.status_code == 422, missing.text
        assert 'edit title' not in fixture.systems and (await body_of(bproj['id']))['messages'][-1]['state'] == 'planned'
        wrong = await client.post(f"/api/v1/builder/{bproj['id']}/generate",
                                  json={'job': job, 'revision': 1, 'session': sess_b})
        assert wrong.status_code == 503, wrong.text
        assert tele()['active']['app'] == a['id'] and tele()['live_stores'] == 1, tele()
        assert (await act(client, a['id'], sess_a, lease_a, 'list_tasks', {}, 1))['status'] == 200
        # Restore has the same requirement, checked before draining the active Store.
        edited = await build(client, a['id'], 'edit title', revision=1, session=sess_a)
        assert edited['revision'] == 2, edited
        state = await call(client, 'GET', f"/api/v1/builder/{a['id']}")
        key1 = state['history'][0]['key']
        lease_a = await open_lease(client, a['id'], sess_a, 2)
        missing = await client.post(f"/api/v1/builder/{a['id']}/restore",
                                    json={'key': key1, 'revision': 2})
        assert missing.status_code == 422, missing.text
        wrong = await client.post(f"/api/v1/builder/{a['id']}/restore",
                                  json={'key': key1, 'revision': 2, 'session': sess_b})
        assert wrong.status_code == 503, wrong.text
        assert tele()['active']['app'] == a['id'] and tele()['live_stores'] == 1, tele()
        assert (await act(client, a['id'], sess_a, lease_a, 'list_tasks', {}, 2))['status'] == 200
        restored = await client.post(f"/api/v1/builder/{a['id']}/restore",
                                     json={'key': key1, 'revision': 2, 'session': sess_a})
        assert restored.status_code == 200, restored.text
        assert restored.json()['revision'] == 3
        assert tele()['live_stores'] == 0, tele()
        print('R04: missing/wrong workspace session rejected before drain for generate and restore; active lease stayed usable')

        # ---------------- R05: one execution gate covers opening, actions, probes and restores ----------------
        lease_a = await open_lease(client, a['id'], sess_a, 3)
        os.environ['WEB_CONCURRENCY'] = '2'
        try:
            await open_lease(client, a['id'], sess_a, 3, expected=409)
            blocked = await client.post(f"/api/v1/builder/{a['id']}/actions",
                                        json=action_body(sess_a, lease_a, 3, 'list_tasks'))
            assert blocked.status_code == 409 and 'disabled' in blocked.text.lower(), blocked.text
            state = await call(client, 'GET', f"/api/v1/builder/{a['id']}")
            assert state['history'], 'history must stay readable while execution is blocked'
            exported = await call(client, 'POST', f"/api/v1/builder/{a['id']}/export",
                                  {'key': state['history'][-1]['key']})
            assert exported['files']['server.js'], 'export must stay readable while execution is blocked'
            job = await plan_job(client, a['id'], 3)
            gen = await client.post(f"/api/v1/builder/{a['id']}/generate",
                                    json={'job': job, 'revision': 3, 'session': sess_a})
            assert gen.status_code == 409, gen.text
            rest = await client.post(f"/api/v1/builder/{a['id']}/restore",
                                     json={'key': state['history'][0]['key'], 'revision': 3, 'session': sess_a})
            assert rest.status_code == 409, rest.text
            # Safe cleanup of the old lease is still allowed.
            assert await close_lease(client, a['id'], sess_a, lease_a['generation']) == {'closed': True}
            assert tele()['live_stores'] == 0, tele()
        finally:
            os.environ.pop('WEB_CONCURRENCY', None)
        print('R05: WEB_CONCURRENCY=2 blocks open/actions/probes/restores with 409; source/history/export and lease cleanup still work')

        # ---------------- R08: real V5 revision digest verifies against the pinned historical profile ----------------
        assert builder_runner.V5_POLICY['max_concurrency'] == 4
        assert builder_runner.V5_POLICY['queue_timeout_s'] == 1.0
        v5 = {'title': 'Historical V5 fixture', 'files': V5_FILES, 'framework': 'vanilla', 'digest': V5_DIGEST}
        assert builder_versions.digest(v5) == V5_DIGEST
        assert builder_versions.executable(v5) is False
        async with b.store(True) as db:
            row = await db.scalar(select(b.Project).where(b.Project.project_key == a['id']))
            current = json.loads(row.body)
            current['versions'][-1] = v5
            row.body = json.dumps(current)
        state = await call(client, 'GET', f"/api/v1/builder/{a['id']}")
        assert any(item['revision'] == 3 for item in state['history']), state['history']
        assert state['artifact']['policy']['max_concurrency'] == 4
        assert state['artifact']['policy']['queue_timeout_s'] == 1.0
        assert 'mount' not in state['artifact']
        exported = await call(client, 'POST', f"/api/v1/builder/{a['id']}/export",
                              {'key': state['history'][-1]['key']})
        assert exported['files']['server.js'] == V5_FILES['server.js']
        assert exported['executable'] is False
        await open_lease(client, a['id'], sess_a, 3, expected=409)
        # Digest is never rewritten by reading or exporting.
        current = await body_of(a['id'])
        assert current['versions'][-1]['digest'] == V5_DIGEST
        assert 'profile' not in current['versions'][-1]
        print('R08: real V5 revision (max_concurrency=4, queue_timeout_s=1.0) verifies for history/export; execution blocked until a verified rebuild')

        # ---------------- telemetry ----------------
        t = await call(client, 'GET', '/api/v1/builder/diagnostics/runtime', headers=admin)
        assert t['peak_active_stores'] == 1, t
        assert t['live_stores'] == 0, t
        print('V7 telemetry:', {k: t[k] for k in ('live_stores', 'peak_active_stores', 'stores_created', 'stores_disposed', 'teardown_ok', 'teardown_failed', 'rejected_busy', 'rejected_stale', 'probes')})
    finally:
        await client.aclose()
        builder_runner.SLOT.hooks.clear()
        if builder_runner.SLOT.state != 'empty':
            builder_runner.SLOT.recover()
        await engine.dispose()
    print('V7 backend regression suite passed')


if __name__ == '__main__':
    with TemporaryDirectory() as directory:
        asyncio.run(run(directory))
