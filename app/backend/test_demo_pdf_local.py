"""Opt-in in-memory export check with fictional notes and the real renderer."""
import asyncio
import logging
from unittest.mock import patch
from uuid import uuid4
import fitz
import httpx
from fastapi import FastAPI
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker
from routers import resume as r
from models.resume_orders import ResumeOrders

NOTES = ('Avery North, product designer targeting design roles. Portland, Oregon. '
         'avery@example.org. Designer at Skylark Studio from 2021 to present. '
         'Built a shared Figma design system covering 35 components. Led usability '
         'interviews with 15 customers and cut onboarding time by 25 percent. '
         'BA Graphic Design, Sample College, 2020. Skills: prototyping, Figma, user research.')


async def check(client):
    async def post(path, data, status=200):
        response = await client.post(path, json=data)
        assert response.status_code == status, (path, response.status_code)
        return response

    draft = (await post('demo/build', {'notes': NOTES})).json()
    auth = {k: draft[k] for k in ('draft_id', 'access_token')}
    if draft['questions']:
        draft = (await post('answer', dict(**auth, answers=[dict(question=str(q), answer=NOTES) for q in draft['questions']]))).json()
    doc = dict(draft['resume'], name='Jordan Vale', headline='Lead Product Designer')
    saved = await client.put('draft', json=dict(**auth, resume=doc))
    assert saved.status_code == 200 and not saved.json()['paid']
    session = (await post('demo/session', {})).json()
    access = dict(**auth, **session)

    async def allowance():
        return (await post('demo/allowance', access)).json()['remaining']

    assert await allowance() == 10
    payload = dict(**access, layout='editorial', export_id=str(uuid4()))
    with patch.object(r, 'render_pdf', wraps=r.render_pdf) as render:
        result = await post('demo/export', payload)
        assert render.call_args.args[2] == 'editorial'
    assert result.content.startswith(b'%PDF-')
    with fitz.open(stream=result.content, filetype='pdf') as pdf:
        text = ''.join(pdf[0].get_text().lower().split())
        assert len(pdf) == 1 and 'jordanvale' in text and 'leadproductdesigner' in text
    assert await allowance() == 9
    await post('demo/export', payload, 409)
    with patch.object(r, 'render_pdf', side_effect=r.PdfOverflowError('overflow')):
        await post('demo/export', dict(payload, export_id=str(uuid4())), 422)
    assert await allowance() == 9
    print('Editorial one-page PDF, latest selectable text, 10 to 9; duplicate and overflow not counted')
    for layout in ['classic','modern','editorial'] * 3:
        await post('demo/export', dict(payload, layout=layout, export_id=str(uuid4())))
    assert await allowance() == 0
    await post('demo/export', dict(payload, export_id=str(uuid4())), 429)
    await post('export', dict(**auth, layout='classic'), 402)
    assert not (await post('draft', auth)).json()['paid']
    print('All three layouts, quota exhausted after ten, paid route still gated')


async def main():
    logging.disable(logging.CRITICAL)
    engine = create_async_engine('sqlite+aiosqlite:///:memory:')
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    async def local():
        async with sessions() as db:
            yield db
    app = FastAPI()
    app.include_router(r.router)
    app.dependency_overrides[r.get_db] = local
    try:
        async with engine.begin() as con:
            for model in (r.ResumeDrafts, r.ResumeRateLimits, ResumeOrders):
                await con.run_sync(model.__table__.create)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test/api/v1/resume/') as client:
            await check(client)
    finally:
        await engine.dispose()


if __name__ == '__main__':
    asyncio.run(main())
