import { lazy, Suspense } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import type { Project } from './builderApi';
import StarterFrame from './StarterFrame';
import CodePane from './CodePane';
const OfflineFrame=lazy(()=>import('./OfflineFrame'));
interface Props {project?:Project; mode:string; switchMode:(mode:string)=>void; status:string; empty:string; onReady:()=>void;onTrace?:(t:import('./OfflineFrame').Trace)=>void;tools?:React.ReactNode;lease?:number}
export default function ToolFrame({project,mode,switchMode,status,empty,onReady,onTrace,tools,lease}:Props){
  const files=project?.files;
  return <Tabs.Root className="canvas" value={mode} onValueChange={switchMode}>
    <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
      <Tabs.List aria-label="Workspace mode" className="flex rounded-xl bg-slate-100 p-1">
        {['Preview','Code'].map(label=><Tabs.Trigger key={label} value={label} className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 data-[state=active]:bg-white data-[state=active]:text-slate-950 data-[state=active]:shadow-sm">{label}</Tabs.Trigger>)}
      </Tabs.List>{tools}<span className="badge" role="status">Revision {project?.revision??0} · {status}</span>
    </header>
    <Tabs.Content forceMount value="Preview" className="min-h-0 flex-1 data-[state=inactive]:hidden">
      {project&&files&&project.execution==='pinned'?<StarterFrame key={project.id} project={project}/>:project&&files?<Suspense fallback={<p className="p-5">Loading preview…</p>}><OfflineFrame key={project.revision} project={project} lease={lease} onReady={onReady} onTrace={onTrace}/></Suspense>:<p className="grid h-full place-content-center p-8 text-slate-600">{empty}</p>}
    </Tabs.Content>
    <Tabs.Content forceMount value="Code" className="min-h-0 flex-1 overflow-hidden data-[state=inactive]:hidden">
      <CodePane key={project?.id} files={files} empty={empty}/>
    </Tabs.Content>
  </Tabs.Root>;
}
