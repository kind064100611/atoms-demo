let bridge:MessagePort;
let active:number|null=null;
let serial=0;
const pending=new Map<number,{resolve:(result:unknown)=>void;reject:(error:Error)=>void}>();
export function connect(port:MessagePort,draft:number|null){
  active=draft;bridge=port;
  port.onmessage=({data})=>{
    const task=pending.get(data.id);if(!task)return;
    pending.delete(data.id);
    if(data.error)task.reject(new Error(data.error));else task.resolve({data:data.result});
  };
}
export const demoDraftId=()=>active;
export const saveActiveDraft=(id:number)=>{active=id};
export const clearActiveDraft=()=>{active=null};
export const readActiveDraft=(id:number)=>id===active?'project':null;
export const client={apiCall:{invoke({url,method,data}:{url:string;method:string;data:Record<string,unknown>}){
  const action=({'demo/build':'build','demo/export':'export','draft/delete':'delete',answer:'answer',draft:method==='PUT'?'save':'load'} as Record<string,string>)[url.replace('/api/v1/resume/','')];
  if(!action)throw Error('Not available in a starter.');
  const id=++serial;
  const payload={...data};delete payload.access_token;
  return new Promise((resolve,reject)=>{pending.set(id,{resolve,reject});bridge.postMessage({id,action,payload})});
}}};
