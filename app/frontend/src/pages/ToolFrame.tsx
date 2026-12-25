import { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import type { Project } from './builderApi';

const names = ['index.html','styles.css','app.js'] as const;

export default function ToolFrame({project,code}:{project:Project;code:boolean}){
  const [name,setName] = useState<typeof names[number]>('app.js');
  if (!project.files) return <p>Legacy revision retained. Send a change to generate source files.</p>;
  if (!code) return <div className="m-auto max-w-md px-6 text-center text-slate-600" role="status">
    <ShieldAlert className="mx-auto mb-3 text-amber-700" size={30}/>
    <h3 className="mb-2 text-lg font-semibold text-slate-900">Preview execution blocked</h3>
    Revision {project.revision} is saved. A credential-free runner with verified outbound network blocking is not available. Inspect the files in Code.
  </div>;
  return <section className="flex min-h-0 flex-1 flex-col bg-slate-950 text-slate-100">
    <nav aria-label="Source files" className="flex flex-wrap gap-1 border-b border-slate-700 p-2">
      {names.map(file=><button key={file} aria-pressed={file===name} onClick={()=>setName(file)} className="rounded px-3 py-2 text-sm aria-pressed:bg-slate-700">{file}</button>)}
    </nav>
    <pre key={name} tabIndex={0} className="flex-1 overflow-auto whitespace-pre p-5 text-sm leading-6"><code>{project.files[name]}</code></pre>
  </section>;
}
