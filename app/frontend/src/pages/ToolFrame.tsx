import { lazy, Suspense } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import type { Project, RuntimeLeaseState } from './builderApi';
import StarterFrame from './StarterFrame';
import CodePane from './CodePane';
const OfflineFrame=lazy(()=>import('./OfflineFrame'));
interface Props {project?:Project; mode:string; switchMode:(mode:string)=>void; status:string; empty:string; onReady:()=>void;onTrace?:(t:import('./OfflineFrame').Trace)=>void;tools?:React.ReactNode;lease?:RuntimeLeaseState;onRetryLease?:()=>void}
function LeaseNotice({lease,onRetry}:{lease?:RuntimeLeaseState;onRetry?:()=>void}){
  const status=lease?.status??'opening';
  const text=status==='busy'?'Another workspace is using the app runtime. Retry to open this preview.'
    :status==='expired'?'The app runtime lease expired. Retry to reopen the preview.'
    :'Opening the app runtime…';
  return <div role="status" className="m-auto max-w-md p-6 text-center">
    <p>{text}</p>
    {(status==='busy'||status==='expired')&&<button className="primary mt-4" onClick={onRetry}>Retry</button>}
  </div>;
}
export default function ToolFrame({project,mode,switchMode,status,empty,onReady,onTrace,tools,lease,onRetryLease}:Props){
  const files=project?.files;
  const sandbox=project?.execution==='app-sandbox';
  return <Tabs.Root className="canvas" value={mode} onValueChange={switchMode}>
    <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
      <Tabs.List aria-label="Workspace mode" className="flex rounded-xl bg-slate-100 p-1">
        {['Preview','Code'].map(label=><Tabs.Trigger key={label} value={label} className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 data-[state=active]:bg-white data-[state=active]:text-slate-950 data-[state=active]:shadow-sm">{label}</Tabs.Trigger>)}
      </Tabs.List>{tools}<span className="badge" role="status">Revision {project?.revision??0} · {status}</span>
    </header>
    <Tabs.Content forceMount value="Preview" className="min-h-0 flex-1 data-[state=inactive]:hidden">
      {project&&files&&project.execution==='pinned'?<StarterFrame key={project.id} project={project}/>:
       project&&files&&sandbox?
        (lease?.status==='active'&&lease.generation!==undefined?
          <Suspense key={project.revision} fallback={<p className="p-5">Loading preview…</p>}><OfflineFrame key={project.revision} project={project} lease={lease.generation} onReady={onReady} onTrace={onTrace}/></Suspense>:
          <LeaseNotice lease={lease} onRetry={onRetryLease}/>):
       project&&files?<Suspense fallback={<p className="p-5">Loading preview…</p>}><OfflineFrame key={project.revision} project={project} onReady={onReady} onTrace={onTrace}/></Suspense>:
       <p className="grid h-full place-content-center p-8 text-slate-600">{empty}</p>}
    </Tabs.Content>
    <Tabs.Content forceMount value="Code" className="min-h-0 flex-1 overflow-hidden data-[state=inactive]:hidden">
      <CodePane key={project?.id} files={files} empty={empty}/>
    </Tabs.Content>
  </Tabs.Root>
}
