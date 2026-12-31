"""Local loopback integration suite; no production identities, storage or application server."""
import asyncio
import json
import os
import socket
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace

import uvicorn
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from routers import builder as b
from services import builder_ai

LIVE = '--model' in sys.argv
if LIVE and os.getenv('CI'):
    raise RuntimeError('Live generation disabled in CI')

HTML = '<html><head><link rel="stylesheet" href="styles.css"><script src="app.js" defer></script></head><body>{}</body></html>'
FORM = '<form><input id="task" required><button>Add</button></form><section></section>'
TODO = '''const input=document.querySelector('input');
const area=document.querySelector('section');
let doneOnly=false;
function render(rows){
 area.innerHTML='';
 rows.forEach(function(row){
  if(doneOnly && row.values.done!=='yes')return;
  const el=document.createElement('article');
  el.textContent=row.values.text;
  const check=document.createElement('input');check.type='checkbox';check.checked=row.values.done==='yes';
  check.onchange=async function(){render(await draftline.update(row.id,row.version,{done:check.checked?'yes':'no'}))};
  const remove=document.createElement('button');remove.textContent='Delete';
  remove.onclick=async function(){render(await draftline.delete(row.id,row.version))};
  el.appendChild(check);el.appendChild(remove);
  // priority
  area.appendChild(el);
 });
}
async function save(e){e.preventDefault();const text=input.value.trim();if(!text)return;
 render(await draftline.create({text:text,done:'no'}));input.value='';}
document.querySelector('form').addEventListener('submit',save);
draftline.list().then(render);'''
PRIORITY = '''const select=document.createElement('select');select.innerHTML='<option>Normal</option><option>High</option>';
select.value=row.values.priority||'Normal';select.onchange=async function(){render(await draftline.update(row.id,row.version,{priority:select.value}))};el.appendChild(select);'''
FILTER = '''document.getElementById('filter').onclick=function(){doneOnly=!doneOnly;draftline.list().then(render)};'''


def bundle(body, js, title='Tasks'):
    return {'title':title,'files':{'index.html':HTML.format(body),'styles.css':'body{color:black}.cell{height:50px}.grid{display:grid;grid-template-columns:repeat(4,50px)}', 'app.js':js}}


class Fixture:
    counts = {}

    async def gentxt(self, req):
        ctx = json.loads(req.messages[1].content)
        text = ctx['request']
        if req.max_tokens == 900:
            data = dict(outcome='ready', overview='Build', interactions='Test', persistence='Keep rows')
        else:
            self.counts[text] = self.counts.get(text,0)+1
            old = ctx.get('current')
            if text == 'priority and filters':
                data = bundle(FORM+'<button id="filter">Completed</button>', TODO.replace('// priority',PRIORITY)+FILTER)
            elif text == 'explicit':
                data = bundle(FORM, TODO+'''document.querySelector('button').onclick=save;input.onkeydown=function(e){if(e.key==='Enter')save(e)};''')
            elif text == 'React 2048':
                data = bundle('<div id="root"></div>', Path('fixture_game.js').read_text(), 'Board')
            elif text == 'Keep board':
                assert ctx['framework']=='react'
                data = bundle('<div id="root"></div>',old['files']['app.js'].replace('Restart','Restart now'), 'Board')
            elif text == 'next edit':
                assert old['files']==bundle(FORM,TODO)['files']
                data = bundle(FORM+'<p>After restore</p>',TODO)
            elif text in ('unchanged','formatted'):
                data = dict(title='Tasks',files=old['files'].copy())
                if text=='formatted':
                    data['files']['app.js']='// formatting only\n'+data['files']['app.js'].replace('const ','const  ')
            elif text == 'startup failure':
                data = bundle(FORM,TODO+"throw Error('fixture');")
            else:
                if text.startswith('Fix'):
                    assert ctx['repair']['diagnostic']=='no-request' and ctx['recent']
                data = bundle(FORM,TODO)
        return SimpleNamespace(content=json.dumps(data))


