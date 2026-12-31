import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Folder, Sparkles, Calculator, FileText, Gamepad2, ExternalLink, Maximize, Minimize, X, Pause, Play } from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import { useAuth } from '@/contexts/AuthContext';
import { api, submittedProject, type Project } from './builderApi';
import { errorDetail } from '@/lib/resume/api';
import './builder.css';

const demos = [
  ['resume','Draftline Résumé Builder','Productivity','Try fictional notes, choose a layout and edit a résumé right on the page.','Build a résumé organizer with job titles, dates and achievement bullets. Let me mark entries as ready.'],
  ['calculator','Calculator','Utility','Use the keypad or keyboard to calculate and revisit your recent results.','Build a calculation journal for saving expressions, results and notes, with search.'],
  ['snake','Snake','Game','Steer with the arrow keys or touch controls. Eat the fruit and beat your best score.','制作一款可玩的贪吃蛇小游戏，深蓝背景、绿色蛇身、金色星星食物，支持键盘和触屏，吃到 20 颗星星获胜。'],
];
const suggestions = [
  [FileText,'Résumé Builder','Build a one-page résumé editor with sections for contact details, experience, projects, education, and skills. Show a live preview as I type and save an editable draft I can reopen.'],
  [Calculator,'Calculator','Build a calculator with a keypad, keyboard input, decimals, the four basic operations, and a clear divide-by-zero error. Save calculation history and show it again after reload.'],
  [Gamepad2,'Snake','Build a playable Snake game with keyboard and touch controls, food, scoring, collisions, restart, and a highest score that survives reload.'],
] as const;

export function Brand(){return <Link className="brand" to="/"><svg width="34" height="34" viewBox="0 0 36 36" fill="currentColor"><path d="M3 26 22 3l-6 22zM24 4l8 21H19zM2 28h32l-6 5H8z"/></svg>Draftline</Link>}

function Showcase({index, close}:{index:number;close:()=>void}){
  const [slug,title,category,description]=demos[index];
  const [full,setFull]=useState(false);
  const route='/demos/'+slug;
  const navigate=useNavigate();
  return <Dialog.Root open onOpenChange={open=>{if(!open)close()}}><Dialog.Portal>
    <Dialog.Overlay className="veil"/><Dialog.Content className={'showcase '+(full?'expanded':'')} onCloseAutoFocus={e=>e.preventDefault()}>
      <button className="dismiss" aria-label="Close" onClick={close}><X/></button>
      <iframe name={`${slug}-showcase`} title={title} src={route+'?showcase=1'} onLoad={e=>{
        const win=e.currentTarget.contentWindow;
        win?.addEventListener('keydown',event=>{if(event.key==='Escape')close()});
      }}/>
      <aside><span className="badge">{category}</span><Dialog.Title>{title}</Dialog.Title><Dialog.Description>{description}</Dialog.Description>
        <footer><div className="flex gap-2"><a href={route} target="_blank" rel="noopener noreferrer">Open in new tab <ExternalLink size={16}/></a><button aria-label="Fullscreen preview" title="Fullscreen preview" onClick={()=>setFull(true)}><Maximize size={18}/></button></div>
        <button className="primary" onClick={()=>navigate(`/projects/import-${slug==='resume'?'draftline-resume':slug}/edit`)}>Open in editor <ArrowRight size={18}/></button></footer>
      </aside>{full&&<button className="dismiss minimize" aria-label="Exit fullscreen preview" onClick={()=>setFull(false)}><Minimize size={18}/></button>}
    </Dialog.Content></Dialog.Portal></Dialog.Root>;
}

