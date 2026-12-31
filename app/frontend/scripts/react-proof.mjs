import {chromium} from 'playwright';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const src=fs.readFileSync('src/pages/OfflineFrame.tsx','utf8');
const runtime=fs.readFileSync('src/pages/runtime.txt','utf8');
const start=src.indexOf('function frameSource');
const doc=Function('runtime','crypto',src.slice(start,src.indexOf('\n}\n',start)+3)+';return frameSource()')(runtime,crypto);
assert(doc.includes("form-action 'none'"));
const browser=await chromium.launch({executablePath:chromium.executablePath()});
try{
 const p=await browser.newPage();
 await p.evaluate(doc=>{
   window.events=[];
   const f=document.createElement('iframe');f.sandbox='allow-scripts';
   f.onload=()=>{const c=new MessageChannel();c.port1.onmessage=e=>events.push(e.data);
   f.contentWindow.postMessage({files:{framework:'react','index.html':'<body><div id="root"></div></body>','styles.css':'','app.js':`function App(){const [n,set]=React.useState(0);return React.createElement('button',{onClick:()=>set(n+1)},String(n))} mount(React.createElement(App))`},records:[]},'*',[c.port2])};
   f.srcdoc=doc;document.body.append(f);
 },doc);
 await p.waitForFunction(()=>events.length);
 assert.deepEqual(await p.evaluate(()=>events),[{type:'ready',mounted:true}]);
 const btn=p.frameLocator('iframe').locator('button');assert.equal(await btn.textContent(),'0');await btn.click();assert.equal(await btn.textContent(),'1');console.log(browser.version(),'QuickJS React state 0 → 1');
}finally{await browser.close()}
