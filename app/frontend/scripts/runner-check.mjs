import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseHTML} from 'linkedom';
import {runInThisContext} from 'node:vm';
const dom=parseHTML('<html><head></head><body></body></html>');
Object.assign(globalThis,{window:dom.window,document:dom.document,parent:{},CSS:{escape:String},MutationObserver:dom.window.MutationObserver});
const events=[];
const port={postMessage:msg=>events.push(msg)};
const files={
  'index.html':'<html><head></head><body><div id="board"></div><button>保存</button></body></html>',
  'styles.css':'#board{display:grid}',
  'app.js':`const board=document.getElementById('board');
    const tile=document.createElement('div');tile.className='tile';board.appendChild(tile);
    tile.textContent='2';
    document.addEventListener('keydown',e=>{if(e.key==='ArrowRight')tile.textContent='4'});
    board.addEventListener('touchend',e=>{if(e.changedTouches[0].clientX===82)tile.classList.add('moved')});
    document.querySelector('button').onclick=async()=>{const rows=await draftline.create({value:tile.textContent});tile.textContent=rows[0].values.value};
    if([typeof fetch,typeof XMLHttpRequest,typeof WebSocket,typeof parent,typeof navigator,typeof location,typeof Worker,typeof postMessage,typeof process].some(t=>t!=='undefined'))throw Error('Unexpected capability');`
};
// Only trusted build output and this synthetic fixture are used. No user code.
runInThisContext(readFileSync('src/pages/runtime.txt','utf8'));
const dispatch=(target,type,props)=>target.dispatchEvent(Object.assign(new dom.window.Event(type),props));
dispatch(window,'message',{source:parent,ports:[port],data:{files,records:[]}});
for(let i=0;i<100&&!events.length;i++)await new Promise(resolve=>setTimeout(resolve,15));
assert.deepEqual(events.shift(),{type:'ready'});
const tile=document.querySelector('.tile');assert.equal(tile.textContent,'2');
dispatch(document,'keydown',{key:'ArrowRight'});assert.equal(tile.textContent,'4');
dispatch(document.querySelector('#board'),'touchend',{changedTouches:[{clientX:82}]});assert(tile.classList.contains('moved'));
document.querySelector('button').click();assert.equal(events.shift().operation.values.value,'4');
port.onmessage({data:{rows:[{values:{value:'8'}}]}});assert.equal(tile.textContent,'8');
console.log('离线包通过：虚拟机能力清单、棋盘渲染、方向键、触控、记录消息往返');
