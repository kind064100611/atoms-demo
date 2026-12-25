"""Opt-in real-model source test. No browser, generated code execution or shared records."""
import asyncio
import hashlib
import json
import logging
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import HTTPException
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from routers import builder as b
from services import builder_ai


async def check_source():
    owner = SimpleNamespace(id='local-only')
    async def build(pid, text, revision):
        turn = await b.prepare(pid, b.Change(text=text, revision=revision), owner)
        assert turn['events'] == ['Request received', 'Plan ready'], turn['state']
        assert 'glaze' in json.dumps(turn['plan']).lower()
        result = await b.revise(pid, b.Job(job=turn['job'], revision=revision), owner)
        saved = result['messages'][-1]
        assert saved['events'] == turn['events'] + ['Generating source','Candidate received','Validation passed','Revision saved']
        assert saved['revision'] == revision + 1 and 'app.js' in saved['files']
        print('Verified plan and events', saved['revision'], saved['files'], flush=True)
        return result

    for name, text in [('utility', 'Build a compact kiln log using draftline.list and draftline.create to save glaze names and firing temperature as strings with keys glaze and temperature. Display recorded entries.')]:
        pid = (await b.create(b.Idea(text=text), owner))['id']
        first = await build(pid, text, 0)
        js = first['files']['app.js']
        assert first['revision'] == 1 and first['execution'] == 'isolated-vm'
        assert set(first['files']) == {'index.html','styles.css','app.js'}
        print(name, 'r1 JS bytes', len(js.encode()), 'digest', hashlib.sha256(js.encode()).hexdigest()[:12], flush=True)
        assert 'draftline' in js and '.create(' in js and '.list(' in js
        row, = await b.mutate(pid, b.Operation(revision=1, op='create', values={'glaze':'Sample','temperature':'800'}), owner)
        second = await build(pid, 'Add a live text filter for glaze names. Preserve all storage keys.', 1)
        assert second['revision'] == 2 and second['files']['app.js'] != js
        assert 'filter' in second['files']['app.js'].lower()
        print('utility r2 JS digest',hashlib.sha256(second['files']['app.js'].encode()).hexdigest()[:12])
        assert second['records'] == [row] and await b.project(pid, owner) == second
        broken = dict(title='Invalid', files={**second['files'], 'app.js':'function invalid( { document.addEventListener('})
        with patch.object(b, 'plan', return_value=second['messages'][-1]['plan']):
            turn = await b.prepare(pid, b.Change(text='change', revision=2), owner)
        with patch.object(builder_ai.AIHubService, 'gentxt', return_value=SimpleNamespace(content=json.dumps(broken))):
            try:
                await b.revise(pid, b.Job(job=turn['job'],revision=2),owner)
            except HTTPException as exc:
                assert exc.status_code == 422
            else:
                raise AssertionError('Invalid JS accepted')
        after = await b.project(pid,owner)
        assert all(after[k] == second[k] for k in ('revision','records','files'))
        assert after['messages'][-1]['events'] == ['Request received','Plan ready','Generating source','Candidate received','Build failed']
        changed, = await b.mutate(pid, b.Operation(revision=2, op='update', id=row['id'],version=1, values={'temperature':'900'}), owner)
        assert changed['values'] == {'glaze':'Sample','temperature':'900'}
        assert not await b.mutate(pid, b.Operation(revision=2, op='delete', id=row['id'],version=2), owner)
        print('Retained record on reload, invalid JS rejected (422), revision unchanged, CRUD passed')


async def main():
    logging.disable(logging.CRITICAL)
    engine = create_async_engine('sqlite+aiosqlite:///:memory:')
    try:
        async with engine.begin() as connection:
            for model in (b.Project, b.Record):
                await connection.run_sync(model.__table__.create)
        with patch.object(b, 'db_manager', SimpleNamespace(session=async_sessionmaker(engine, expire_on_commit=False))):
            await check_source()
    finally:
        await engine.dispose()


if __name__ == '__main__':
    asyncio.run(main())
