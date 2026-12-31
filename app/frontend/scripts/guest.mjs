// This self-contained function runs inside QuickJS, not in the browser global.
export function install(host,records,sandbox){
  const rpc=(...args)=>{const res=JSON.parse(host(JSON.stringify(args)));if(res.error)throw Error('Unsupported operation');return res.value};
  const root=globalThis, cache=new Map(), handlers=new Map(), queue=new Map(), pending=new Map();
  let seq=0;
  const css=k=>String(k).replace(/[A-Z]/g,c=>'-'+c.toLowerCase());
  const lookup=n=>n==null?null:n===0?root:cache.get(n)||new Element(n);
  function on(el,type,fn,options){
    if(typeof fn!=='function')return;
    const number=++seq;
    handlers.set(number,{el,type,fn,once:!!options?.once});
    if(type!=='DOMContentLoaded'&&type!=='load')rpc('listen',el._id,type,number);
  }
  function off(el,type,fn){for(const [i,h] of handlers)if(el===h.el&&type===h.type&&fn===h.fn)handlers.delete(i)}
  class Element {
    constructor(n){
      cache.set(n,this);this._id=n;
      this.style=new Proxy({setProperty:(k,v)=>rpc('style',n,k,v),getPropertyValue:k=>rpc('readStyle',n,k),removeProperty:k=>rpc('style',n,k,'')},{get:(o,k)=>o[k]||rpc('readStyle',n,css(k)),set:(_,k,v)=>{rpc('style',n,css(k),v);return true}});
      this.dataset=new Proxy({},{get:(_,k)=>this.getAttribute('data-'+css(k))??undefined,set:(_,k,v)=>{this.setAttribute('data-'+css(k),v);return true}});
      const names=()=>new Set((this.className||'').split(/\s+/).filter(Boolean));
      const update=(op,keys)=>{const list=names();keys.forEach(k=>list[op](k));this.className=[...list].join(' ')};
      this.classList={add:(...ks)=>update('add',ks),remove:(...ks)=>update('delete',ks),contains:k=>names().has(k),toggle:(k,force)=>{const use=force??!names().has(k);update(use?'add':'delete',[k]);return use}};
    }
    addEventListener(t,f,o){on(this,t,f,o)}
    removeEventListener(t,f){off(this,t,f)}
    querySelectorAll(s){return rpc('query',this._id,s).map(lookup)}
    querySelector(s){return this.querySelectorAll(s)[0]||null}
    getElementsByClassName(s){return this.querySelectorAll('.'+s)}
    getElementsByTagName(s){return this.querySelectorAll(s)}
    appendChild(child){rpc('append',this._id,child._id);return child}
    append(...items){items.forEach(item=>this.appendChild(item instanceof Element?item:document.createTextNode(String(item))))}
    insertBefore(child,before){rpc('insert',this._id,child._id,before._id)}
    prepend(child){rpc('prepend',this._id,child._id)}
    removeChild(child){rpc('removeChild',this._id,child._id);return child}
    replaceChildren(...items){this.innerHTML='';this.append(...items)}
    remove(){rpc('remove',this._id)}
    setAttribute(k,v){rpc('attr',this._id,k,String(v))}
    getAttribute(k){return rpc('getAttr',this._id,k)}
    removeAttribute(k){rpc('removeAttr',this._id,k)}
    hasAttribute(k){return this.getAttribute(k)!=null}
    get innerHTML(){return rpc('readHtml',this._id)}
    set innerHTML(v){rpc('html',this._id,String(v))}
    get children(){return rpc('children',this._id).map(lookup)}
    get firstChild(){return this.children[0]||null}
    get lastChild(){return this.children.at(-1)||null}
    get parentElement(){return lookup(rpc('parent',this._id))}
    get parentNode(){return this.parentElement}
    closest(s){return lookup(rpc('closest',this._id,s))}
    getBoundingClientRect(){return rpc('rect',this._id)}
    focus(){rpc('focus',this._id)}
    getContext(type){if(type!=='2d')return null;const n=this._id;return new Proxy({canvas:this,measureText:t=>({width:String(t).length*9})},{get:(o,k)=>o[k]||((...a)=>rpc('draw',n,k,a)),set:(o,k,v)=>{rpc('paint',n,k,v);o[k]=v;return true}})}
  }
  for(const k of 'id className textContent innerText value checked selected disabled hidden width height scrollTop scrollLeft clientWidth clientHeight offsetWidth offsetHeight scrollHeight scrollWidth tagName type name placeholder tabIndex'.split(' '))Object.defineProperty(Element.prototype,k,{get(){return rpc('get',this._id,k)},set(v){rpc('set',this._id,k,v)}});
  for(const target of [Element.prototype,root])for(const t of 'click change input submit load keydown keyup touchstart touchend touchmove pointerdown pointerup resize'.split(' '))Object.defineProperty(target,'on'+t,{get(){return this['_on'+t]},set(fn){off(this,t,this['_on'+t]);this['_on'+t]=fn;on(this,t,fn)}});
  const document=lookup(1);
  Object.assign(document,{body:lookup(2),documentElement:lookup(3),readyState:'complete',createElement:k=>lookup(rpc('create',0,String(k).toLowerCase())),createTextNode:k=>lookup(rpc('text',0,k)),createDocumentFragment:()=>document.createElement('div'),getElementById:k=>lookup(rpc('byId',1,String(k)))});
  function schedule(fn,ms,repeat,frame,args){const i=++seq;queue.set(i,{fn,ms,repeat,frame,args});rpc('timer',i,ms);return i}
  function cancel(i){queue.delete(i);rpc('cancel',i)}
  let tail=Promise.resolve();
  function data(op,id,version,values){
    rpc('mutation');
    const send=()=>new Promise((resolve,reject)=>{const i=++seq;pending.set(i,{resolve,reject});rpc('data',i,{op,id,version,values})});
    const result=tail.then(send);tail=result.catch(()=>{});return result;
  }
  const memory=new Map();
  const [innerWidth,innerHeight]=rpc('size');
  function call(action,input){
    return new Promise((resolve,reject)=>{
      const i=++seq;pending.set(i,{resolve,reject,kind:'call'});
      try{rpc('call',i,String(action),input&&typeof input==='object'?input:{})}catch(e){pending.delete(i);reject(e)}
    });
  }
  const appApi=sandbox?{call}:{call:()=>Promise.reject(Error('Backend actions are unavailable for this preview.'))};
  Object.assign(root,{window:root,self:root,_id:0,innerWidth,innerHeight,devicePixelRatio:1,document,HTMLElement:Element,
    addEventListener:(...args)=>on(root,...args),removeEventListener:(...args)=>off(root,...args),
    setTimeout:(fn,ms,...args)=>schedule(fn,ms,false,false,args),setInterval:(fn,ms,...args)=>schedule(fn,ms,true,false,args),requestAnimationFrame:fn=>schedule(fn,16,false,true,[]),clearTimeout:cancel,clearInterval:cancel,cancelAnimationFrame:cancel,
    console:{log(){},warn(){},error(){}},performance:{now:()=>Date.now()},
    localStorage:{getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,String(v)),removeItem:k=>memory.delete(k),clear:()=>memory.clear()},
    draftline:{list:async()=>JSON.parse(JSON.stringify(records)),create:v=>data('create','',0,v),update:(id,version,v)=>data('update',id,version,v),delete:(id,version)=>data('delete',id,version,{})},
    appApi,
    __deliver:([type,i,p])=>{
      if(type==='ready'){for(const h of [...handlers.values()])if(['DOMContentLoaded','load'].includes(h.type))h.fn.call(h.el,{type:h.type,target:h.el});return}
      if(type==='event'){const h=handlers.get(i);if(h){if(h.once)handlers.delete(i);h.fn.call(h.el,{...p,target:lookup(p.target),currentTarget:h.el,preventDefault(){rpc('prevent')},stopPropagation(){}})}return}
      if(type==='tick'){const task=queue.get(i);if(!task)return;if(!task.repeat)queue.delete(i);task.fn(...(task.frame?[Date.now()]:task.args));if(task.repeat&&queue.has(i))rpc('timer',i,task.ms);return}
      if(type==='reply'){const job=pending.get(i);if(!job)return;pending.delete(i);if(p.error)job.reject(Error(p.error));else if(job.kind==='call')job.resolve(p.result);else{records=p.rows;job.resolve(records)}}
    }
  });
  delete root.__host;
}
