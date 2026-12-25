import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

function Calculator(){
  const [entry,setEntry]=useState('0'),[left,setLeft]=useState(''),[op,setOp]=useState('');
  const [fresh,setFresh]=useState(true);
  const [history,save]=useState<string[]>(()=>JSON.parse(localStorage.getItem('demo:math')||'[]'));
  function press(key:string){
    if(key==='C'){setEntry('0');setLeft('');setOp('');setFresh(true);return}
    if(/^[0-9.]$/.test(key)){
      if(key==='.'&&!fresh&&entry.includes('.'))return;
      const start=fresh||entry==='0'?'':entry;
      if(start.length<16)setEntry((!start&&key==='.'?'0':start)+key);
      setFresh(false);return;
    }
    if(!Number.isFinite(Number(entry)))return;
    let result=entry;
    if(op&&!fresh){
      const a=Number(left),b=Number(entry);
      const n=op==='+'?a+b:op==='−'?a-b:op==='×'?a*b:a/b;
      setOp('');setLeft('');setFresh(true);
      if(!Number.isFinite(n)){setEntry(b===0?'Cannot divide by zero':'Result too large');return}
      result=String(Number(n.toPrecision(14)));setEntry(result);
      const next=[`${left} ${op} ${entry} = ${result}`,...history].slice(0,60);
      save(next);localStorage.setItem('demo:math',JSON.stringify(next));
    }
    if(key!=='='){setLeft(result);setOp(key);setFresh(true)}
  }
  useEffect(()=>{
    const keys:Record<string,string>={'/':'÷','*':'×','-':'−',Enter:'=',c:'C',C:'C',Delete:'C'};
    function key(e:KeyboardEvent){if(e.ctrlKey||e.metaKey)return;const k=keys[e.key]||e.key;if(/^[0-9.+−×÷=C]$/.test(k)){e.preventDefault();press(k)}}
    window.addEventListener('keydown',key);return ()=>window.removeEventListener('keydown',key);
  });
  return <div className="mx-auto w-full max-w-sm p-3"><h1 className="mb-4 text-4xl">Calculator</h1><div className="rounded-3xl bg-white p-5 shadow-xl">
    <div className="min-h-6 text-right text-slate-500">{left} {op}</div><output className="block break-all pb-5 text-right text-3xl">{entry}</output>
    <div className="grid grid-cols-4 gap-2">{Array.from('789÷456×123−0.C+=').map(k=><button key={k} onClick={()=>press(k)} className={'rounded-xl p-3 text-xl hover:brightness-95 '+(k==='='?'col-span-4 bg-indigo-600 text-white':/[0-9.]/.test(k)?'bg-slate-100':'bg-indigo-100')}>{k}</button>)}</div></div>
    <h2 className="mb-2 mt-8 font-semibold">History</h2>{!history.length&&'Your calculations will appear here.'}{history.map((row,i)=><p className="break-words border-b py-2" key={i}>{row}</p>)}
  </div>;
}
const directions:Record<string,number>={ArrowLeft:-1,ArrowUp:-16,ArrowDown:16,ArrowRight:1};
function Snake(){
  const [body,setBody]=useState([119,118,117]),[food,feed]=useState(123);
  const [status,setStatus]=useState('Ready'),[best,setBest]=useState(()=>Number(localStorage.getItem('demo:best')));
  const direction=useRef(1),queued=useRef(1);
  const active=status==='Playing';
  function turn(d:number){if(active&&direction.current!==-d)queued.current=d}
  useEffect(()=>{
    if(!active)return;
    const key=(e:KeyboardEvent)=>{if(directions[e.key]){e.preventDefault();turn(directions[e.key])}};
    window.addEventListener('keydown',key);
    const timer=setTimeout(()=>{
      const d=direction.current=queued.current, head=body[0]+d;
      const next=head===food?[...body]:body.slice(0,-1);
      if(head<0||head>=256||Math.abs(head%16-body[0]%16)>1||next.includes(head)){setStatus('Game over');return}
      next.unshift(head);setBody(next);
      if(head===food){
        const score=Math.max(best,next.length-3);setBest(score);localStorage.setItem('demo:best',String(score));
        const free=Array.from({length:256},(_,i)=>i).filter(i=>!next.includes(i));
        if(!free.length)setStatus('You won!');else feed(free[Math.floor(Math.random()*free.length)]);
      }
    },185);
    return ()=>{clearTimeout(timer);window.removeEventListener('keydown',key)};
  },[body,active,food,best]);
  return <div className="mx-auto w-full max-w-sm text-center"><h1 className="text-4xl">Snake</h1>
    <div className="my-3 flex justify-between"><span>Score {body.length-3}</span><strong>{status}</strong><span>Best {best}</span></div>
    <div className="mx-auto grid aspect-square max-w-[min(100%,48vh)] grid-cols-[repeat(16,1fr)] gap-px rounded-xl bg-emerald-950 p-2">{Array.from({length:256},(_,i)=><span key={i} className={i===food?'rounded-full bg-red-400':i===body[0]?'rounded bg-white':body.includes(i)?'rounded-sm bg-lime-300':'bg-emerald-900/50'}/>)}</div>
    <button className="primary mx-auto my-3" onClick={()=>{setBody([119,118,117]);feed(123);direction.current=queued.current=1;setStatus('Playing')}}>{status==='Ready'?'Play':'Restart'}</button>
    <div className="flex justify-center gap-2">{Object.entries(directions).map(([key,d],i)=><button key={key} aria-label={key} onClick={()=>turn(d)} className="touch-manipulation rounded-xl bg-white px-4 py-2 text-2xl shadow">{'←↑↓→'[i]}</button>)}</div>
  </div>;
}
export default function Demo({snake=false,embedded=false}:{snake?:boolean;embedded?:boolean}){
  return <main className={'demo min-h-dvh p-5 '+(snake?'!bg-emerald-100':'!bg-indigo-100')}>{!embedded&&!new URLSearchParams(location.search).has('showcase')&&<Link to="/" className="mb-5 block">← Draftline home</Link>}{snake?<Snake/>:<Calculator/>}</main>;
}
