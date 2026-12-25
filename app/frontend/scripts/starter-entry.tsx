// Trusted starter entry only. No SDK, editor session or service URL is bundled.
import {createRoot} from 'react-dom/client';
import {MemoryRouter, Routes, Route} from 'react-router-dom';
import Home from '../src/pages/Index';
import Studio from '../src/pages/ResumeStudio';
import Demo from '../src/pages/Demo';
import {connect} from './starter-service';
declare const STARTER:string;
window.addEventListener('message', function start(event){
  if(event.source!==parent||!event.ports[0])return;
  window.removeEventListener('message',start);
  const port=event.ports[0];
  connect(port,event.data.draft);
  const data=new Map<string,string>(Object.entries(event.data.values||{}));
  Object.defineProperty(window,'localStorage',{value:{getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{
    data.set(key,value);port.postMessage({key,value});
  }}});
  const resume=STARTER==='draftline-resume';
  const initial=event.data.draft?`/demos/resume/edit?draft=${event.data.draft}`:'/demos/resume';
  createRoot(document.getElementById('app')!).render(resume?
    <MemoryRouter initialEntries={[initial]}><Routes><Route path="/demos/resume" element={<Home/>}/><Route path="/demos/resume/edit" element={<Studio/>}/></Routes></MemoryRouter>:
    <MemoryRouter><Demo snake={STARTER==='snake'} embedded/></MemoryRouter>);
  port.postMessage({ready:true});
});
