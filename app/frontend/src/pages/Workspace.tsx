import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Folder } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Brand } from './BuilderHome';
import ToolFrame from './ToolFrame';
import { api, closeRuntime, openRuntime, renewRuntime, submittedProject, takeSubmission, workspaceSession, RuntimeError, type Project, type Repair, type RuntimeLeaseState, type Turn } from './builderApi';
import { errorDetail } from '@/lib/resume/api';
import History from './History';
import {diagnostics,type Trace} from './OfflineFrame';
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
    projectId?.startsWith('import-')?<ImportStarter key={user.id+projectId} sid={projectId.slice(7)}/>:projectId?<Editor key={user.id+projectId} id={projectId}/>:<Projects key={user.id}/>}

  </main>;
}
function Projects(){
  const [items,setItems]=useState<Project[]>();const [error,fail]=useState('');
  useEffect(()=>{api<Project[]>('').then(setItems).catch(e=>fail(errorDetail(e,'Could not load projects.')))},[]);
  return <section className="project-list"><h1>My projects</h1>
    <Link to="/" className="primary my-6 w-fit">New app <ArrowRight size={18}/></Link>
    {error||(!items?'Loading…':!items.length?'Your first project will appear here.':items.map(p=><Link className="project-row" key={p.id} to={`/projects/${p.id}/edit`}>{p.title}<ArrowRight size={18}/></Link>))}</section>;
}
function ImportStarter({sid}:{sid:string}){
  const navigate=useNavigate();
  const [error,fail]=useState('');
  const request=useRef<Promise<{id:string}>>();
  useEffect(()=>{
    let active=true;
    sessionStorage.removeItem('builder-return');
    request.current??=api<{id:string}>('/starters/'+encodeURIComponent(sid),{});
    request.current.then(({id})=>{if(active)navigate(`/projects/${id}/edit`,{replace:true})})
      .catch(e=>{if(active)fail(errorDetail(e,'Could not import this starter.'))});
    return ()=>{active=false};
  },[navigate,sid]);
  return <section className="project-list" role="status">{error?<>{error} <Link to="/" className="underline">Return to demos</Link></>:'Opening your private copy…'}</section>;
}
function Timeline({turn,open}:{turn:Turn;open:()=>void}){
  const plan=turn.plan;
  return <article className="mb-5 text-sm"><p>{turn.request}</p>
    {turn.reply&&<div>{turn.reply.replace(' Execution blocked pending verified isolation.', '')}</div>}
    <ol className="ml-2 border-l border-slate-200 pl-4">{turn.events?.map(event=><li key={event} className="relative my-2 leading-5">
      <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-sky-700"/>{event}
      {event==='Plan ready'&&plan&&<dl className="mt-2 space-y-2 rounded-lg bg-slate-50 p-3 text-slate-700">
        {Object.entries({Scope:plan.overview,Interactions:plan.interactions,Data:plan.persistence,Assumption:plan.assumption}).map(([label,value])=>value&&<div key={label}><dt className="font-semibold">{label}</dt><dd>{value}</dd></div>)}
      </dl>}
      {event==='Blocked'&&<div className="mt-2 text-amber-900">{plan?.reason}{plan?.alternative&&<div>Alternative: {plan.alternative}</div>}</div>}
      {event==='Clarification needed'&&<div className="mt-2 font-semibold">{plan?.question}</div>}
      {event==='Revision saved'&&<div className="mt-1 text-xs leading-5 text-slate-600">Revision {turn.revision} · {turn.files?.length ? `${turn.revision===1?'Created':'Changed'}: ${turn.files.join(', ')}` : 'No source changes'}{turn.revision!>1&&!!turn.files?.length&&<div>Change summary: {plan?.overview}</div>}<br/><button onClick={open} className="font-semibold text-blue-800 underline">View current Code</button></div>}
    </li>)}</ol>{turn.error&&<div className="text-red-800">{turn.error}</div>}
  </article>;
}
function Editor({id}:{id:string}){
  const location=useLocation(),navigate=useNavigate();
  const isNew=id==='new';
  const [project,setProject]=useState<Project>();
  const [mode,switchMode]=useState('Preview');
  const [text,setText]=useState<string>(()=>isNew?location.state?.prompt||sessionStorage.getItem('similar')||'':'');
  const [busy,setBusy]=useState(false),[error,fail]=useState('');
  const [trace,track]=useState<Trace>();
  const [report,reporting]=useState(false);
  const [expected,expect]=useState(''),[actual,observe]=useState('');
  const [retest,mark]=useState('');
  const [edited,edit]=useState(false),[cleared,clear]=useState(false);
  function activate(p:Project){setProject(p);track(undefined);switchMode('Preview');fail('');reporting(false);expect('');observe('');mark('');edit(false);clear(false)}
  const [pending,setPending]=useState('');
  const chat=useRef<HTMLDivElement>(null);
  const turns=project?.messages??[], last=turns[turns.length-1];
  const running=last&&['planning','generating'].includes(last.state||'')&&Date.now()/1000-(last.updated||0)<240;
  const waiting=busy||running;
  const question=last?.state==='question';
  const status=waiting?(last?.state==='staged'?'Checking isolation':last?.state==='generating'?'Building':'Planning'):last?.state==='blocked'?'Blocked':error||last?.error?'Build failed':question?'Needs your answer':project?.files?'Saved':project||isNew?'Awaiting request':'Loading';
  const empty=error||last?.error||last?.plan?.reason||(question?last.plan?.question:waiting?'Waiting for validated source…':project?.revision?'Legacy revision retained. Submit a change to generate source.':isNew||project?'Describe your app to get started.':'Loading project…')||'';
  const path='/'+id;
  async function send(p:Project|undefined,request:string){
    if(!request.trim()||busy)return;
    setBusy(true);fail('');setPending(request);
    try{
      if(!p){
        const created=await api<Project>('',{text:request});sessionStorage.removeItem('similar');
        navigate(submittedProject(created.id),{replace:true});return;
      }
      const answering=!!p&&p.messages.at(-1)?.state==='question';
      let repair:Repair|null|undefined;
      if(cleared)repair=null;
      else if(answering){
        if(edited)repair={action:trace?.action||'See request',diagnostic:trace?.diagnostic||'unknown',expected:expected.trim()||request.slice(0,200),actual:actual.trim()||diagnostics[trace?.diagnostic||'']||'See request'};
      }else if(report||trace&&/\b(fix|repair|broken|bug|doesn.t work)\b|修复|错误/i.test(request)){
        repair={action:trace?.action||'See request',diagnostic:trace?.diagnostic||'unknown',expected:expected.trim()||request.slice(0,200),actual:actual.trim()||diagnostics[trace?.diagnostic||'']||'See request'};
      }
      const turn=await api<Turn>(path+'/plan',{text:request,revision:p.revision,repair});
      edit(false);clear(false);
      setProject(prev=>prev&&({...prev,messages:[...prev.messages.filter(item=>item.job!==turn.job),turn]}));
      setPending('');setText('');
      if(turn.state!=='planned')return;
      const job={job:turn.job,revision:p.revision,session:workspaceSession()};
      const candidate=await api<Pick<Project,'files'|'records'>>(path+'/generate',job);
      const started=await import('./OfflineFrame').then(m=>m.checkStartup(candidate)).catch(()=>false);
      const updated=await api<Project>(path+'/startup',{...job,started});
      if(started||updated.execution==='app-sandbox')activate(updated);else setProject(updated);
    }catch(e){
      setText(request);fail(errorDetail(e,'Could not complete this build. Retry the request.'));
      if(p)try{setProject(await api<Project>(path))}catch{/* retain current source */}
    }finally{setPending('');setBusy(false)}
  }
  useEffect(()=>{
    if(isNew)return;
    let live=true;
    api<Project>(path).then(p=>{
      if(!live)return;
      setProject(p);
      if(!p.revision&&!p.messages.length){setText(p.idea);if(takeSubmission(p.id))void send(p,p.idea)}
    }).catch(e=>{if(live)fail(errorDetail(e,'Could not open project.'))});
    return ()=>{live=false};
  },[id]);
  // Single runtime slot: open the backend store for this workspace session, renew, and close on leave.
  const [lease,setLease]=useState<RuntimeLeaseState>();
  const [retryToken,setRetryToken]=useState(0);
  const sandboxReady=project?.execution==='app-sandbox'&&!!project.files&&project.revision>0;
  useEffect(()=>{
    if(!project||!sandboxReady){setLease(undefined);return}
    let live=true,renew=0,current=0,opening=false,heartbeat=false;
    const target=project.id, revision=project.revision;
    function activate(generation:number){
      current=generation;
      setLease({status:'active',generation,revision});
      if(!renew)renew=window.setInterval(()=>{void beat()},15000);
    }
    async function beat(){
      if(!live||!current||heartbeat)return;
      heartbeat=true;
      try{
        // Always renew the latest generation, including after a reopen.
        await renewRuntime(target,current);
      }catch{
        // Lease lost (idle expiry or another workspace): reopen once, deduped.
        await attempt('renew');
      }finally{heartbeat=false}
    }
    async function attempt(reason:'initial'|'renew'|'retry'){
      if(!live||opening)return;
      opening=true;
      if(reason!=='renew'||current===0)setLease({status:'opening',revision});
      try{
        const result=await openRuntime(target,revision);
        if(!live){closeRuntime(target,result.generation);return}
        activate(result.generation);
      }catch(error){
        if(!live)return;
        const status=error instanceof RuntimeError?error.status:undefined;
        const message=error instanceof Error?error.message:'The app runtime is unavailable.';
        setLease({status:status===503?'busy':'expired',revision,message});
      }finally{opening=false}
    }
    void attempt('initial');
    return ()=>{live=false;window.clearInterval(renew);if(current)closeRuntime(target,current)};
  },[project?.id,project?.revision,sandboxReady,retryToken]);
  useEffect(()=>{
    if(!waiting||isNew)return;
    let live=true,checking=false;
    const timer=window.setInterval(async()=>{
      if(checking)return;
      checking=true;
      try{
        const update=await api<Pick<Project,'messages'|'revision'>>(path+'/timeline');
        if(!live)return;
        if(update.revision!==(project?.revision??0)){
          const current=await api<Project>(path);if(live)setProject(current);
        }else setProject(p=>p&&p.revision===update.revision?{...p,messages:update.messages}:p);
      }catch{/* The generation response remains authoritative. */}finally{checking=false}
    },1000);
    return ()=>{live=false;clearInterval(timer)};
  },[waiting,path,project?.revision,isNew]);
  useEffect(()=>{if(chat.current)chat.current.scrollTop=chat.current.scrollHeight},[last?.job,last?.events?.length,pending]);
  async function loaded(){
    const saved=turns.find(t=>t.revision===project?.revision);
    if(!saved?.job||saved.events?.includes('Preview loaded'))return;
    try{
      const result=await api<Turn>(path+'/loaded',{job:saved.job,revision:saved.revision});
      setProject(p=>p&&({...p,messages:p.messages.map(t=>t.job===result.job?result:t)}));
    }catch{fail('Preview opened but its status could not be saved. Reload the project.')}
  }
  return <div className="desk"><section className="agent"><h1>{project?.title||'New project'}</h1><h2>Agent conversation</h2>
    <div className="chat" ref={chat} aria-live="polite">
      {turns.map((turn,i)=><Timeline key={turn.job||i} turn={turn} open={()=>switchMode('Code')}/>)}
      {pending&&last?.request!==pending&&<p>{pending}</p>}
      {isNew&&<p>Start with this suggestion or write your own. No demo data has been copied.</p>}
      {waiting&&<div role="status" className="text-sm text-slate-600">{last?.state==='staged'?'Checking isolated startup…':last?.state==='generating'?'Waiting for source and validation…':'Waiting for the project plan…'}</div>}
    </div>
    {!waiting&&(error||last?.error||last?.state==='planned'||last?.state==='staged'||running===false&&['planning','generating'].includes(last?.state||''))&&<div className="issue" role="alert">{error||last?.error||'Build interrupted.'} <button className="underline" onClick={()=>!project&&!isNew?window.location.reload():void send(project,text.trim()||last?.request)}>Retry</button></div>}
    {project?.history?.length? <div className="space-y-1 px-4 pb-2 text-xs">
      {trace&&<p role="status">{trace.action} · {diagnostics[trace.diagnostic]}</p>}
      {last?.repair&&last.state==='saved'&&<div>{retest||`Retest needed: ${last.repair.action} — ${last.repair.expected}`}
        {trace&&!retest&&<button className="ml-1 underline" onClick={()=>mark('Retested · confirmed by you')}>I retested successfully</button>}</div>}
      <button className="font-semibold text-blue-800 underline" onClick={()=>reporting(!report)}>{report?'Cancel report':'Report a failed action'}</button>
      {(trace||report||expected||actual)&&<button className="ml-2 underline" onClick={()=>{track(undefined);reporting(false);expect('');observe('');mark('');edit(false);clear(true)}}>Clear report</button>}
      {report&&<div>Describe the action below. Omit private data.
        <input className="block w-full rounded border p-2" placeholder="Expected result" value={expected} maxLength={200} onChange={e=>{expect(e.target.value);edit(true);clear(false)}}/>
        <input className="block w-full rounded border p-2" placeholder="Actual result" value={actual} maxLength={200} onChange={e=>{observe(e.target.value);edit(true);clear(false)}}/>
      </div>}
    </div>:null}
    <form onSubmit={e=>{e.preventDefault();void send(project,text)}}><textarea aria-label="Agent request" placeholder={question?'Answer the question above…':project?.revision?'Describe a change…':'Describe your app…'} maxLength={2000} value={text} disabled={waiting} onChange={e=>setText(e.target.value)}/><button className="primary" disabled={waiting||!text.trim()||(!project&&!isNew)}>{question?'Send answer':project?.revision?'Send change':'Build my app'} <ArrowRight size={17}/></button></form>
  </section><ToolFrame project={project} mode={mode} switchMode={switchMode} status={status} empty={empty} onReady={loaded} onTrace={track} lease={lease} onRetryLease={()=>setRetryToken(t=>t+1)} tools={project?.history?.length?<History key={project.revision} project={project} disabled={!!waiting} restore={activate}/>:null}/></div>;
}
