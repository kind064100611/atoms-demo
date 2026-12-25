import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import source from './tool.html?raw';
import arcade from './arcade.html?raw';
import { api, type Project } from './builderApi';
import { errorDetail } from '@/lib/resume/api';

const operation=z.object({op:z.enum(['create','update','delete','action']),id:z.string().max(36),version:z.number().int().nonnegative(),action:z.string().max(32),values:z.record(z.string().regex(/^[a-z][a-z0-9_]{0,31}$/),z.string().max(300))}).strict();
export default function ToolFrame({project}:{project:Project}){
  const renderer=project.definition?.kind==='game'?arcade:source;
  const [html]=useState(()=>renderer.replace(/__NONCE__/g,crypto.randomUUID().replace(/-/g,'')));
  const connection=useRef<MessagePort>();
  useEffect(()=>()=>connection.current?.close(),[]);
  function bind(target:Window){
    connection.current?.close();
    const {port1,port2}=new MessageChannel();connection.current=port1;
    let pending=false;
    port1.onmessage=async event=>{
      if(pending)return;
      const parsed=operation.safeParse(event.data);
      if(!parsed.success){port1.postMessage({error:'Invalid record operation.'});return}
      pending=true;
      try{
        const rows=await api(`/${project.id}/records`,{...parsed.data,revision:project.revision});
        port1.postMessage({rows});
      }catch(e){port1.postMessage({error:errorDetail(e,'Could not save. Reload and retry.')})}finally{pending=false}
    };
    target.postMessage({definition:project.definition,records:project.records},'*',[port2]);
  }
  return <iframe title="Generated app" sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={html} onLoad={e=>bind(e.currentTarget.contentWindow!)}/>;
}