const galleryMotion='(min-width:1024px) and (min-height:640px) and (prefers-reduced-motion:no-preference)';
function galleryScroll(el:HTMLElement,stage:HTMLElement){
  const pageTop=scrollY+el.getBoundingClientRect().top;
  const freeHeight=Math.max(0,innerHeight-stage.getBoundingClientRect().height);
  const pin=Math.min(Math.max(0,Math.floor(pageTop)),Math.floor(freeHeight/2));
  const finish=pageTop-pin;
  const runway=Math.round(Math.min(300,Math.max(220,innerHeight*.28)));
  // Finish the rail at the pinned position without a separate scroll tail.
  el.style.setProperty('--gallery-pin',`${pin}px`);
  el.style.setProperty('--gallery-tail',`${freeHeight-pin}px`);
  const end=Math.min(finish,document.documentElement.scrollHeight-innerHeight);
  const start=Math.max(0,end-runway);
  const travel=Math.max(1,end-start);
  el.style.setProperty('--gallery-runway',`${travel}px`);
  return {start,travel};
}

function Gallery(){
  const wrap=useRef<HTMLElement>(null), rail=useRef<HTMLDivElement>(null);
  const [active,setActive]=useState<number|null>(null);
  const position=useRef(0);
  useEffect(()=>{
    const el=wrap.current!, row=rail.current!, stage=row.parentElement!;
    const media=matchMedia(galleryMotion);
    let frame=0;
    function draw(){
      frame=0;
      if(active!==null)return;
      const slots=Array.from(row.children) as HTMLElement[];
      const on=media.matches&&slots.length>0;
      slots.forEach(slot=>{
        slot.classList.remove('featured');
        slot.style.zIndex='';
        const inner=slot.querySelector<HTMLElement>('.card');
        if(inner)inner.style.transform='';
      });
      stage.style.removeProperty('--spot');
      if(!on){row.style.transform='';return}
      // Unscaled slot geometry: subtract the rail's current translation and never measure transformed cards.
      const transform=getComputedStyle(row).transform;
      const currentTx=transform&&transform!=='none'?new DOMMatrixReadOnly(transform).e||0:0;
      const centers=slots.map(slot=>{const r=slot.getBoundingClientRect();return r.left+r.width/2-currentTx});
      const box=stage.getBoundingClientRect();
      const stageCenter=box.left+box.width/2;
      // Use the gallery's own scroll segment, not a percentage of the whole page.
      const {start,travel}=galleryScroll(el,stage);
      const progress=Math.max(0,Math.min(1,(scrollY-start)/travel));
      const last=centers.length-1;
      const t=progress*last;
      const first=centers[0],lastCenter=centers[last];
      const target=first+progress*(lastCenter-first);
      const nextTx=stageCenter-target;
      row.style.transform=`translateX(${nextTx}px)`;
      let nearest=0,best=Infinity;
      centers.forEach((center,i)=>{
        const distance=Math.abs(center+nextTx-stageCenter);
        if(distance<best-0.01){best=distance;nearest=i}
      });
      // Focus enlargement peaks at 1.12 when centered and tapers to the handoff size, where the next card takes over.
      const closeness=Math.max(0,1-Math.abs(nearest-t)/0.5);
      slots.forEach((slot,i)=>{
        const offset=Math.max(-1,Math.min(1,i-t));
        const depth=1-0.09*Math.abs(offset);
        const focus=i===nearest?1+0.12*closeness:1;
        const inner=slot.querySelector<HTMLElement>('.card');
        if(inner)inner.style.transform=`translateY(${Math.abs(offset)*22}px) rotate(${offset*4}deg) scale(${(depth*focus).toFixed(4)})`;
        slot.style.zIndex=i===nearest?'2':'1';
        slot.classList.toggle('featured',i===nearest);
      });
      stage.style.setProperty('--spot',closeness.toFixed(3));
    }
    const update=()=>{if(!frame)frame=requestAnimationFrame(draw)};
    const resize=new ResizeObserver(update);
    resize.observe(stage);
    draw();window.addEventListener('scroll',update);window.addEventListener('resize',update);media.addEventListener('change',update);
    return ()=>{resize.disconnect();cancelAnimationFrame(frame);window.removeEventListener('scroll',update);window.removeEventListener('resize',update);media.removeEventListener('change',update)};
  },[active]);
  function bringIntoView(index:number){
    const el=wrap.current;if(!el)return;
    const stage=el.querySelector('.stage') as HTMLElement|null;if(!stage)return;
    const media=matchMedia(galleryMotion);
    if(!media.matches)return;
    const {start,travel}=galleryScroll(el,stage);
    const progress=index/Math.max(1,demos.length-1);
    window.scrollTo({top:start+travel*progress,behavior:'instant'});
  }
  function close(){
    const opener=rail.current?.children[active!]?.querySelector<HTMLElement>('.card');
    setActive(null);requestAnimationFrame(()=>{opener?.focus({preventScroll:true});window.scrollTo({top:position.current,behavior:'instant'})});
  }
  return <section className="gallery" ref={wrap}><div className="stage"><h2>Prebuilt apps</h2><div className="rail" ref={rail}>{demos.map(([slug,title],i)=><div className="slot" key={slug} data-slug={slug}><button className="card" onClick={()=>{position.current=scrollY;setActive(i)}} onFocus={e=>{
    if(e.currentTarget.matches(':focus-visible')&&active===null)bringIntoView(i);
  }}><img src={`/assets/${slug}.webp`} alt=""/><span>{title}<b>Preview <ArrowUpRight size={17}/></b></span></button></div>)}</div></div>
    {active!==null&&<Showcase index={active} close={close}/>}
  </section>;
}

