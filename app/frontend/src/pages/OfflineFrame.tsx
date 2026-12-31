import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { api, callAction, type Project } from './builderApi';
import runtime from './runtime.txt?raw';

const operation = z.object({
  op: z.enum(['create','update','delete']),
  id: z.string().max(36), version: z.number().int().nonnegative(),
  values: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/),z.string().max(2000))
    .refine(fields => Object.keys(fields).length<=32),
}).strict();

function frameSource() {
  const nonce = crypto.randomUUID().replace(/-/g,'');
  const policy = `default-src 'none'; script-src 'nonce-${nonce}' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="referrer" content="no-referrer"><meta http-equiv="x-dns-prefetch-control" content="off"></head><body><script nonce="${nonce}">${runtime}</script></body></html>`;
}

export function previewFiles(files:Record<string,string>|undefined){
  if(!files)return files;
  return Object.fromEntries(Object.entries(files).filter(([name])=>name!=='server.js'&&name!=='manifest.json'));
}

// Run only in the same opaque, CSP-constrained VM as Preview. A candidate has no write bridge.
export function checkStartup(candidate:Pick<Project,'files'|'records'|'artifact'>):Promise<boolean>{
  const sandbox=!!candidate.files?.['server.js'];
  return new Promise(resolve=>{
    const frame=document.createElement('iframe');
    if(!('sandbox' in frame)||!window.WebAssembly||!window.MessageChannel||!candidate.files){resolve(false);return}
    const {port1,port2}=new MessageChannel();
    const timer=window.setTimeout(()=>finish(false),15000);
    function finish(ok:boolean){
      clearTimeout(timer);port1.close();port2.close();frame.remove();resolve(ok);
    }
    // Offscreen and non-interactive, but sized so the guest gets a real layout viewport for mount checks.
    frame.tabIndex=-1;
    frame.setAttribute('aria-hidden','true');
    frame.style.cssText='position:fixed;left:-10000px;top:0;width:1024px;height:768px;border:0;opacity:0;pointer-events:none;';
    frame.sandbox.add('allow-scripts');
    frame.referrerPolicy='no-referrer';
    frame.allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'";
    frame.onload=()=>{
      try{frame.contentWindow!.postMessage({files:previewFiles(candidate.artifact??candidate.files),records:sandbox?[]:candidate.records,sandbox},'*',[port2])}
      catch{finish(false)}
    };
    port1.onmessage=({data})=>{
      if(data?.type==='call'){port1.postMessage({error:'The candidate preview cannot run backend actions.'});return}
      if(data?.type==='ready'){finish(candidate.artifact?.framework!=='react'||data.mounted===true);return}
      if(data?.type==='error')finish(false);
    };
    frame.onerror=()=>finish(false);
    frame.srcdoc=frameSource();
    document.body.appendChild(frame);
  });
}

export {frameSource};
export const reactErrors:Record<string,string>={
  'react-empty':'React rendered no visible content in #root. Check that App returns visible elements.',
  'react-hidden':'React mounted content is hidden or has no visible size. Check #root and its ancestors.'
};
export const diagnostics:Record<string,string>={
  'no-request':'No record request observed.',validation:'Invalid record. Use flat string values.',
  revision:'Project changed. Reload before saving.',version:'Record changed or removed. Reload before editing.',
  saved:'Saved. Check the result in Preview.', 'saved-no-render':'Saved, but no immediate view update detected. Reopen to check.',
  runtime:'Preview stopped. Report the last action to repair it.',unavailable:'Could not confirm the save. Reload before retrying.',cancelled:'Deletion cancelled.'
};
export type Trace={action:string;diagnostic:string};
export default function OfflineFrame({project,onReady,onTrace,lease}:{project:Project;onReady:()=>void;onTrace?:(trace:Trace)=>void;lease?:number}) {
  const sandbox=project.execution==='app-sandbox'||!!project.files?.['server.js'];
  const [source]=useState(frameSource);
  const [error,setError]=useState('');
  const [ready,setReady]=useState(false);
  const port=useRef<MessagePort>();
  const frame=useRef<HTMLIFrameElement>(null);
  // The message handler is created once when the frame loads; always read the current lease.
  const leaseRef=useRef(lease);
  leaseRef.current=lease;
  useEffect(()=>{
    const timer=window.setTimeout(()=>{if(!frame.current?.dataset.ready)setError('浏览器未能启动隔离运行器，已停止预览。')},15000);
    return ()=>{window.clearTimeout(timer);port.current?.close()};
  },[]);
  function start(target:Window){
    if(port.current){setError('预览已停止，请重新打开项目。');return}
    const {port1,port2}=new MessageChannel();
    port.current=port1;
    let action='Start';
    const report=(diagnostic:string)=>onTrace?.({action,diagnostic});
    const reject=(code:string)=>{report(code);port1.postMessage({error:diagnostics[code]})};
    port1.onmessage=async ({data})=>{
      if(data?.type==='ready'){
        if(frame.current)frame.current.dataset.ready='true';
        setReady(true);onReady();return;
      }
      if(data?.type==='error'){
        report('runtime');
        setError((data.code&&reactErrors[data.code])||(!frame.current?.dataset.ready&&project.artifact?.framework==='react'?reactErrors['react-hidden']:diagnostics.runtime));return;
      }
      if(data?.type==='action'){action=data.action;report('no-request');return}
      if(data?.type==='call'){
        const name=typeof data.action==='string'?data.action:'';
        const input=data.input&&typeof data.input==='object'&&!Array.isArray(data.input)?data.input:{};
        if(!sandbox||!/^[a-z][a-z0-9_]{0,47}$/.test(name)||JSON.stringify(input).length>24000){port1.postMessage({error:'Invalid action request'});return}
        action='Call '+name;
        try{
          if(!leaseRef.current){port1.postMessage({error:'The app runtime is not open. Retry the preview.'});return}
          const result=await callAction(project.id,name,input,project.revision,leaseRef.current);
          port1.postMessage({result});
          report(result.status>=400?'validation':'saved');
        }catch(e){report('unavailable');port1.postMessage({error:e instanceof Error?e.message:'Action unavailable'})}
        return;
      }
      if(data?.type==='render'){report(data.rendered?'saved':'saved-no-render');return}
      if(data?.type!=='data')return;
      if(sandbox)return reject('validation');
      const parsed=operation.safeParse(data.operation);
      if(!parsed.success)return reject('validation');
      if(parsed.data.op==='delete'&&!window.confirm('Delete this saved record from this project?')){
        return reject('cancelled');
      }
      try{
        const rows=await api(`/${project.id}/records`,{...parsed.data,revision:project.revision});
        port1.postMessage({rows});
      }catch(e){reject(e instanceof Error&&Object.prototype.hasOwnProperty.call(diagnostics,e.message)?e.message:'unavailable')}
    };
    target.postMessage({files:previewFiles(project.artifact??project.files),records:sandbox?[]:project.records,sandbox},'*',[port2]);
  }
  if(error)return <p role="alert" className="m-auto max-w-md p-5 text-center">{error}</p>;
  return <div className="relative h-full w-full">
    {!ready&&<div className="absolute inset-0 grid place-content-center bg-white" role="status">启动离线预览…</div>}
    <iframe ref={frame} sandbox="allow-scripts" allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'" title={`第 ${project.revision} 版应用预览`} referrerPolicy="no-referrer" srcDoc={source} onLoad={e=>start(e.currentTarget.contentWindow!)}/>
  </div>;
}