async def run(folder):
    engine=create_async_engine(f'sqlite+aiosqlite:///{folder}/suite.db')
    async with engine.begin() as conn:
        for model in (b.Project,b.Record):
            await conn.run_sync(model.__table__.create)
    b.db_manager=SimpleNamespace(session=async_sessionmaker(engine,expire_on_commit=False))
    if not LIVE:
        builder_ai.AIHubService=Fixture
    app=FastAPI()
    def owner(request:Request):
        return SimpleNamespace(id='test-b' if request.headers.get('X-Fixture')=='second' else 'test-a')
    # Fixture-only legacy creation: the production create route now selects sandbox mode.
    @app.post('/api/v1/builder')
    async def legacy_create(body: b.Idea, request: Request):
        user = owner(request)
        from uuid import uuid4
        p = dict(id=str(uuid4()), title=body.text[:60], idea=body.text, messages=[], revision=0, versions=[])
        async with b.store(True) as db:
            db.add(b.Project(user_id=user.id, project_key=p['id'], title=p['title'], body=json.dumps(p)))
        return b.view(p)
    app.include_router(b.router)
    app.add_middleware(CORSMiddleware,allow_origins=['null'],allow_methods=['GET','POST'],allow_headers=['Content-Type'])
    app.dependency_overrides[b.get_current_user]=owner
    # Seed just the intentionally broken starting revision, never the repair candidate.
    broken=bundle(FORM,TODO.replace('if(!text)return;', 'if(text)return;'), 'Broken')
    async with b.store(True) as db:
        broken = dict(request='Build a task list with Add and Enter', state='saved', revision=1)
        for name in ('broken', 'clarify-ui', 'clarify-clear', 'clarify-edit'):
            db.add(b.Project(user_id='test-a', project_key=name, title=name, body=json.dumps(dict(
                id=name, idea='Persistent task list with Add and Enter', title=name, revision=1, versions=[bundle(FORM, TODO.replace('if(!text)return;', 'if(text)return;'), 'Broken')],
                messages=[broken]))))
        db.add(b.Record(user_id='test-a', project_key='broken', record_key='saved-row', body=json.dumps(dict(version=1, values=dict(text='Existing', done='yes')))))
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        server=uvicorn.Server(uvicorn.Config(app,log_level='error',lifespan='off'))
        task=asyncio.create_task(server.serve(sockets=[sock]))
        try:
            for _ in range(100):
                if server.started:break
                await asyncio.sleep(.02)
            assert server.started
            failures=[];v4_captured=[]
            if not LIVE:
                import builder_regressions as v3
                import builder_v4_regressions as v4
                captured=v3.setup(Fixture,bundle,FORM,TODO)
                v4_captured=v4.setup(Fixture,bundle,FORM,TODO)
                failures=await v3.checks(f'http://127.0.0.1:{sock.getsockname()[1]}',captured,bundle,FORM,TODO)
                failures+=await v4.checks(f'http://127.0.0.1:{sock.getsockname()[1]}',v4_captured,bundle,FORM,TODO)
                captured_len=len(captured)
            proc=await asyncio.create_subprocess_exec('node','scripts/workspace-http.mjs',str(sock.getsockname()[1]),folder,'live' if LIVE else 'fixture',cwd='../frontend')
            assert await proc.wait()==0 and not failures, failures
            if not LIVE:
                for name in ['unchanged','formatted','React invalid']:
                    assert Fixture.counts[name]==2,Fixture.counts
                after=v4.after_browser(v4_captured[captured_len:]) + v4.after_browser(captured[captured_len:])
                assert not after, after
                print('Bounded generation retry and V4 UI model-input checks passed')
        finally:
            server.should_exit=True
            await task
            await engine.dispose()


if __name__=='__main__':
    with TemporaryDirectory() as directory:
        asyncio.run(run(directory))
