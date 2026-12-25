import { lazy, Suspense, useState } from 'react';
import type { Project } from './builderApi';

const OfflineFrame=lazy(()=>import('./OfflineFrame'));
const names = ['index.html','styles.css','app.js'] as const;

export default function ToolFrame({project,code}:{project:Project;code:boolean}){
  const [name,setName] = useState<typeof names[number]>('app.js');
  if (!project.files) return <p>旧版项目没有源码，请提交修改以生成源码。</p>;
  return <>
    <div className={`min-h-0 flex-1 ${code?'hidden':''}`}>
      <Suspense fallback={<p className="p-5">加载预览…</p>}><OfflineFrame project={project}/></Suspense>
    </div>
    {code&&<section className="flex min-h-0 flex-1 flex-col bg-slate-950 text-slate-100">
      <nav aria-label="Source files" className="flex flex-wrap gap-1 border-b border-slate-700 p-2">
        {names.map(file=><button key={file} aria-pressed={file===name} onClick={()=>setName(file)} className="rounded px-3 py-2 text-sm aria-pressed:bg-slate-700">{file}</button>)}
      </nav>
      <pre key={name} tabIndex={0} className="flex-1 overflow-auto whitespace-pre p-5 text-sm leading-6"><code>{project.files[name]}</code></pre>
    </section>}
  </>;
}
