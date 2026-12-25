"""V7 functional regression checks. Only temporary SQLite, no deployed endpoints."""
import asyncio
import json
import tempfile
from datetime import timedelta
from pathlib import Path
from uuid import uuid4
from unittest.mock import patch

import fitz
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from core.database import get_db
from models.resume_drafts import ResumeDrafts as Draft
from models.resume_orders import ResumeOrders as Order
from models.resume_rate_limits import ResumeRateLimits as Ledger
from routers import resume
from services import resume_demo
from services.resume_common import hash_token, new_access_token, utcnow


async def run(directory):
    engine = create_async_engine(f'sqlite+aiosqlite:///{directory}/demo.db')
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    async with engine.begin() as conn:
        for model in (Draft, Ledger, Order):
            await conn.run_sync(model.__table__.create)

    async def local_db():
        async with sessions() as db:
            yield db

    app = FastAPI()
    app.dependency_overrides[get_db] = local_db
    app.include_router(resume.router)
    def client():
        return AsyncClient(transport=ASGITransport(app=app), base_url='https://fixture.invalid/api/v1/resume/')

    async def fixture(expired=False):
        secret = new_access_token()
        doc = {'name': 'Test Example', 'headline': 'Designer', 'summary': 'Fictional project',
               'sections': [{'kind': 'skills', 'title': 'Skills', 'skills': ['Drawing']}]}
        async with sessions() as db:
            row = Draft(access_token_hash=hash_token(secret), notes='V7-' + uuid4().hex,
                        resume_json=json.dumps(doc), paid=False, status='ready', selected_layout='classic',
                        expires_at=utcnow() + timedelta(hours=-1 if expired else 1))
            db.add(row)
            await db.commit()
            return {'draft_id': row.id, 'access_token': secret}

    async def count(c):
        response = await c.get('config')
        assert response.status_code == 200
        return response.json()['remaining']

    async def export(c, draft, action=None, layout='classic'):
        return await c.post('export', json={**draft, 'layout': layout, 'export_id': action or str(uuid4())})

    a1, a2, b1, old = await fixture(), await fixture(), await fixture(), await fixture(True)
    async with client() as a, client() as b:
        for c in (a, b):
            setup = await c.post('demo-session')
            assert setup.status_code == 200 and await count(c) == 10
            assert all(flag in setup.headers['set-cookie'].lower() for flag in ['secure','httponly','samesite=lax'])
        for c, draft in [(a, a1), (b, b1)]:
            read = await c.post('draft', json=draft)
            assert read.status_code == 200 and not read.json()['paid']
        doc = (await a.post('draft', json=a1)).json()['resume']
        doc['name'] = 'Demo Updated'
        assert (await a.put('draft', json={**a1, 'resume':doc})).status_code == 200
        first = str(uuid4())
        pdf = await export(a, a1, first)
        assert pdf.status_code == 200 and pdf.content.startswith(b'%PDF-')
        with fitz.open(stream=pdf.content, filetype='pdf') as parsed:
            assert len(parsed) == 1 and 'demo updated' in parsed[0].get_text().lower()
        assert await count(a) == 9 and await count(b) == 10
        print('Own reads 200; save 200; PDF 200, edited name, one page; A 10->9, B 10->10')
        assert (await export(a, a1, first)).status_code == 200 and await count(a) == 9
        assert (await export(b, b1)).status_code == 200 and await count(b) == 9
        assert (await export(a, old)).status_code == 410
        assert (await export(a, a1, layout='modern')).status_code == 422
        with patch.object(resume, 'render_pdf', side_effect=resume.PdfOverflowError('test overflow')):
            assert (await export(a, a1)).status_code == 422
        assert await count(a) == 9
        print('Replay 200, B own export 200, expired 410, layout 422, injected overflow 422; A 9->9 B 10->9')
        for i in range(8):
            assert (await export(a, a1 if i % 2 else a2)).status_code == 200
        assert await count(a) == 1
        results = await asyncio.gather(export(a, a1), export(a, a2))
        assert sorted(r.status_code for r in results) == [200,429]
        denied = await export(a, a1)
        assert denied.status_code == 429 and denied.json()['detail'] == resume_demo.EXHAUSTED
        assert (await export(a, a1, first)).status_code == 200 and await count(a) == 0
        assert (await a.put('draft',json={**a1,'contact':{'location':'Demo Town'}})).status_code == 200
        assert (await a.post('draft',json=a1)).json()['contact']['location'] == 'Demo Town'
        print('Eight exports 200 across drafts 9->1; race 200/429 1->0; next 429; replay 200; edit/read 200/200')
        async with sessions() as db:
            assert not await db.scalar(select(func.count()).select_from(Order))
            assert not await db.scalar(select(func.count()).select_from(Draft).where(Draft.paid.is_(True)))
            assert await db.scalar(select(func.count()).select_from(Ledger).where(Ledger.action.like('pdf:%'))) == 11
        with patch.object(resume_demo, 'RESUME_EXPORT_MODE', 'paid'):
            assert (await export(a, a1)).status_code == 402
        print('11 ledger uses in total; zero orders, zero paid drafts; paid mode unpaid 402')
    await engine.dispose()


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as temp:
        asyncio.run(run(Path(temp)))
