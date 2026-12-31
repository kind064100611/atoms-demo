"""Real runtime AI with temporary records; simulate browser acknowledgments, never execute generated JS here."""
import asyncio
import json
import logging
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from routers import builder as b
from services import builder_ai


async def check_source():
    owner = SimpleNamespace(id='local-only')
    idea = ('Make a small seed lot log. Save a label, seeds planted and sprouts as string fields label, planted, sprouts. '
            'Show each lot and its germination percentage (sprouts divided by planted times 100). Require planted > 0. Use draftline.create and list.')
    # Exercise edits on a saved browser-mode project; the real creation API requires a sandbox.
    pid = str(uuid4())
    async with b.store(True) as db:
        db.add(b.Project(user_id=owner.id, project_key=pid, title=idea[:60], body=json.dumps(
            dict(id=pid, title=idea[:60], idea=idea, messages=[], revision=0, versions=[], execution='isolated-vm'))))

    async def decide(text, revision, expected):
        turn = await b.prepare(pid, b.Change(text=text, revision=revision), owner)
        assert turn['state'] == expected, turn['state']
        public = turn['plan']
        print(public['outcome'], public['overview'] or public['question'] or public['reason'], flush=True)
        return b.Job(job=turn['job'], revision=revision)

    async def generate(job, started=True):
        staged = await b.revise(pid, job, owner)
        pending = await b.project(pid, owner)
        assert pending['revision'] == job.revision and 'staged' not in pending
        assert pending['messages'][-1]['events'] == ['Request received','Plan ready','Generating source','Candidate received','Validation passed']
        # The local test exercises the callback contract only, not actual VM readiness.
        result = await b.startup(pid, b.Startup(**job.model_dump(), started=started), owner)
        turn = result['messages'][-1]
        assert 'Preview loaded' not in turn['events']
        if started:
            assert result['revision'] == job.revision + 1 and result['files'] == staged['files']
            assert turn['events'][-1] == 'Revision saved'
            print('Saved via simulated startup:', result['revision'], turn['files'], flush=True)
        else:
            assert turn['events'][-1] == 'Preview startup failed'
        return result

    first = await generate(await decide(idea, 0, 'planned'))
    js = first['files']['app.js']
    assert all(token in js for token in ('planted','sprouts','100','.create(','.list('))
    row, = await b.mutate(pid, b.Operation(revision=1, op='create', values={'label':'LocalSample','planted':'20','sprouts':'16'}), owner)
    change = 'Add a pass/fail badge based on the percentage we discussed. My program has a mandatory cutoff, but I have not said what it is. Do not assume one.'
    await decide(change, 1, 'question')
    waiting = await b.project(pid, owner)
    assert waiting['files'] == first['files'] and waiting['revision'] == 1 and waiting['messages'][-1]['events'] == ['Request received','Clarification needed']
    second = await generate(await decide('Use 73 percent or higher to pass.', 1, 'planned'))
    assert second['requirements'][-1]['original'] == change
    js2 = second['files']['app.js']
    assert js2 != js and all(token in js2 for token in ('73','sprouts','planted','.create(','.list('))
    assert second['records'] == [row] and await b.project(pid, owner) == second
    style = await decide('Change only the heading color to dark teal.', 2, 'planned')
    failed = await generate(style, False)
    assert failed['files'] == second['files'] and failed['revision'] == 2
    await decide('Require live remote server synchronization every second across devices. Offline substitutes are not acceptable.', 2, 'blocked')
    blocked = await b.project(pid, owner)
    assert blocked['messages'][-1]['events'] == ['Request received', 'Blocked']
    assert blocked['messages'][-1]['plan']['reason'] and blocked['files'] == second['files']
    broken = dict(title='Invalid', files={**second['files'], 'app.js':'function invalid( { document.addEventListener('})
    with patch.object(b, 'plan', return_value=second['messages'][-1]['plan']):
        job = await decide('Invalid fixture', 2, 'planned')
    with patch.object(builder_ai.AIHubService, 'gentxt', return_value=SimpleNamespace(content=json.dumps(broken))):
        try:
            await b.revise(pid, job, owner)
        except HTTPException as exc:
            assert exc.status_code == 422
        else:
            raise AssertionError('Invalid JS accepted')
    after = await b.project(pid, owner)
    assert all(after[k] == second[k] for k in ('revision','records','files'))
    assert after['messages'][-1]['events'] == ['Request received','Plan ready','Generating source','Candidate received','Build failed']
    print('Reopen, clarification, scoped record, simulated startup failure, blocked request and invalid JS retention passed')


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
