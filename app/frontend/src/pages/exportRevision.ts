import { strToU8, zipSync } from 'fflate';
import { frameSource } from './OfflineFrame';
import { api } from './builderApi';

// This fixed launcher treats the artifact as data. No model-supplied HTML or JS in the parent.
function launcher(){
  const frame=document.createElement('iframe');frame.sandbox.add('allow-scripts');frame.referrerPolicy='no-referrer';
  const {port1,port2}=new MessageChannel();
  const payload=JSON.parse(document.getElementById('payload')!.textContent!);
  const rows:{id:string;version:number;values:Record<string,string>}[]=[];
  port1.onmessage=({data})=>{
    if(data.type==='error')document.title='Startup failed';
    if(data.type!=='data')return;
    const op=data.operation;
    if(op.op==='create')rows.unshift({id:crypto.randomUUID(),version:1,values:op.values});
    else{
      const i=rows.findIndex(row=>row.id===op.id&&row.version===op.version);
      if(i<0)return port1.postMessage({error:'Record changed.'});
      if(op.op==='delete')rows.splice(i,1);
      else {Object.assign(rows[i].values,op.values);rows[i].version++}
    }
    port1.postMessage({rows});
  };
  frame.onload=()=>frame.contentWindow!.postMessage({files:payload.files,records:[]},'*',[port2]);
  frame.srcdoc=payload.doc;document.body.append(frame);
}
export async function download(id:string,key:string,revision:number){
  const {files,artifact}=await api<{files:Record<string,string>;artifact:Record<string,unknown>}>(`/${id}/export`,{key});
  if(typeof files['server.js']==='string'){
    const entries:Record<string,Uint8Array>={};
    for(const [name,source] of Object.entries(files))entries[name]=strToU8(source);
    entries['manifest.json']=strToU8(String(artifact['manifest.json']??files['manifest.json']));
    const lock={interpreter:artifact.interpreter,policy:artifact.policy,sha256:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(files['server.js']))),b=>b.toString(16).padStart(2,'0')).join('')};
    entries['runtime.lock.json']=strToU8(JSON.stringify(lock,null,2));
    entries['README.md']=strToU8(`# Revision ${revision}\nThis sandbox-mode snapshot contains index.html, styles.css, app.js, server.js and manifest.json.\n\nserver.js is backend source for the trusted Draftline Runner. It runs only inside the pinned QuickJS-to-Wasm interpreter on the server and is never executed by the browser, Node or Python. The browser UI calls named actions through appApi.call('action_name', input) and receives {status, body} from the authenticated POST /api/v1/builder/<project>/actions endpoint. There is no offline backend launcher in this export; app.js is presentation code and server.js is data for the Runner. manifest.json lists the allowed actions and runtime.lock.json records the pinned interpreter and policy.\n`);
    const link=document.createElement('a');link.download=`project-r${revision}.zip`;
    link.href=URL.createObjectURL(new Blob([new Uint8Array(zipSync(entries))],{type:'application/zip'}));link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    return;
  }
  const payload=JSON.stringify({files:artifact,doc:frameSource()}).replace(/</g,'\\u003c');
  const html=`<!doctype html><meta charset=utf-8><title>Revision ${revision}</title><style>iframe{position:fixed;inset:0;width:100%;height:100%;border:none}</style><body><script type="application/json" id="payload">${payload}</script><script>(${launcher.toString()})()</script>`;
  const versions={react:'18.3.1','react-reconciler':'0.29.2','quickjs-emscripten-core':'0.32.0','@jitl/quickjs-singlefile-browser-release-sync':'0.32.0',parse5:'7.3.0',esbuild:'0.25.12'};
  const manifest={framework:artifact.framework,revision,entry:'run.html',bundled:versions};
  const entries:Record<string,Uint8Array>={};
  for(const [name,source] of Object.entries({...files,'run.html':html,'manifest.json':JSON.stringify(manifest,null,2),
    'runtime.lock.json':JSON.stringify({...versions,sha256:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(html))),b=>b.toString(16).padStart(2,'0')).join('')},null,2),
    'README.md':`# Revision ${revision}\nOpen run.html in Chromium (Linux: chromium run.html). No install or build needed. This self-contained snapshot includes the pinned VM and renderer. The three authoring files are exact source, not the entry point. React snapshots append mount(React.createElement(App)) to app.js in the VM.\n\nThe launcher supplies empty in-memory records, lost on reload. For persistence replace its MessagePort adapter with an authenticated, project-scoped service. list reads the supplied snapshot. create(values), update(id,version,values) and delete(id,version) must return refreshed {rows:[{id,version,values}]} or {error:string}; values are flat strings. Assign IDs server-side, check owner and version, increment on update. Do not embed credentials.`}))entries[name]=strToU8(source);
  const link=document.createElement('a');link.download=`project-r${revision}.zip`;
  link.href=URL.createObjectURL(new Blob([new Uint8Array(zipSync(entries))],{type:'application/zip'}));link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
