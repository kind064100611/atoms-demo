import {build} from 'esbuild';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const [port,tmp]=process.argv.slice(2);
assert(/^\d+$/.test(port));
const base=`http://127.0.0.1:${port}`;
const stubs={
 '@/contexts/AuthContext':`export const useAuth=()=>({user:{id:'test-a'}})`,
 './BuilderHome':`export const Brand=()=>null`, './StarterFrame':'export default ()=>null',
 '@/lib/resume/api':'export const errorDetail=(e,msg)=>e.message||msg',
 '@/lib/api':`export const client={apiCall:{async invoke({url,method,data}){
 const r=await fetch('${base}'+url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const result=await r.json();if(!r.ok)throw Object.assign(Error(result.detail),{status:r.status,data:result});
 return {data:result};}}}`
};
await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`import {createRoot} from 'react-dom/client';import {MemoryRouter,Routes,Route} from 'react-router-dom';import Workspace from './src/pages/Workspace';createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={[location.hash.slice(1)]}><Routes><Route path="/projects/:projectId/edit" element={<Workspace/>}/><Route path="/projects" element={<Workspace/>}/></Routes></MemoryRouter>)`},jsx:'automatic',bundle:true,minify:true,outfile:tmp+'/editor.js',loader:{'.txt':'text','.css':'empty'},plugins:[{name:'fixture',setup(b){b.onResolve({filter:/.*/},args=>Object.hasOwn(stubs,args.path)?{path:args.path,namespace:'fixture'}:undefined);b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:stubs[a.path]}))}}]});
fs.writeFileSync(tmp+'/test.html','<style>[role=tabpanel][data-state=inactive]{display:none}iframe{width:950px;height:720px}</style><div id="root"></div><script src="editor.js"></script>');
const browser=await chromium.launch({executablePath:chromium.executablePath()});
let p,id,actions=[],recordPosts=0;
async function api(path='',data,status=200){
 const r=await fetch(base+'/api/v1/builder'+path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const result=await r.json();assert.equal(r.status,status,JSON.stringify(result.detail));return result;
}
const project=()=>api('/'+id);
const frame=()=>p.frameLocator('iframe');
async function wait(n){await p.locator(`iframe[data-ready][title*=" ${n} "]`).waitFor();assert.equal(await p.locator('iframe').getAttribute('sandbox'),'allow-scripts');assert((await p.locator('iframe').getAttribute('srcdoc')).includes("form-action 'none'"))}
try{
 p=await browser.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>console.error(e.message.slice(0,150)));p.on('dialog',d=>d.accept());
 p.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/actions'))actions.push(r.postDataJSON());if(r.method()==='POST'&&r.url().endsWith('/records'))recordPosts++});
 await p.goto(`file://${tmp}/test.html#/projects/new/edit`);
 const created=p.waitForResponse(r=>r.request().method()==='POST'&&/\/api\/v1\/builder$/.test(r.url()));
 await p.getByLabel('Agent request').fill('Persistent task list');
 await p.locator('form button').click();
 const first=await created;assert.equal(first.status(),200);
 const startup=p.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/startup'));
 const built=await (await startup).json();id=built.id;assert.equal(built.revision,1);assert.equal(built.execution,'app-sandbox');
 await wait(1);
 const add=p.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/actions'));
 await frame().locator('#task').fill('via preview');await frame().getByText('Add',{exact:true}).click();
 const added=await add;assert.equal(added.status(),200);const addBody=await added.json();assert.equal(addBody.status,201);
 await frame().locator('article').filter({hasText:'via preview'}).waitFor();
 const enter=p.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/actions'));
 await frame().locator('#task').fill('second');await frame().locator('#task').press('Enter');
 const entered=await enter;assert.equal((await entered.json()).status,201);
 await frame().locator('article').filter({hasText:'second'}).waitFor();
 const creates=actions.filter(a=>a.action==='create_task');
 assert.equal(creates.length,2);assert.deepEqual(creates.map(a=>a.input.title),['via preview','second']);assert.equal(recordPosts,0);
 assert.deepEqual((await project()).records,[]);
 const stored=await api('/'+id);
 assert.equal(stored.records.length,0);
 await p.goto(`file://${tmp}/test.html#/projects/${id}/edit`);
 await wait(1);
 await frame().locator('article').filter({hasText:'via preview'}).waitFor();
 await frame().locator('article').filter({hasText:'second'}).waitFor();
 await p.getByRole('tab',{name:'Code'}).click();
 await p.locator('button[title="server.js"]').click();
 assert.equal(await p.locator('pre code').textContent(),built.files['server.js']);
 await p.locator('button[title="manifest.json"]').click();
 assert.match(await p.locator('pre code').textContent(),/create_task/);
 console.log('V5 sandbox Preview: Add and Enter call backend actions, records survive refresh, Code shows active server.js');
}finally{await browser.close()}
