import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {build} from 'esbuild';
import {parseHTML} from 'linkedom';
import {createRequire} from 'node:module';
const {window,document}=parseHTML('<html><body><main></main></body></html>');
Object.assign(globalThis,{window,document,HTMLElement:window.HTMLElement,Node:window.Node,CustomEvent:window.CustomEvent,requestAnimationFrame:f=>setTimeout(f,1),cancelAnimationFrame:clearTimeout,getComputedStyle:()=>({animationName:'none',display:'block'})});
const require=createRequire(import.meta.url);
const React=require('react');
const {createRoot}=require('react-dom/client');
const result=await build({entryPoints:['src/pages/ToolFrame.tsx'],write:false,bundle:true,platform:'node',packages:'external',format:'cjs',jsx:'automatic',plugins:[{name:'no-runtime',setup(ctx){
  ctx.onResolve({filter:/^\.\/(OfflineFrame|StarterFrame)$/},args=>({path:args.path,namespace:'fixture'}));
  ctx.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export default function Frame(){return null}'}));
}}]});
const mod={exports:{}};
Function('require','module',result.outputFiles[0].text)(require,mod);
const root=createRoot(document.querySelector('main'));
let project={id:'nested',revision:1,execution:'pinned',files:{'z.js':'end','src/ui/icons/a.svg':'<svg/>','src/ui/b.ts':'const value = 42;\n','src/a.ts':'a','assets/z.png':'binary','index.html':'<main></main>'}};
const render=async(mode='Code')=>{
  root.render(React.createElement(mod.exports.default,{project,mode,status:'Saved',empty:'No files',switchMode:()=>{},onReady:()=>{}}));
  await new Promise(r=>setTimeout(r,35));
};
const row=path=>document.querySelector(`button[title="${path}"]`);
const click=async path=>{assert(row(path),path);row(path).click();await new Promise(r=>setTimeout(r,10))};
const verify=path=>{assert.equal(document.querySelector('h3').textContent,path);assert.equal(document.querySelector('code').textContent,project.files[path])};
await render();verify('index.html');
assert.deepEqual([...document.querySelectorAll('nav button')].map(b=>b.title),['assets','assets/z.png','src','src/ui','src/ui/icons','src/ui/icons/a.svg','src/ui/b.ts','src/a.ts','index.html','z.js']);
await click('src/ui/b.ts');verify('src/ui/b.ts');
await click('src/ui/icons');await click('src');assert(!row('src/ui'));await click('src');assert(!row('src/ui/icons/a.svg'));
await render('Preview');await render();verify('src/ui/b.ts');assert.equal(row('src/ui/icons').getAttribute('aria-expanded'),'false');
await click('src/ui/icons');assert(row('src/ui/icons/a.svg'));
await click('assets/z.png');assert(!document.querySelector('code'));assert(document.body.textContent.includes('Binary file'));
project={...project,revision:2,files:{'new/lib/util.ts':'next','index.html':'new entry'}};await render();verify('index.html');assert(row('new/lib/util.ts'));
project={...project,files:null};await render();assert(document.body.textContent.includes('No files'));
console.log('Nested folders, order, collapse memory, selection, tabs, binary, revision fallback, empty state passed');
for(const id of ['calculator','snake','draftline-resume']){
 const archive=`../backend/services/starters/${id}.zip`;
 const files=JSON.parse(execFileSync('python',['-c','import json,sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); print(json.dumps({n:z.read(n).decode() for n in z.namelist()}))',archive],{encoding:'utf8',maxBuffer:5000000}));
 project={id,files,execution:'pinned',revision:1};await render();verify('index.html');
 const source=id==='draftline-resume'?'ResumeStudio.tsx':'Demo.tsx';await click(source);verify(source);await render('Preview');await render();verify(source);
 console.log(id, Object.keys(files).length,'actual files, exact selected source retained');
}
root.unmount();
