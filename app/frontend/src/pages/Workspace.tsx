import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Folder } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Brand } from './BuilderHome';
import ToolFrame from './ToolFrame';
import { api, submittedProject, takeSubmission, type Project } from './builderApi';
import { errorDetail } from '@/lib/resume/api';
import './workspace.css';

export default function Workspace(){
  const {projectId}=useParams();
  const {user,loading,login,logout}=useAuth();
  const location=useLocation();
  const [error,fail]=useState('');
  async function signIn(){
    sessionStorage.setItem('builder-return',location.pathname);
    if(location.state?.prompt)sessionStorage.setItem('similar',location.state.prompt);
    try{await login()}catch{fail('Sign-in unavailable. Please try again.')}
  }
  return <main className="workspace"><nav className="topbar"><Brand/><Link to="/projects"><Folder size={18}/>My projects</Link>{user&&<button onClick={()=>void logout()}>Sign out</button>}</nav>
    {loading?<p className="p-8">Checking sign-in…</p>:!user?<div className="project-list"><h1>Private workspace</h1><p>Sign in to build and reopen your projects.</p><button className="primary mt-5" onClick={signIn}>Sign in <ArrowRight size={18}/></button><p role="alert">{error}</p></div>:
    projectId?<Editor key={user.id+projectId} id={projectId}/>:<Projects key={user.id}/>}
  </main>;
}
function Projects(){
  const [items,setItems]=useState<Project[]>();const [error,fail]=useState('');
  useEffect(()=>{api<Project[]>('').then(setItems).catch(e=>fail(errorDetail(e,'Could not load projects.')))},[]);
  return <section className="project-list"><h1>My projects</h1>
    <Link to="/" className="primary my-6 w-fit">New app <ArrowRight size={18}/></Link>
    {error||(!items?'Loading…':!items.length?'Your first project will appear here.':items.map(p=><Link className="project-row" key={p.id} to={`/projects/${p.id}/edit`}>{p.title}<ArrowRight size={18}/></Link>))}</section>;
}
function Editor({id}:{id:string}){
  const location=useLocation(),navigate=useNavigate();
  const isNew=id==='new';
  const [project,setProject]=useState<Project>();
  const [showCode,setShowCode]=useState(false);
  const [text,setText]=useState<string>(()=>isNew?location.state?.prompt||sessionStorage.getItem('similar')||'':'');
  const [busy,setBusy]=useState(false),[error,fail]=useState('');
  async function send(p:Project|undefined,request:string){
    if(!request.trim() || busy)return;
    if (/^(?:切换到编辑模式|进入编辑模式|编辑模式|edit mode|switch to edit mode)[。.!！]?$/i.test(request.trim())) {
      fail('');
      setText('');
      document.querySelector<HTMLTextAreaElement>('.agent textarea')?.focus();
      return;
    }
    setBusy(true);fail('');
    try{
      if(!p){
        const created=await api<Project>('',{text:request});sessionStorage.removeItem('similar');
        navigate(submittedProject(created.id),{replace:true});return;
      }
      const updated=await api<Project>(`/${id}/generate`,{text:request,revision:p.revision});
      setProject(updated);setText('');
    }catch(e){fail(errorDetail(e,'Generation failed. Check the runtime AI configuration and retry.'));setText(request)}finally{setBusy(false)}
  }
  useEffect(()=>{
    if(isNew)return;
    let live=true;
    api<Project>('/'+id).then(p=>{
      if(!live)return;
      setProject(p);
      if (!p.revision) {
        setText(p.idea);
        if (takeSubmission(p.id)) void send(p, p.idea);
      }
    }).catch(e=>{if(live)fail(errorDetail(e,'Could not open project.'))});
    return ()=>{live=false};
  },[id]);
  const status=busy?'Generating…':project?.revision?`Revision ${project.revision}`:isNew||project?'Awaiting request':error?'Unavailable':'Loading…';
  return <div className="desk"><section className="agent"><h1>{project?.title||'New project'}</h1><h2>Agent conversation</h2>
    <div className="chat">{project?.messages.map((m,i)=><div key={i}><p>{m.request}</p><p>{m.reply}</p></div>)}
      {project&&!project.revision&&<p>{project.idea}</p>}
      {isNew&&<p>Start with this suggestion or write your own. No demo data has been copied.</p>}
      {busy&&<p role="status">Building and validating your tool…</p>}
    </div>
    {error&&<div className="issue" role="alert">{error} <button className="underline" disabled={busy} onClick={()=>{
      if(!project&&!isNew){window.location.reload();return}
      fail('');
      document.querySelector<HTMLTextAreaElement>('.agent textarea')?.focus();
    }}>{!project&&!isNew?'重新加载':'修改描述'}</button></div>}
    <form onSubmit={e=>{e.preventDefault();void send(project,text)}}><textarea aria-label="Agent request" placeholder="Describe a change…" maxLength={2000} value={text} disabled={busy} onChange={e=>setText(e.target.value)}/><button className="primary" disabled={busy||!text.trim()||(!project&&!isNew)}>{project?.revision?'Send change':'Build my app'} <ArrowRight size={17}/></button></form>
  </section><section className="canvas">
    <h2><button aria-pressed={!showCode} onClick={()=>setShowCode(false)}>Preview</button>
      {project?.definition && <button className="text-sm" aria-pressed={showCode} onClick={()=>setShowCode(!showCode)}>{showCode?'返回预览':'查看定义代码'}</button>}
      <span className="badge" role="status">{status}</span></h2>
    {project?.definition ? <div className="relative min-h-0 flex-1">
      <ToolFrame key={project.revision} project={project}/>
      {showCode && <div className="absolute inset-0 overflow-auto bg-slate-950 p-5 text-slate-100"><p className="mb-4 text-sm text-sky-300">当前版本使用的 JSON 应用定义</p><pre className="whitespace-pre-wrap break-words text-sm">{JSON.stringify(project.definition,null,2)}</pre></div>}
    </div> : <p>{busy?'正在生成…':'可生成表单工具或贪吃蛇、接物、躲避、射击小游戏。'}</p>}
  </section></div>;
}
