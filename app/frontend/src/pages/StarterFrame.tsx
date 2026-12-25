import {useEffect,useRef,useState} from 'react';
import {client} from '@/lib/api';
import {errorDetail} from '@/lib/resume/api';
import {api,type Project} from './builderApi';
import pins from './starterPins.json';

async function documentFor(project:Project){
  if(!project.starter||project.execution!=='pinned'||project.revision!==1||!project.files)throw Error();
  const files=project.files;
  const expected=pins[project.starter].entries;
  if(Object.keys(files).length!==Object.keys(expected).length)throw Error();
  await Promise.all(Object.entries(expected).map(async([name,want])=>{
    const bytes=new TextEncoder().encode(files[name]);
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    if(Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')!==want)throw Error();
  }));
  const nonce=crypto.randomUUID().replace(/-/g,'');
  const policy=`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; object-src 'none'`;
  return files['index.html'].replace('<head>',`<head><meta http-equiv="Content-Security-Policy" content="${policy}">`)
    .replace('<link rel="stylesheet" href="styles.css">',()=>`<style>${files['styles.css']}</style>`)
    .replace('<script src="app.js"></script>',()=>`<script nonce="${nonce}">${files['app.js'].replace(/<\/script/gi,'<\\/script')}</script>`);
}

export default function StarterFrame({project}:{project:Project}){
  const [initial]=useState(project);
  const [src,setSrc]=useState('');
  const [error,fail]=useState('');
  const channel=useRef<MessagePort>();
  const resume=initial.starter==='draftline-resume';
  useEffect(()=>{
    let active=true;
    documentFor(initial).then(doc=>{if(active)setSrc(doc)}).catch(()=>fail('Could not verify the starter files. Preview stopped.'));
    return ()=>{active=false;channel.current?.close()};
  },[initial]);
  function attach(target:Window){
    if(channel.current){fail('Starter navigation stopped. Reopen the project.');return}
    const {port1,port2}=new MessageChannel();
    channel.current=port1;
    let queue=Promise.resolve();
    port1.onmessage=async({data})=>{
      if(!data||data.ready)return;
      if(!resume){
        if(data.key!==(initial.starter==='snake'?'demo:best':'demo:math')||typeof data.value!=='string')return;
        queue=queue.then(async()=>{await api(`/${initial.id}/state`,{value:data.value})}).catch(()=>fail('Could not save starter progress. Reopen the project and retry.'));
        return;
      }
      const {action,id,payload}=data;
      if(!Number.isSafeInteger(id)||!['build','load','answer','save','delete','export'].includes(action))return;
      try{
        const response=await client.apiCall.invoke({url:`/api/v1/builder/${initial.id}/resume/${action}`,method:'POST',data:payload,options:{timeout:180000,...(action==='export'?{responseType:'blob' as const}:{})}});
        port1.postMessage({id,result:response.data});
      }catch(e){
        const err=e as {data?:unknown;response?:{data?:unknown}};
        const raw=err.response?.data??err.data;
        let message=errorDetail(e,'Unable to complete this résumé action. Please retry.');
        if(raw instanceof Blob){try{message=JSON.parse(await raw.text()).detail||message}catch{message='Check the page length and retry.'}}
        port1.postMessage({id,error:message});
      }
    };
    target.postMessage({values:initial.values,draft:initial.draft},'*',[port2]);
  }
  if(error)return <p role="alert" className="p-5">{error}</p>;
  return src?<iframe title={initial.title} name={resume?'private-resume':'private-starter'} className="h-full w-full" sandbox={resume?'allow-scripts allow-downloads':'allow-scripts'} referrerPolicy="no-referrer" srcDoc={src} onLoad={event=>attach(event.currentTarget.contentWindow!)}/>:<p className="p-5">Verifying starter…</p>;
}
