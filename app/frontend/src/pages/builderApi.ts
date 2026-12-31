import { client } from '@/lib/api';
// 仅在当前页面内传递一次提交意图，不把生成命令写入浏览器历史。
let pendingBuild: string | undefined;
export function submittedProject(id: string) {
  pendingBuild = id;
  return `/projects/${id}/edit`;
}
export function takeSubmission(id: string) {
  if (pendingBuild !== id) return false;
  pendingBuild = undefined;
  return true;
}

export interface Repair {action:string;expected:string;actual:string;diagnostic?:string}
export interface Turn {
  repair?:Repair;
  job?:string; request:string; reply?:string; updated?:number;
  state?:'planning'|'planned'|'question'|'blocked'|'generating'|'staged'|'failed'|'saved';
  events?:string[]; error?:string; revision?:number; files?:string[];
  plan?:{overview:string; interactions:string; persistence:string; assumption:string; question:string; reason?:string; alternative?:string};
}
export interface Project {
  id:string; title:string; idea:string; revision:number;
  messages:Turn[];
  files:Record<string,string>|null;
  execution:'isolated-vm'|'pinned'|'app-sandbox';
  starter?:'calculator'|'snake'|'draftline-resume';
  values?:Record<string,string>;
  draft?:number|null;
  history?:{key:string;revision:number;title:string;framework:string}[];
  artifact?:Record<string,string>;
  records:unknown[];
}
const SESSION_KEY='draftline-runtime-session';
export function workspaceSession():string{
  let value=sessionStorage.getItem(SESSION_KEY);
  if(!value||!/^[A-Za-z0-9_-]{8,64}$/.test(value)){
    value='ws-'+crypto.randomUUID().replace(/-/g,'');
    sessionStorage.setItem(SESSION_KEY,value);
  }
  return value;
}
export interface Lease{generation:number;revision:number}
export interface RuntimeLeaseState{status:'opening'|'active'|'busy'|'expired';generation?:number;revision:number;message?:string}
export class RuntimeError extends Error{
  status?:number;
  constructor(message:string,status?:number){super(message);this.name='RuntimeError';this.status=status}
}
async function runtimeCall<T>(path:string,data:Record<string,unknown>,timeout=15000):Promise<T>{
  try{
    const response=await client.apiCall.invoke({url:`/api/v1/builder${path}`,method:'POST',data,options:{timeout}});
    return response.data as T;
  }catch(error){
    const e=error as {data?:{detail?:unknown};response?:{data?:{detail?:unknown};status?:number};message?:string;status?:number};
    const detail=e?.response?.data?.detail ?? e?.data?.detail ?? e?.message ?? 'The app runtime is unavailable.';
    const status=e?.response?.status ?? e?.status;
    throw new RuntimeError(typeof detail==='string'?detail:'The app runtime is unavailable.',status);
  }
}
export function openRuntime(id:string,revision:number):Promise<Lease>{
  return runtimeCall<Lease>(`/${id}/runtime/open`,{session:workspaceSession(),revision});
}
export function renewRuntime(id:string,generation:number):Promise<{generation:number}>{
  return runtimeCall(`/${id}/runtime/renew`,{session:workspaceSession(),generation});
}
export function closeRuntime(id:string,generation:number):void{
  // Authenticated keepalive so navigation releases the Store before the idle timeout.
  void runtimeCall(`/${id}/runtime/close`,{session:workspaceSession(),generation})
    .catch(()=>undefined);
}
export async function callAction<T=unknown>(id:string,action:string,input:Record<string,unknown>,revision:number,generation:number):Promise<{status:number;body:T}>{
  try {
    return await runtimeCall<{status:number;body:T}>(`/${id}/actions`,{action,input,revision,generation,session:workspaceSession()},30000);
  } catch (error) {
    throw error instanceof Error?error:new Error('Action unavailable');
  }
}
export async function api<T>(path:string,data?:Record<string,unknown>):Promise<T>{
  try {
    const response=await client.apiCall.invoke({url:'/api/v1/builder'+path,method:data?'POST':'GET',data,options:{timeout:225000}});
    return response.data as T;
  } catch (error) {
    const e=error as {data?:{detail?:unknown};response?:{data?:{detail?:unknown};status?:number};message?:string;status?:number};
    const detail=e?.response?.data?.detail ?? e?.data?.detail ?? e?.message;
    const phase=!path ? (data?'创建项目（尚未调用 AI）':'读取项目列表') : path.endsWith('/generate')?'生成或保存应用':path.endsWith('/records')?'保存记录':'加载项目';
    const code=typeof detail==='string' ? detail.match(/\[[A-Z_]+-[a-f0-9]{12}\]/)?.[0] : undefined;
    const status=e?.response?.status ?? e?.status;
    console.warn('Draftline',phase,status ?? '请求失败',code ?? '');
    if(path.endsWith('/records'))throw new Error(status===422?'validation':status===409?(typeof detail==='string'&&detail.includes('Record changed')?'version':'revision'):status===404?'version':'unavailable');
    if(code && typeof detail==='string') throw new Error(`${phase}：${detail}`);
    if(status===500 || (typeof detail==='string' && /internal server error/i.test(detail))) {
      throw new Error(`${phase}失败（服务器错误 500）。请稍后重试。`);
    }
    throw error;
  }
}