export default function BuilderHome(){
  const {user,loading,login}=useAuth();const navigate=useNavigate();
  const [text,setText]=useState(()=>sessionStorage.getItem('idea')||'');
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[paused,pause]=useState(false);
  const input=useRef<HTMLTextAreaElement>(null);
  async function submit(){
    if(!text.trim()||busy)return;
    setBusy(true);setError('');sessionStorage.setItem('idea',text);
    try{
      if(!user){sessionStorage.setItem('builder-return','build');await login();return}
      const project=await api<Project>('',{text});sessionStorage.removeItem('idea');
      navigate(submittedProject(project.id));
    }catch(e){sessionStorage.removeItem('builder-return');setError(errorDetail(e,'Could not start your project. Please retry.'))}finally{setBusy(false)}
  }
  useEffect(()=>{
    document.title='Draftline — Build an app';
    if(!user||loading)return;
    const action=sessionStorage.getItem('builder-return');sessionStorage.removeItem('builder-return');
    if(action==='build')void submit();else if(action?.startsWith('/projects'))navigate(action,{replace:true});
  },[user,loading]);
  return <main className="builder"><div className="builder-hero"><div className="sky" data-paused={paused}><div className="harbor-pan"/></div>
    <nav className="topbar"><Brand/><Link to="/projects"><Folder size={19}/> My projects</Link></nav>
    <div className="intro"><h1>What will you build?</h1><p>Describe your idea and turn it into a working app with AI.</p>
      <form onSubmit={e=>{e.preventDefault();void submit()}}><Sparkles size={22}/><textarea ref={input} aria-label="App idea" maxLength={2000} placeholder="Describe the app you want to build..." value={text} onChange={e=>setText(e.target.value)}/>
        <button disabled={busy||loading} className="primary">{busy?'Starting…':'Build my app'} <ArrowRight size={19}/></button></form>
      {error&&<div className="issue" role="alert">{error}</div>}
      <div className="suggestions">{suggestions.map(([Icon,label,prompt])=><button type="button" key={label} onClick={()=>{
        const custom=text.trim()&&!suggestions.some(([, ,example])=>example===text);
        if(!custom||window.confirm('Replace your current idea with this example?')){
          setText(prompt);setError('');
        }
        input.current?.focus();
      }}><Icon size={17}/>{label}</button>)}</div>
      <button className="motion" aria-label={paused?'Resume harbor motion':'Pause harbor motion'} onClick={()=>pause(!paused)}>{paused?<Play size={15}/>:<Pause size={15}/>}</button>
    </div></div><Gallery/>
  </main>;
}
