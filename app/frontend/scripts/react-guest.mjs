import React from 'react';
import Reconciler from 'react-reconciler';

// Compiled as a string, evaluated only inside QuickJS. Use guest handles exclusively.
function update(el, old, next) {
  for(const k of Object.keys({...old,...next})) {
    const value=next[k];
    if(k==='children'||old[k]===value)continue;
    if(/^on[A-Z]/.test(k)) {
      let event=k.slice(2).toLowerCase();
      if(event==='change'&&(el.tagName==='TEXTAREA'||(el.tagName==='INPUT'&&!['radio','checkbox'].includes(el.type))))event='input';
      el.callbacks??=new Map();
      if(!el.callbacks.has(event))el.addEventListener(event,e=>el.callbacks.get(event)?.(e));
      el.callbacks.set(event,value);
    } else if(k==='style') {
      for(const name of Object.keys({...old.style,...value}))el.style[name]=value?.[name]??'';
    } else if(['value','checked','disabled','hidden','className','selected'].includes(k))el[k]=value??(typeof old[k]==='boolean'?false:'');
    else if(value==null||value===false)el.removeAttribute(k);
    else el.setAttribute(k.toLowerCase(),value===true?'':value);
  }
}
const append=(p,c)=>p.appendChild(c),insert=(p,c,b)=>p.insertBefore(c,b),remove=(p,c)=>p.removeChild(c);
const noop=()=>null;
const renderer=Reconciler({
  supportsMutation:true,isPrimaryRenderer:true,getRootHostContext:noop,getChildHostContext:noop,
  getPublicInstance:x=>x,prepareForCommit:noop,resetAfterCommit:noop,preparePortalMount:noop,
  createInstance(type,props){const el=document.createElement(type);update(el,{},props);return el},
  createTextInstance:text=>document.createTextNode(text),shouldSetTextContent:()=>false,
  appendInitialChild:append,appendChild:append,appendChildToContainer:append,insertBefore:insert,insertInContainerBefore:insert,
  removeChild:remove,removeChildFromContainer:remove,clearContainer:el=>el.replaceChildren(),
  finalizeInitialChildren:()=>false,prepareUpdate:()=>true,commitUpdate:(el,payload,type,old,next)=>update(el,old,next),
  commitTextUpdate(el,old,text){el.textContent=text},detachDeletedInstance:noop,
  scheduleTimeout:setTimeout,cancelTimeout:clearTimeout,noTimeout:-1,getCurrentEventPriority:()=>1
});
globalThis.React=React;
globalThis.mount=element=>{
  const container=renderer.createContainer(document.getElementById('root'),0,null,false,null,'',e=>{throw e},null);
  renderer.updateContainer(element,container,null,null);
};
