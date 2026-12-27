"""V3 fixtures: invoked by test_builder_http.py only with disposable storage."""
import json
from time import time
from uuid import uuid4
from types import SimpleNamespace
import httpx
from routers import builder as b
from services.builder_versions import validate_change

CONTROL = '''function App(){const [n,set]=React.useState(0);const [show,visible]=React.useState(false);
React.useEffect(function(){setTimeout(function(){visible(true)},180)},[]);
return show?React.createElement('button',{onClick:function(){set(n+1)}},'Count '+n):null}'''
BLANK = '''function unused(){return React.createElement('button',{onClick:function(){}},'unused')}
function App(){const [n,set]=React.useState(0);return null}'''
REPORT = dict(action='Add',expected='Saved task',actual='Missing request',diagnostic='no-request')


def setup(fixture, bundle, form, js):
    original = fixture.gentxt
    captured = []

    async def respond(self, req):
        ctx = json.loads(req.messages[1].content)
        text = ctx['request']
        planning = req.max_tokens == 900
        captured.append((planning,ctx))
        if planning and text == 'Fix Add':
            result = dict(outcome='clarification',question='Which entry method?')
        elif planning:
            return await original(self,req)
        elif text in ('Use React','Blank control','Change label'):
            source = BLANK if text=='Blank control' else CONTROL.replace('Count','Total' if text=='Change label' else 'Count')
            result = bundle('<div id="root"></div>',source)
        elif text in ('Broken HTML','Fix button','Switch to vanilla JS without React'):
            result = bundle(form.replace('<button>', '<button type="'+('button' if text=='Broken HTML' else 'submit')+'">'),js)
        elif text in ('Enter','Color only','feature A','feature B'):
            result = bundle(form+'<p>'+text+'</p>',js+'\nconst revisionLabel='+json.dumps(text)+';')
        else:
            return await original(self,req)
        return SimpleNamespace(content=json.dumps(result))
    fixture.gentxt = respond
    return captured


async def checks(url,captured,bundle,form,js):
    failures=[]
    def check(label,ok):
        print(label,'PASS' if ok else 'FAIL',flush=True)
        if not ok:failures.append(label)
    def changed(a,b,repair=False):
        try:
            validate_change({'files':a},b,'vanilla',repair)
            return True
        except ValueError as exc:
            if 'Source unchanged' not in str(exc):raise
            return False
    old=bundle('<p>Hello world</p>',js)['files']
    def html(s):return {**old,'index.html':old['index.html'].replace('<p>Hello world</p>',s)}
    def css(s):return {**old,'styles.css':s}
    check('01 text',changed(old,html('<p>Helloworld</p>')))
    check('01 css',changed(css('p{content:"a b"}'),css('p{content:"ab"}'),True) and changed(css('a b{color:red}'),css('ab{color:red}')) and changed(css('p{margin:1px 2px}'),css('p{margin:1px2px}')))
    check('01 formatting',not changed(old,html('<p   >Hello world</p>')) and not changed(css('p{color:red}'),css('p { color: red; }')))
    async with httpx.AsyncClient(base_url=url+'/api/v1/builder/') as client:
        async def post(route,**values):
            r=await client.post(route or url+'/api/v1/builder',json=values)
            r.raise_for_status()
            return r.json()
        async def seed(name, state=None, age=0, react=False):
            job=str(uuid4())
            versions=[bundle(form+'<p>'+s+'</p>',js) for s in ('A','B')]
            if react:versions[-1]=dict(bundle('<div id="root"></div>',CONTROL),framework='react')
            turns=[dict(state='saved',revision=i,request='feature '+s,events=[]) for i,s in enumerate('AB',1)]
            p=dict(id=name,title=name,idea='feature A',revision=2,versions=versions,messages=turns,requirements=[dict(request=t['request']) for t in turns])
            if state:
                turns.append(dict(state=state,job=job,request='pending',events=[],updated=time()-age))
                if state=='staged':p['staged']=versions[1]
            async with b.store(True) as db:
                db.add(b.Project(user_id='test-a',project_key=name,title=name,body=json.dumps(p)))
                db.add(b.Record(user_id='test-a',project_key=name,record_key='rec-'+name,body=json.dumps(dict(version=1,values={'text':'Keep'}))))
            return job,(await client.get(name)).json()
        for i,(text,react,expected) in enumerate([('Make the button react to clicks',False,'vanilla'),('用原生 JavaScript，不要 React',False,'vanilla'),('使用 React',False,'react'),('Change label',True,'react'),('Switch to vanilla JS without React',True,'vanilla'),('不要 React',True,'vanilla'),('React or vanilla JS?',False,'question'),('Switch to React',False,'react')]):
            name='intent'+str(i);await seed(name,react=react)
            turn=await post(name+'/plan',text=text,revision=2)
            check('02 '+text,(turn['state']=='question' if expected=='question' else turn['framework']==expected))
        for state in ('planned','staged'):
            for age in (0,86400):
                name=state+str(age);job,before=await seed(name,state,age)
                r=await client.post(name+'/restore',json=dict(revision=2,key=before['history'][0]['key']))
                ok=r.status_code==(200 if age else 409)
                if age and ok:
                    after=r.json();late=await client.post(name+'/startup',json=dict(revision=2,job=job,started=True))
                    async with b.store() as db:_,stored=await b.load(db,'test-a',name)
                    ok=(late.status_code==409 and 'staged' not in stored and stored['revision']==3 and after['records']==before['records'] and after['messages'][-2]['state']=='failed' and len(after['history'])==3)
                check(f'03 {name}',ok)
        for i,override in enumerate(({},dict(repair=None),dict(repair={**REPORT,'action':'Other'}))):
            name='clarify'+str(i);await seed(name)
            await post(name+'/plan',revision=2,text='Fix Add',repair=REPORT)
            t=await post(name+'/plan',revision=2,text='Enter',**override)
            await post(name+'/generate',revision=2,job=t['job'])
            check('05 repair '+str(i),all(c['repair']==override.get('repair',REPORT) and c['clarification']['original']=='Fix Add' and c['clarification']['answer']=='Enter' for _,c in captured[-2:]))
        for legacy in (False,True):
            name='lineage'+str(legacy)
            if legacy:_,before=await seed(name)
            else:
                before=await post('',text='feature A');name=before['id']
                for rev,text in enumerate(['feature A','feature B']):
                    t=await post(name+'/plan',revision=rev,text=text)
                    await post(name+'/generate',revision=rev,job=t['job'])
                    before=await post(name+'/startup',revision=rev,job=t['job'],started=True)
            current=await post(name+'/restore',revision=2,key=before['history'][0]['key'])
            t=await post(name+'/plan',revision=3,text='Color only')
            await post(name+'/generate',revision=3,job=t['job'])
            after=await post(name+'/startup',revision=3,job=t['job'],started=True)
            check('06 legacy='+str(legacy),[k for k,_ in captured[-2:]]==[True,False] and all(c['current']['files']==current['files'] and 'feature A' in str(c['requirements']) and 'feature B' not in str(c) for _,c in captured[-2:]) and after['revision']==4 and after['records']==before['records'] and after['messages'][1]['request']=='feature B' and 'feature A' in str(after['requirements']))
    return failures
