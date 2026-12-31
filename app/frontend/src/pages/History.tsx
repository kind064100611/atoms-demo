import { useState } from 'react';
import { api, workspaceSession, type Project } from './builderApi';

export default function History({project,disabled,restore}:{project:Project;disabled:boolean;restore:(p:Project)=>void}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  async function select(key:string,n:number,rollback:boolean){
    if(rollback&&!confirm(`Restore revision ${n} as a new revision? Records and conversation will stay.`))return;
    setBusy(true);setError('');
    try{
      if(rollback)restore(await api<Project>(`/${project.id}/restore`,{key,revision:project.revision,session:workspaceSession()}));
      else await import('./exportRevision').then(m=>m.download(project.id,key,n));
    }catch{setError('Could not complete this action. Reload to check the latest version.')}
    finally{setBusy(false)}
  }
  return <details className="relative text-sm"><summary className="cursor-pointer font-semibold text-blue-800">Version history</summary>
    <div className="absolute right-0 z-20 mt-2 max-h-72 w-64 overflow-auto rounded-xl border bg-white p-3 shadow-lg">
      {error&&<p role="alert">{error}</p>}
      {project.history?.slice().reverse().map(({key,revision,title,framework})=><section key={key} className="border-b py-2">
        <strong>Revision {revision} · {framework}</strong><p className="truncate">{title}</p>
        <button className="mr-4 text-blue-800 underline" disabled={busy} onClick={()=>select(key,revision,false)}>Export project</button>
        {revision!==project.revision&&<button disabled={disabled||busy} className="text-blue-800 underline" onClick={()=>select(key,revision,true)}>Restore</button>}
      </section>)}
    </div></details>;
}
