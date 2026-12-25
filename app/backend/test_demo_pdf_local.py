"""Opt-in: real résumé AI and PDFs, in-process requests, synthetic identities and local SQLite only."""
import asyncio
import logging
from types import SimpleNamespace
from unittest.mock import patch
import fitz
import httpx
from fastapi import FastAPI
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker
from routers import resume as r, builder as b
from models.resume_orders import ResumeOrders
from services.builder_ai import AIHubService

NOTES = ('Avery North, product designer targeting design roles. Portland, Oregon. '
         'avery@example.org. Designer at Skylark Studio from 2021 to present. '
         'Built a shared Figma design system covering 35 components. Led usability '
         'interviews with 15 customers and cut onboarding time by 25 percent. '
         'BA Graphic Design, Sample College, 2020. Skills: prototyping, Figma, user research.')


async def check(client, identity):
    async def post(path, data, status=200):
        response = await client.post(path, json=data)
        assert response.status_code == status, (path, response.status_code)
        return response

    async def read(pid):
        response = await client.get('builder/' + pid)
        response.raise_for_status()
        return response.json()

    copies = []
    with patch.object(AIHubService, 'gentxt', side_effect=AssertionError('No AI on import')) as ai:
        for sid in ('calculator','snake','draftline-resume','draftline-resume'):
            pid = (await post('builder/starters/'+sid,{})).json()['id']
            result = await read(pid)
            assert result['files'] == b.extract(sid) and result['revision'] == 1
            assert not result['draft'] and not result['records'] and not result['values']
            assert result['execution'] == 'pinned' and not result['messages']
            assert 'web-sdk' not in result['files']['app.js']
            assert all(name.endswith(('.tsx','.ts','.css','.js','.html','.json')) for name in result['files'])
            copies.append(pid)
        ai.assert_not_called()
    assert len(set(copies)) == 4
    print('Four fresh projects; three pinned ZIPs match stored files; zero model calls')
    for pid,key,value in [(copies[0],'demo:math','["6 + 7 = 13"]'),(copies[1],'demo:best','7')]:
        await post('builder/'+pid+'/state',{'value':value})
        assert (await read(pid))['values']=={key:value}
    private='builder/'+copies[2]+'/resume/'
    other='builder/'+copies[3]+'/resume/'
    for prefix in ('resume/', private):
        scoped=prefix==private
        draft=(await post(prefix+('build' if scoped else 'demo/build'), {'notes':NOTES})).json()
        assert ('access_token' in draft) != scoped
        auth={'draft_id':draft['draft_id']}
        if not scoped:
            auth['access_token']=draft['access_token']
        if draft['questions']:
            draft=(await post(prefix+'answer', dict(**auth,answers=[dict(question=str(q),answer=NOTES) for q in draft['questions']]))).json()
        for i,layout in enumerate(['classic','modern','editorial']*4):
            name='Jordan Vale '+str(i)
            doc=dict(draft['resume'],name=name,headline='Lead Product Designer')
            body=dict(**auth,resume=doc)
            saved=await post(prefix+'save',body) if scoped else await client.put(prefix+'draft',json=body)
            assert saved.status_code==200 and not saved.json()['paid']
            with patch.object(r,'render_pdf',wraps=r.render_pdf) as render:
                pdf=await post(prefix+('export' if scoped else 'demo/export'),dict(**auth,layout=layout))
                assert render.call_args.args[2]==layout
            with fitz.open(stream=pdf.content,filetype='pdf') as opened:
                text=''.join(opened[0].get_text().lower().split())
                assert len(opened)==1 and 'jordanvale'+str(i) in text and 'leadproductdesigner' in text
        print('Private' if scoped else 'Demo','12 one-page PDFs, all three layouts and updated selectable names')
        if not scoped:
            await post('resume/export',dict(**auth,layout='modern'),402)
            continue
        restored=await read(copies[2])
        assert restored['draft']==auth['draft_id'] and 'private_draft' not in restored
        assert (await post(private+'load',auth)).json()['resume']['name']==name
        assert not (await read(copies[3]))['draft']
        await post(other+'load',auth,404)
        identity.id='second-local-owner'
        await post(private+'load',auth,404)
        identity.id='local-owner'
        assert restored['files']==b.extract('draftline-resume')
        print('Reopen OK, separate project and synthetic owner denied; archive unchanged')


async def main():
    logging.disable(logging.CRITICAL)
    engine=create_async_engine('sqlite+aiosqlite:///:memory:')
    sessions=async_sessionmaker(engine,expire_on_commit=False)
    async def local():
        async with sessions() as db:
            yield db
    app=FastAPI()
    app.include_router(r.router)
    app.include_router(b.router)
    identity=SimpleNamespace(id='local-owner')
    app.dependency_overrides[r.get_db]=local
    app.dependency_overrides[b.get_current_user]=lambda:identity
    try:
        async with engine.begin() as con:
            for model in (r.ResumeDrafts,r.ResumeRateLimits,ResumeOrders,b.Project,b.Record):
                await con.run_sync(model.__table__.create)
        with patch.object(b,'db_manager',SimpleNamespace(session=sessions)):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='http://test/api/v1/') as client:
                await check(client,identity)
    finally:
        await engine.dispose()


if __name__=='__main__':
    asyncio.run(main())
