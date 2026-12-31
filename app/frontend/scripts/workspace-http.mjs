import {build} from 'esbuild';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {unzipSync,strFromU8} from 'fflate';
const [port,tmp,kind]=process.argv.slice(2),live=kind==='live';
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
let p,id,logs=[],requests=[];
async function api(path='',data,status=200,second=false){
 const r=await fetch(base+'/api/v1/builder'+path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json','X-Fixture':second?'second':'first'},body:JSON.stringify(data)});
 const result=await r.json();assert.equal(r.status,status,JSON.stringify(result.detail));return result;
}
const project=()=>api('/'+id);
const frame=()=>p.frameLocator('iframe');
const wait=async n=>{await p.locator(`iframe[data-ready][title*=" ${n} "]`).waitFor();assert.equal(await p.locator('iframe').getAttribute('sandbox'),'allow-scripts');assert((await p.locator('iframe').getAttribute('srcdoc')).includes("form-action 'none'"))};
async function open(route){
 await p?.close();p=await browser.newPage();p.setDefaultTimeout(6500);p.on('pageerror',e=>console.error(e.message.slice(0,150)));p.on('dialog',d=>d.accept());
 p.on('response',async r=>{if(r.request().method()==='POST'&&r.url().endsWith('/records'))logs.push([r.status(),r.request().postDataJSON().op,await r.json()])});
 requests=[];p.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/plan'))requests.push(r.postDataJSON())});
 await p.goto(`file://${tmp}/test.html#${route}`);
}
async function send(text,n){
 const creating=n===1;
 if(creating)await open('/projects/new/edit');
 const receive=p.waitForResponse(r=>r.request().method()==='POST'&&(/\/(startup|generate|plan)$/.test(r.url()))&&(r.url().endsWith('/startup')||!r.ok()),{timeout:live?240000:10000});
 await p.getByLabel('Agent request').fill(text);await p.locator('form button').click();
 const r=await receive,body=await r.json();assert.equal(r.status(),200,body.detail);id=body.id;
 assert.equal(body.revision,n,body.messages.at(-1).error);await wait(n);console.log(kind,text.slice(0,26),n,body.artifact.framework);
 return body;
}
async function code(files){
 await p.getByRole('tab',{name:'Code'}).click();
 for(const [name,value] of Object.entries(files)){await p.locator(`button[title="${name}"]`).click();assert.equal(await p.locator('pre code').textContent(),value)}
 await p.getByRole('tab',{name:'Preview'}).click();
}
async function write(op,action){
 const before=logs.length;const response=p.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/records'));
 await action();const r=await response;assert.equal(r.status(),200);const rows=await r.json();await p.waitForTimeout(130);
 assert.equal(logs.length,before+1);assert.equal(logs.at(-1)[1],op);assert.deepEqual((await project()).records,rows);return rows;
}
async function add(text,enter=false){const f=frame(),input=f.locator('#task');await input.fill(text);return write('create',()=>enter?input.press('Enter'):f.getByText('Add',{exact:true}).click())}
const row=text=>frame().locator('article').filter({hasText:text});
const toggle=text=>write('update',()=>row(text).locator('input').click());
const remove=text=>write('delete',()=>row(text).getByText('Delete').click());
async function reopen(before){
 await open(`/projects/${id}/edit`);await wait(before.revision);await p.reload();await wait(before.revision);
 await open('/projects');await p.locator(`[href="/projects/${id}/edit"]`).click();await wait(before.revision);await code(before.files);
 const after=await project();assert.deepEqual(after.records,before.records);assert.deepEqual(after.messages.map(t=>t.request),before.messages.map(t=>t.request));
 assert((await p.locator('.chat').textContent()).includes(before.messages[0].request));
}
async function todo(){
 const original=await send(live?'Build an English persistent TODO app. Use a submit-only form with #task input and Add button. Ignore whitespace-only tasks. Each article shows task text, checkbox to toggle and Delete button. Store text and done (yes/no) strings.':'tasks',1);
 const count=logs.length;await frame().locator('#task').fill('   ');await frame().getByText('Add',{exact:true}).click();await p.waitForTimeout(180);assert.equal(logs.length,count);
 const [first]=await add('private-marker');assert.equal(first.version,1);assert.equal((await add('two',true)).length,2);
 const done=(await toggle('private-marker')).find(r=>r.id===first.id);assert.equal(done.version,2);assert.equal(done.values.done,'yes');assert.deepEqual(await remove('two'),[done]);
 await reopen(await project());assert(await row('private-marker').locator('input').isChecked());assert.equal(await row('two').count(),0);
 await api(`/${id}/records`,{op:'create',revision:1,values:{done:true}},422);
 await api(`/${id}/records`,{op:'update',revision:1,id:first.id,version:1,values:{text:'stale'}},409);
 assert.deepEqual((await project()).records,[done]);
 console.log('HTTP create create update delete, refresh and reopen passed');
 const edit=await send(live?'Add priority and filters. In each article add select with option values Normal and High. Default old tasks to Normal on read. Add a button #filter that toggles between completed only and all. Keep #task, Add, Delete and checkbox unchanged.':'priority and filters',2);
 await api(`/${id}/records`,{op:'create',revision:1,values:{text:'stale'}},409);
 assert.deepEqual(edit.records,[done]);assert.equal(await row('private-marker').locator('select').inputValue(),'Normal');
 await write('update',()=>row('private-marker').locator('select').selectOption('High'));await add('three');await add('four',true);
 await frame().locator('#filter').click();assert.equal(await frame().locator('article').count(),1);assert.equal(await row('private-marker').count(),1);await frame().locator('#filter').click();assert.equal(await frame().locator('article').count(),3);
 await toggle('three');await remove('four');await reopen(await project());assert.equal(await row('private-marker').locator('select').inputValue(),'High');assert(await row('three').locator('input').isChecked());console.log('priority, filters, CRUD after edit passed');
 if(live)return;
 const key=edit.history[0].key;
 await p.getByText('Version history').click();const download=p.waitForEvent('download');await p.getByText('Export project').last().click();
 const files=unzipSync(fs.readFileSync(await (await download).path()));
 assert.deepEqual(Object.keys(files).sort(),['README.md','app.js','index.html','manifest.json','run.html','runtime.lock.json','styles.css']);
 for(const [name,source] of Object.entries(original.files))assert.equal(strFromU8(files[name]),source);
 for(const bytes of Object.values(files))assert(!/private-marker|test-a-secret|access_token/.test(strFromU8(bytes)));
 fs.writeFileSync(tmp+'/run.html',files['run.html']);const exported=await browser.newPage();await exported.goto('file://'+tmp+'/run.html');const f=exported.frameLocator('iframe');await f.locator('#task').fill('offline',{timeout:5000});await f.getByText('Add').click();await f.getByText('offline',{exact:false}).first().waitFor({timeout:4000});await exported.close();
 const prior=await project();await p.getByText('Restore',{exact:true}).click();await wait(3);await code(original.files);assert.equal(await frame().locator('#filter').count(),0);
 const restored=await project();assert.deepEqual(restored.records,prior.records);assert.equal(restored.history.length,3);assert.deepEqual(restored.messages.slice(0,2),prior.messages);
 await api(`/${id}/restore`,{key,revision:2},409);await api(`/${id}/export`,{key},404,true);await api(`/${id}/restore`,{key,revision:3},404,true);
 const other=id;const otherKey=key;await send('explicit',1);assert.deepEqual((await project()).records,[]);
 await api(`/${id}/restore`,{key:otherKey,revision:1},404);await api(`/${id}/records`,{op:'delete',revision:1,id:first.id,version:3},404);
 assert.deepEqual((await api('/'+other)).records,prior.records);assert.equal((await project()).revision,1);
 for(const text of ['a','b','c','d'])await add(text,text==='b');assert.equal((await project()).records.length,4);
 id=other;await open(`/projects/${id}/edit`);await wait(3);await send('next edit',4);await frame().getByText('After restore').waitFor();console.log('older ZIP startup, restore, scope, explicit handlers passed');
 const startup=p.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/startup'));
 await p.getByLabel('Agent request').fill('startup failure');await p.locator('form button').click();
 const failed=await startup;assert.equal(failed.request().postDataJSON().started,false);assert.equal((await failed.json()).revision,4);await frame().getByText('After restore').waitFor();
 for(const text of ['unchanged','formatted','React invalid']){
  const t=await api(`/${id}/plan`,{text,revision:4});const job={job:t.job,revision:4};
  const result=await api(`/${id}/generate`,job,422);if(text!=='React invalid')assert.match(result.detail,/Source unchanged/);
  assert.equal((await project()).revision,4);
 }
}
async function repair(){
 id='broken';await open('/projects/broken/edit');await wait(1);const old=await project(),before=logs.length;
 await frame().locator('#task').fill('repair-item');await frame().getByText('Add',{exact:true}).click();await p.waitForTimeout(200);assert.equal(logs.length,before);
 await p.getByText('Report a failed action').click();await p.getByPlaceholder('Expected result').fill('One new saved article');await p.getByPlaceholder('Actual result').fill('No request or item');
 const updated=await send('Fix Add and Enter so nonempty #task creates one article. Keep the same controls and all records.',2);
 assert.notDeepEqual(updated.files,old.files);assert.deepEqual(updated.records,old.records);assert.equal(updated.messages.at(-1).repair.diagnostic,'no-request');
 assert.equal((await add('repair-item')).length,2);await row('repair-item').waitFor();assert.equal((await add('second',true)).length,3);console.log('repair: 0 before, one per action after');
}
async function game(){
 const result=await send(live?'Build React 2048 with real state and window arrow keys. Render 16 .cell divs in a 4-column CSS grid, numeric text or empty, numeric-only #score, and Restart button. Start and restart with two 2s at indices 0 and 1 only, score 0. Merge once per tile, add merged values to score. Spawn one random 2 or 4 only after valid moves.':'React 2048',1);
 assert.equal(result.artifact.framework,'react');assert(result.artifact['app.js'].startsWith(result.files['app.js']));await code(result.files);
 const f=frame(),cells=f.locator('.cell');await cells.first().waitFor();const coords=await cells.evaluateAll(ns=>ns.map(n=>[n.offsetLeft,n.offsetTop]));assert.equal(coords.length,16);for(const i of [0,1])assert.equal(new Set(coords.map(x=>x[i])).size,4);
 const read=async()=>({board:(await cells.allTextContents()).map(Number),score:Number(await f.locator('#score').textContent())});
 const start={board:[2,2,...Array(14).fill(0)],score:0};assert.deepEqual(await read(),start);
 for(const [key,index] of [['Up',0],['Left',0],['Right',3],['Down',12]]){
  await cells.first().click();await p.keyboard.press('Arrow'+key);await p.waitForTimeout(160);
  const state=await read();if(key==='Up')assert.deepEqual(state,start);
  else{const down=key==='Down';assert.equal(state.score,down?0:4);assert.equal(state.board[index],down?2:4);if(down)assert.equal(state.board[13],2);assert.equal(state.board.filter(Boolean).length,down?3:2)}
  await f.getByText('Restart',{exact:true}).click();assert.deepEqual(await read(),start);
 }
 if(!live)await send('Keep board',2);console.log('React 16 cells, no-op, merge, spawn, movement, restart passed');
}
async function v4Inline(){
 const first=await send('Separator old',1);
 assert.equal((await frame().locator('#label').innerText()).trim(),'A B');
 const second=await send('Separator new',2);
 assert.equal(second.files['app.js'],first.files['app.js']);
 assert.equal((await frame().locator('#label').innerText()).trim(),'AB');
 const turn=await api(`/${id}/plan`,{text:'Separator indent',revision:2});
 const rejected=await api(`/${id}/generate`,{job:turn.job,revision:2},422);
 assert.match(rejected.detail,/Source unchanged/);
 assert.equal((await project()).revision,2);
 console.log('V4-01 Chromium innerText A B → AB; indentation-only still rejected');
}
async function v4Render(){
 const good=await send('Use React',1);
 await frame().getByText('Count 0').click();await frame().getByText('Count 1').waitFor();
 const hidden=p.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/startup'));
 await p.getByLabel('Agent request').fill('Hidden control');await p.locator('form button').click();
 const hr=await hidden,hb=await hr.json();
 assert.equal(hr.request().postDataJSON().started,false);assert.equal(hb.revision,1);assert.deepEqual(hb.files,good.files);assert.match(hb.messages.at(-1).error,/React/);
 await frame().getByText('Count 1').click();await frame().getByText('Count 2').waitFor();
 const tile=await send('Painted tile',2);assert.equal(tile.artifact.framework,'react');
 const el=frame().locator('.tile');await el.waitFor();const box=await el.boundingBox();
 assert.equal(Math.round(box.width),50);assert.equal(Math.round(box.height),50);
 const bg=()=>el.evaluate(n=>getComputedStyle(n).backgroundColor);
 assert.equal(await bg(),'rgb(225, 29, 72)');await el.click();assert.equal(await bg(),'rgb(22, 163, 74)');
 assert.equal(await p.locator('iframe').getAttribute('sandbox'),'allow-scripts');
 assert((await p.locator('iframe').getAttribute('srcdoc')).includes("form-action 'none'"));
 await open(`/projects/${id}/edit`);await wait(2);
 const again=frame().locator('.tile');await again.waitFor();
 assert.equal(await again.evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(225, 29, 72)');
 await again.click();assert.equal(await again.evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(22, 163, 74)');
 console.log('V4-03 hidden rejected; painted tile clickable before and after reopen');
}
async function v4Intent(){
 await open('/projects/new/edit');
 const plan=p.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/plan'));
 await p.getByLabel('Agent request').fill('React or vanilla JS?');await p.locator('form button').click();
 const pr=await plan,pb=await pr.json();id=pr.url().split('/api/v1/builder/')[1].split('/')[0];
 assert.equal(pb.state,'question');assert.match(pb.plan.question,/React.*vanilla/i);await p.locator('.chat').getByText(pb.plan.question).waitFor();
 const answerPlan=p.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/plan'));
 const startup=p.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/startup'));
 await p.getByLabel('Agent request').fill('React');await p.locator('form button').click();
 const ab=await (await answerPlan).json();assert.equal(ab.state,'planned');assert.equal(ab.framework,'react');
 const solved=await (await startup).json();assert.equal(solved.revision,1);assert.equal(solved.artifact.framework,'react');await wait(1);
 await frame().getByText('Count 0').click();await frame().getByText('Count 1').waitFor();
 const dessert=await send('Add vanilla ice cream to the dessert menu',2);
 assert.equal(dessert.artifact.framework,'react');await frame().getByText('Scoop 0').click();await frame().getByText('Scoop 1').waitFor();
 const validation=await send('Make this form react to validation errors',1);
 assert.equal(validation.artifact.framework,'vanilla');assert.equal((await add('validation-task')).length,1);
 const plain=await send('Use plain JavaScript without using React',1);assert.equal(plain.artifact.framework,'vanilla');
 const zh=await send('使用 React',2);assert.equal(zh.artifact.framework,'react');await frame().getByText('Count 0').waitFor();
 const back=await send('用原生 JavaScript，不要 React',3);assert.equal(back.artifact.framework,'vanilla');assert.equal((await add('zh')).length,1);
 console.log('V4-02 ambiguity answered, ordinary edits keep framework, switches persisted');
}
async function v4Clarify(){
 async function scenario(projectId,mode){
  await open(`/projects/${projectId}/edit`);await wait(1);
  await p.getByText('Report a failed action').click();let i=requests.length;
  await p.getByLabel('Agent request').fill('Fix Add');await p.locator('form button').click();
  await p.getByText('Which entry method?').waitFor();const first=requests[i];
  assert.equal(first.repair.expected,'Fix Add');
  if(mode==='edit')await p.getByPlaceholder('Expected result').fill('A saved task');
  if(mode==='clear')await p.getByText('Clear report',{exact:true}).click();
  i=requests.length;const startup=p.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/startup'));
  await p.getByLabel('Agent request').fill('Enter');await p.locator('form button').click();
  const res=await startup;assert.equal(res.status(),200);await wait(2);const second=requests[i];
  if(mode==='none')assert(!Object.prototype.hasOwnProperty.call(second,'repair'));
  if(mode==='edit'){assert.equal(second.repair.expected,'A saved task');assert.equal(second.repair.action,'See request');}
  if(mode==='clear'){assert(Object.prototype.hasOwnProperty.call(second,'repair')&&second.repair===null);}
 }
 await scenario('clarify-ui','none');await scenario('clarify-edit','edit');await scenario('clarify-clear','clear');
 console.log('V4-04 repair report kept through clarification, deliberate edit and clear sent');
}
async function htmlRepair(){
 const broken=await send('Broken HTML',1),n=logs.length;
 await frame().locator('#task').fill('only-html');await frame().getByText('Add').click();await p.waitForTimeout(200);assert.equal(logs.length,n);
 const fixed=await send('Fix button',2);assert.equal(fixed.files['app.js'],broken.files['app.js']);assert.equal(fixed.files['index.html'],broken.files['index.html'].replace('type="button"','type="submit"'));
 assert.equal((await add('only-html')).length,1);console.log('01 HTML only: zero → one write');
}
async function mountCheck(){
 const good=await send('Use React',1);await frame().getByText('Count 0').click();await frame().getByText('Count 1').waitFor();
 const response=p.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/startup'));
 await p.getByLabel('Agent request').fill('Blank control');await p.locator('form button').click();
 const result=await response,body=await result.json();console.log('04 blank started:',result.request().postDataJSON().started,'revision',body.revision);
 assert.equal(result.request().postDataJSON().started,false);assert.equal(body.revision,1);assert.deepEqual(body.files,good.files);assert.match(body.messages.at(-1).error,/React/);await frame().getByText('Count 1').waitFor();
 const second=await send('Change label',2);assert.equal(second.artifact.framework,'react');await frame().getByText('Total 0').waitFor();
 const plain=await send('Switch to vanilla JS without React',3);assert.equal(plain.artifact.framework,'vanilla');await code(plain.files);assert.equal((await add('plain')).length,1);
}
try{
 console.log(browser.version(),kind);let errors=0;
 for(const test of [todo,repair,game,...(live?[]:[htmlRepair,mountCheck,v4Inline,v4Render,v4Intent,v4Clarify])])try{await test()}catch(e){errors++;console.error(test.name,String(e.stack).slice(0,680),(await p?.locator('.issue').allTextContents())?.join().slice(0,160))}
 assert.equal(errors,0);
}finally{await browser.close()}
