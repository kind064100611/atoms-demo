import {useEffect, useMemo, useState} from 'react';
import {ChevronRight, FileCode2, FileBox, Folder, FolderOpen, LockKeyhole} from 'lucide-react';
import type {Project} from './builderApi';

type Source = {name:string; path:string; binary:boolean};
type Directory = {path:string; name:string; folders:Map<string,Directory>; files:Source[]};
const alphabetical = new Intl.Collator('en', {sensitivity:'base'});
const byName = (a:{name:string}, b:{name:string}) => alphabetical.compare(a.name,b.name) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const binaryExtension = /\.(png|jpe?g|gif|webp|avif|ico|bmp|tiff?|pdf|woff2?|ttf|otf|eot|mp[34]|ogg|mov|webm|wav|wasm|bin|gz|zip|tar|7z|rar|exe|dll|sqlite3?|db|docx?|xlsx?|pptx?)$/i;

function directory(name:string,path:string):Directory {
  return {name,path,folders:new Map(),files:[]};
}

function buildTree(files:Project['files']) {
  const root=directory('','');
  const entries=new Map<string,Source>();
  const folders=new Set<string>();
  for(const [path,text] of Object.entries(files??{})) {
    const parts=path.split(/[\\/]/).filter(Boolean);
    const name=parts.pop();
    if(!name)continue;
    let parent=root;
    for(const part of parts){
      let child=parent.folders.get(part);
      if(!child){
        child=directory(part,parent.path?`${parent.path}/${part}`:part);
        parent.folders.set(part,child);
        folders.add(child.path);
      }
      parent=child;
    }
    parent.files.push({name,path,binary:typeof text!=='string'||binaryExtension.test(name)||text.includes('\0')});
  }
  function order(node:Directory){
    node.folders=new Map([...node.folders.entries()].sort((a,b)=>byName(a[1],b[1])));
    node.folders.forEach(order);
    node.files.sort(byName).forEach(file=>entries.set(file.path,file));
  }
  order(root);
  const ordered=[...entries.values()];
  const fallback=ordered.find(f=>!f.binary&&f.path==='index.html')??ordered.find(f=>!f.binary&&f.name==='index.html')??ordered.find(f=>!f.binary)??ordered[0];
  return {root,entries,folders,fallback};
}

const row='flex min-h-9 w-full items-center gap-1.5 whitespace-nowrap rounded-md pr-3 text-left text-sm text-slate-200 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-300';

export default function CodePane({files,empty}:{files:Project['files'];empty:string}) {
  const {root,entries,folders,fallback}=useMemo(()=>buildTree(files),[files]);
  const [closed,setClosed]=useState(()=>new Set<string>());
  const [path,select]=useState(fallback?.path??'');
  const selected=entries.get(path)??fallback;
  useEffect(()=>{
    setClosed(previous=>new Set([...previous].filter(folder=>folders.has(folder))));
  },[folders]);
  useEffect(()=>{select(selected?.path??'')},[selected?.path]);
  function toggle(folder:string){
    setClosed(previous=>{
      const next=new Set(previous);
      if(next.has(folder))next.delete(folder);else next.add(folder);
      return next;
    });
  }
  function branch(node:Directory,depth=0){
    const indent=6+depth*16;
    return <ul>
      {[...node.folders.values()].map(folder=>{
        const expanded=!closed.has(folder.path);
        const Icon=expanded?FolderOpen:Folder;
        return <li key={folder.path}>
          <button type="button" className={row} style={{paddingLeft:indent}} title={folder.path} aria-expanded={expanded} onClick={()=>toggle(folder.path)}>
            <ChevronRight aria-hidden size={14} className={expanded?'rotate-90':''}/><Icon aria-hidden size={16} className="text-sky-300"/>{folder.name}
          </button>
          {expanded&&branch(folder,depth+1)}
        </li>;
      })}
      {node.files.map(file=>{
        const Icon=file.binary?FileBox:FileCode2;
        return <li key={file.path}><button type="button" className={`${row} aria-[current=true]:bg-sky-900 aria-[current=true]:text-white`} style={{paddingLeft:indent+20}} title={file.path} aria-current={selected?.path===file.path?'true':undefined} onClick={()=>select(file.path)}>
          <Icon aria-hidden size={15} className="text-slate-400"/>{file.name}{file.binary&&<span className="text-xs text-slate-300">Binary</span>}
        </button></li>;
      })}
    </ul>;
  }
  if(!selected||!files)return <p className="p-6">{empty||'No source files have been saved yet.'}</p>;
  return <section className="grid h-full min-w-0 grid-cols-[clamp(7rem,32%,17rem)_minmax(0,1fr)] bg-slate-950 text-slate-100">
    <nav aria-label="Source files" className="flex min-h-0 flex-col border-r border-slate-700 bg-slate-900">
      <div className="flex h-12 shrink-0 items-center border-b border-slate-700 px-4 text-xs font-semibold uppercase tracking-widest text-slate-300">Files</div>
      <div className="overflow-auto p-2"><div className="w-max min-w-full">{branch(root)}</div></div>
    </nav>
    <div className="flex min-h-0 min-w-0 flex-col">
      <div className="flex min-h-12 shrink-0 items-center gap-2 border-b border-slate-700 px-3 py-2">
        <h3 className="min-w-0 flex-1 break-all font-mono text-sm">{selected.path}</h3>
        <span className="flex shrink-0 items-center gap-1 text-xs text-slate-300"><LockKeyhole size={13} aria-hidden/><span className="hidden sm:inline">Read-only</span></span>
      </div>
      {selected.binary?<p className="p-5 text-sm text-slate-300">Binary file · No text preview available.</p>:
        <pre key={selected.path} aria-label={selected.path} tabIndex={0} className="flex-1 overflow-auto whitespace-pre p-4 text-sm leading-6 focus-visible:outline-sky-300"><code>{files[selected.path]}</code></pre>}
    </div>
  </section>;
}
