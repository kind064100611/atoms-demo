import { lazy, Suspense, useState } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import type { Project } from './builderApi';
const OfflineFrame=lazy(()=>import('./OfflineFrame'));
import StarterFrame from './StarterFrame';
interface Props {project?:Project; mode:string; switchMode:(mode:string)=>void; status:string; empty:string; onReady:()=>void}
export default function ToolFrame({project,mode,switchMode,status,empty,onReady}:Props){
  const [name,setName]=useState('');
  const files=project?.files;
  const names=Object.keys(files??{}).sort((a,b)=>Number(b.endsWith('tsx'))-Number(a.endsWith('tsx')));
  const selected=files?.[name]?name:project?.starter==='draftline-resume'?'Index.tsx':project?.starter?'Demo.tsx':'app.js';
  return <Tabs.Root className="canvas" value={mode} onValueChange={switchMode}>
    <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
      <Tabs.List aria-label="Workspace mode" className="flex rounded-xl bg-slate-100 p-1">
        {['Preview','Code'].map(label=><Tabs.Trigger key={label} value={label} className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 data-[state=active]:bg-white data-[state=active]:text-slate-950 data-[state=active]:shadow-sm">{label}</Tabs.Trigger>)}
      </Tabs.List><span className="badge" role="status">Revision {project?.revision??0} · {status}</span>
    </header>
    <Tabs.Content forceMount value="Preview" className="min-h-0 flex-1 data-[state=inactive]:hidden">
      {project&&files&&project.execution==='pinned'?<StarterFrame key={project.id} project={project}/>:project&&files?<Suspense fallback={<p className="p-5">Loading preview…</p>}><OfflineFrame key={project.revision} project={project} onReady={onReady}/></Suspense>:<p className="grid h-full place-content-center p-8 text-slate-600">{empty}</p>}
    </Tabs.Content>
    <Tabs.Content value="Code" className="min-h-0 flex-1 overflow-hidden">
      {files?<section className="flex h-full flex-col bg-slate-950 text-slate-100 md:flex-row">
        <nav aria-label="Source files" className="flex max-h-36 shrink-0 flex-wrap gap-1 overflow-auto border-slate-700 p-2 md:max-h-full md:flex-col md:flex-nowrap md:border-r">
          <span className="hidden px-3 py-2 text-xs text-slate-400 md:block">Files · read-only</span>
          {names.map(file=><button key={file} aria-pressed={file===selected} onClick={()=>setName(file)} className="rounded px-3 py-2 text-left text-sm aria-pressed:bg-slate-700">{file}</button>)}
        </nav>
        <pre key={name} tabIndex={0} className="flex-1 overflow-auto whitespace-pre p-5 text-sm leading-6"><code>{files[selected]}</code></pre>
      </section>:<p className="p-6">{empty}</p>}
    </Tabs.Content>
  </Tabs.Root>;
}
