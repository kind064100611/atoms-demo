import {parse, parseFragment} from 'parse5';
import {newQuickJSWASMModuleFromVariant} from 'quickjs-emscripten-core';
import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import {install} from './guest.mjs';

// No model source is evaluated by the host. Only JSON primitives cross the VM boundary.
const tags = new Set('main section header footer nav aside article div span strong em small b i p pre code h1 h2 h3 h4 h5 h6 hr br label button input textarea select option output ul ol li table tr td th thead tbody tfoot form fieldset legend progress canvas time details summary sub sup'.split(' '));
const attrs = /^(id|class|role|title|name|value|placeholder|maxlength|type|step|min|max|disabled|checked|selected|required|tabindex|width|height|hidden|rows|cols|autocomplete|readonly|data-[a-z0-9-]+|aria-[a-z-]+)$/;
const props = new Set('id className textContent innerText value checked selected disabled hidden width height scrollTop scrollLeft clientWidth clientHeight offsetWidth offsetHeight scrollHeight scrollWidth tagName type name placeholder tabIndex'.split(' '));
const events = new Set('click dblclick input change submit keydown keyup keypress touchstart touchmove touchend touchcancel pointerdown pointermove pointerup mousedown mousemove mouseup mouseleave focus blur resize'.split(' '));
const draw = new Set('fillRect strokeRect clearRect fillText strokeText beginPath closePath fill stroke arc rect roundRect moveTo lineTo quadraticCurveTo bezierCurveTo translate rotate scale save restore setTransform resetTransform ellipse'.split(' '));
const paint = new Set('fillStyle strokeStyle font textAlign textBaseline lineWidth lineCap lineJoin globalAlpha shadowBlur shadowColor shadowOffsetX shadowOffsetY'.split(' '));
const safeCSS = value => !/url\s*\(|@import|image-set\s*\(|@font-face|\\/i.test(value);

export async function run(files, records, port, sandbox) {
  const engine = await newQuickJSWASMModuleFromVariant(variant);
  const vm = engine.newContext();
  vm.runtime.setMemoryLimit(32*1024*1024);
  vm.runtime.setMaxStackSize(512*1024);
  let deadline=0, stopped=false, calls=0, pending=null;
  vm.runtime.setInterruptHandler(()=>performance.now()>deadline);
  const nodes=new Map([[0,window],[1,document],[2,document.body],[3,document.documentElement]]);
  const handles=new WeakMap(Array.from(nodes,([k,v])=>[v,k]));
  const timers=new Map();
  function id(node){
    if(!node)return null;
    if(!handles.has(node)){
      if(nodes.size>=30000)throw Error('页面元素过多，请重新打开预览');
      handles.set(node,nodes.size);nodes.set(nodes.size,node);
    }
    return handles.get(node);
  }
  function attribute(node,key,value){
    if(typeof key!=='string'||!attrs.test(key))return;
    if(key==='type'&& !/^(text|number|date|button|submit|checkbox|radio|range|color|search|time|email|reset|password)$/.test(value))return;
    if(['height','width'].includes(key)&&(!Number.isFinite(+value)||+value>2048||+value<0))return;
    node.setAttribute(key,String(value));
  }
  function build(root,entries,depth=0){
    if(depth>60)throw Error('页面嵌套过深');
    for(const item of entries){
      if(item.nodeName==='#text'){root.appendChild(document.createTextNode(item.value));continue}
      if(!tags.has(item.tagName))continue;
      const el=document.createElement(item.tagName);
      for(const {name,value} of item.attrs){
        if(name==='style'&&safeCSS(value))el.style.cssText=value;
        else attribute(el,name,value);
      }
      build(el,item.childNodes,depth+1);root.appendChild(el);
    }
  }
  const root=parse(files['index.html']).childNodes.find(n=>n.tagName==='html');
  const body=root?.childNodes.find(n=>n.tagName==='body');
  if(!body||!safeCSS(files['styles.css']))throw Error('当前样式或 HTML 不符合离线预览要求');
  const style=document.createElement('style');style.textContent=files['styles.css'];document.head.appendChild(style);
  for(const {name,value} of body.attrs)attribute(document.body,name,value);
  build(document.body,body.childNodes);
  document.addEventListener('submit',e=>e.preventDefault(),true);
  for(const type of ['click','keydown'])document.addEventListener(type,e=>{
    if(type==='keydown'&&e.key!=='Enter')return;
    const target=e.target.closest?.('button,input');
    if(target&&e.isTrusted)port.postMessage({type:'action',action:type==='keydown'?'Enter':target.type==='submit'?'Submit':'Click'});
  },true);
  // Cancel native submission. Wait for guest click/key handlers, including delegated ones.
  const cancelled=new WeakSet();
  let currentEvent;
  function controlledSubmit(e){
    const enter=e.type==='keydown';
    const control=e.target.closest?.('input,button');
    const form=control?.form;
    if(!form||control.matches(':disabled'))return;
    let submitter=control;
    if(enter){
      if(e.key!=='Enter'||e.isComposing||e.repeat||control.tagName!=='INPUT'||!['text','email','search','number','password','date','time'].includes(control.type))return;
      submitter=Array.from(form.elements).find(node=>node.type==='submit');
      if(submitter?.matches(':disabled')||(!submitter&&form.querySelectorAll('input:not([type=checkbox]):not([type=radio])').length>1))return;
    }else if(control.type!=='submit')return;
    e.preventDefault();
    // A browser may run microtasks between native listeners, so use the next task.
    setTimeout(()=>{
      if(stopped||cancelled.has(e)||!form.isConnected||!form.checkValidity())return;
      if(enter&&submitter){submitter.click();return}
      form.dispatchEvent(new SubmitEvent('submit',{bubbles:true,cancelable:true,submitter:submitter||null}));
    },0);
  }
  document.addEventListener('click',controlledSubmit,true);
  document.addEventListener('keydown',controlledSubmit,true);
  document.addEventListener('click',e=>{if(e.target.closest('button,input')===null)window.focus()});
  // 浏览器事件必须等当前虚拟机调用结束后再分发。
  let executing=false;
  function stop(message, code){
    if(stopped)return;
    stopped=true;timers.forEach(clearTimeout);timers.clear();
    port.postMessage({type:'error',message:String(message).slice(0,200),code});
  }
  function execute(source){
    if(stopped)return;
    if(executing){queueMicrotask(()=>execute(source));return}
    executing=true;
    deadline=performance.now()+350;calls=0;
    try{
      const result=vm.evalCode(source,'preview.js',{type:'global'});
      if(result.error){result.error.dispose();throw Error('脚本运行失败，可能使用了未支持的浏览器接口或超出时间限制。')}
      result.value.dispose();
      const jobs=vm.runtime.executePendingJobs(128);
      if(jobs.error){jobs.error.dispose();throw Error('异步任务执行失败')}
    }catch(e){stop(e.message)}finally{executing=false}
  }
  function emit(...data){execute(`__deliver(${JSON.stringify(data)})`)}
  function listen(node,type,number){
    if(!events.has(type))return;
    node.addEventListener(type,e=>{
      if(stopped)return;
      const touches=list=>Array.from(list||[]).slice(0,5).map(t=>({clientX:t.clientX,clientY:t.clientY,pageX:t.pageX,pageY:t.pageY}));
      if((type==='keydown'&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' '].includes(e.key)&&!['INPUT','TEXTAREA'].includes(e.target.tagName))||type==='touchmove')e.preventDefault();
      currentEvent=e;
      emit('event',number,{type,key:e.key,code:e.code,keyCode:e.keyCode,which:e.which,shiftKey:e.shiftKey,clientX:e.clientX,clientY:e.clientY,offsetX:e.offsetX,offsetY:e.offsetY,target:id(e.target),touches:touches(e.touches),changedTouches:touches(e.changedTouches)});
      currentEvent=undefined;
    },{passive:false});
  }
  function rpc([op,n,k,v]){
    const el=nodes.get(n);
    const element=el?.nodeType===1;
    if(++calls>15000)throw Error('操作次数超限');
    if(op==='timer'&&timers.size<128){timers.set(n,setTimeout(()=>{timers.delete(n);emit('tick',n,performance.now())},Math.max(12,Number(k)||0)));return}
    if(op==='cancel'){clearTimeout(timers.get(n));timers.delete(n);return}
    if(op==='mutation'){if(currentEvent)cancelled.add(currentEvent);return}
    if(op==='prevent'){if(currentEvent){cancelled.add(currentEvent);currentEvent.preventDefault()}return}
    if(op==='set'&&el?.nodeType===3&&k==='textContent'){el.textContent=String(v);return}
    if(op==='insert'&&element&&tags.has(el.localName)){
      const child=nodes.get(k),before=nodes.get(v);
      if(before?.parentNode===el&&(child?.nodeType===3||tags.has(child?.localName)))el.insertBefore(child,before);
      return;
    }
    if(op==='data'){
      if(currentEvent)cancelled.add(currentEvent);
      if(pending!==null)throw Error('Wait for the previous save.');
      pending=n;port.postMessage({type:'data',operation:k});return;
    }
    if(op==='call'){
      if(currentEvent)cancelled.add(currentEvent);
      if(pending!==null)throw Error('Wait for the previous action.');
      pending=n;port.postMessage({type:'call',id:n,action:String(k).slice(0,48),input:v&&typeof v==='object'?v:{}});return;
    }
    if(op==='create'&&tags.has(k))return id(document.createElement(k));
    if(op==='text')return id(document.createTextNode(String(k)));
    if(op==='size')return [window.innerWidth,window.innerHeight];
    if(!el)throw Error('元素不存在');
    if(op==='listen'){listen(el,k,v);return}
    if(op==='query'&&(element||n===1))return Array.from(el.querySelectorAll(String(k))).filter(x=>tags.has(x.localName)||x===document.body).map(id);
    if(op==='byId')return id(document.body.querySelector('#'+CSS.escape(String(k))));
    if(op==='parent')return id(el.parentElement);
    if(op==='get'&&props.has(k)&&el.nodeType)return el[k];
    if(!element||(!tags.has(el.localName)&&el!==document.body&&el!==document.documentElement))return;
    switch(op){
      case 'set':
        if(['width','height','type'].includes(k))attribute(el,k,v);
        else if(props.has(k)&&!k.startsWith('offset')&&!k.startsWith('client')&&k!=='tagName')el[k]=v;
        break;
      case 'attr':attribute(el,k,v);break;
      case 'getAttr':return attrs.test(k)?el.getAttribute(k):null;
      case 'removeAttr':if(attrs.test(k))el.removeAttribute(k);break;
      case 'html':if(String(k).length>100000)throw Error('内容过长');el.replaceChildren();build(el,parseFragment(String(k)).childNodes);break;
      case 'readHtml':return el.innerHTML;
      case 'append':case 'removeChild':case 'prepend':{
        const child=nodes.get(k);if(child&&(child.nodeType===3||tags.has(child.localName)))el[op](child);break;
      }
      case 'remove':if(n>3)el.remove();break;
      case 'children':return Array.from(el.children).map(id);
      case 'style':if(typeof k==='string'&&/^[-a-zA-Z0-9]+$/.test(k)&&safeCSS(String(v)))el.style.setProperty(k,String(v));break;
      case 'readStyle':return el.style.getPropertyValue(k);
      case 'rect':return el.getBoundingClientRect().toJSON();
      case 'closest':return id(el.closest(String(k)));
      case 'focus':el.focus();break;
      case 'paint':if(el.localName==='canvas'&&paint.has(k))el.getContext('2d')[k]=v;break;
      case 'draw':if(el.localName==='canvas'&&draw.has(k)&&Array.isArray(v)&&v.length<=8)el.getContext('2d')[k](...v);break;
    }
  }
  const host=vm.newFunction('__host',arg=>{
    try{
      const raw=vm.getString(arg);if(raw.length>120000)throw Error();
      return vm.newString(JSON.stringify({value:rpc(JSON.parse(raw))}));
    }catch{return vm.newString('{"error":true}')}
  });
  vm.setProp(vm.global,'__host',host);host.dispose();
  port.onmessage=({data})=>{
    if(pending===null)return;
    const current=pending;pending=null;
    const observer=new MutationObserver(()=>{});
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,characterData:true});
    emit('reply',current,data);
    const rendered=observer.takeRecords().length>0;
    observer.disconnect();
    if(!data.error&&!stopped)port.postMessage({type:'render',rendered});
  };
  execute(`(${install.toString()})(__host,${JSON.stringify(records)},${sandbox?'true':'false'})`);
  execute(`if ([typeof fetch,typeof XMLHttpRequest,typeof WebSocket,typeof parent,typeof top,typeof navigator,typeof location,typeof Worker,typeof postMessage,typeof process,typeof require,typeof __host,typeof WebTransport,typeof RTCPeerConnection].some(t=>t!=='undefined'))throw Error('Unexpected capability')`);
  if(stopped)return;
  const reactRoot=files.framework==='react'?document.getElementById('root'):null;
  if(files.framework==='react'){
    if(!reactRoot)return stop('React requires a #root container.','react-root');
    // Static markup must not count as output committed by the renderer.
    reactRoot.replaceChildren();
    execute(REACT_SOURCE);
  }
  execute(files['app.js']);emit('ready');
  if(stopped)return;
  if(!reactRoot){port.postMessage({type:'ready'});return}
  // React may render a null first pass, so wait briefly for visible output.
  // Layout comes from the probe's offscreen viewport or the visible preview.
  function laidOut(el){
    for(let n=el;n&&n.nodeType===1;n=n.parentElement){
      if(n.hidden)return false;
      const css=getComputedStyle(n);
      if(css.display==='none'||css.visibility==='hidden'||css.visibility==='collapse'||css.contentVisibility==='hidden')return false;
      if(parseFloat(css.opacity)===0)return false;
    }
    const box=el.getBoundingClientRect();
    return box.width>0&&box.height>0&&el.getClientRects().length>0;
  }
  function painted(el){
    const css=getComputedStyle(el);
    const bg=css.backgroundColor||'';
    if(bg&&bg!=='transparent'){
      const m=bg.match(/rgba?\(([^)]+)\)/);
      if(!m)return true;
      const p=m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
      if(p.length<4||p[3]>0)return true;
    }
    if(css.backgroundImage&&css.backgroundImage!=='none')return true;
    if(['Top','Right','Bottom','Left'].some(side=>parseFloat(css['border'+side+'Width'])>0))return true;
    if(css.boxShadow&&css.boxShadow!=='none')return true;
    return Boolean(el.ownerSVGElement)||/^(?:SVG|IMG|CANVAS|INPUT|TEXTAREA|SELECT|BUTTON|VIDEO|PICTURE|PROGRESS|METER|IFRAME|OBJECT)$/.test(el.tagName);
  }
  function hasVisible(node){
    if(node.nodeType===3){
      if(!node.textContent.trim())return false;
      const parent=node.parentElement;
      return Boolean(parent)&&laidOut(parent);
    }
    if(node.nodeType!==1||!laidOut(node))return false;
    if(painted(node))return true;
    return Array.from(node.childNodes).some(hasVisible);
  }
  const until=performance.now()+3000;
  function checkMount(){
    if(stopped)return;
    if(reactRoot.isConnected&&hasVisible(reactRoot)){
      port.postMessage({type:'ready',mounted:true});return;
    }
    if(performance.now()>=until){
      const committed=reactRoot.childNodes.length>0||Boolean(reactRoot.textContent.trim());
      stop(committed?'React mounted content is hidden or not visibly rendered in #root.':'React rendered no visible content in #root.',
           committed?'react-hidden':'react-empty');
      return;
    }
    setTimeout(checkMount,50);
  }
  checkMount();
}

window.addEventListener('message',event=>{
  if(event.source!==parent||!event.ports[0])return;
  const port=event.ports[0];
  run(event.data.files,event.data.records,port,!!event.data.sandbox).catch(()=>port.postMessage({type:'error',message:'离线预览环境无法启动，已停止执行。'}));
},{once:true});
