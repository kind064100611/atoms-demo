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

export interface Project {
  id:string; title:string; idea:string; revision:number;
  messages:{request:string;reply:string}[];
  definition:Record<string,unknown>|null;
  records:unknown[];
}
export async function api<T>(path:string,data?:Record<string,unknown>):Promise<T>{
  const response=await client.apiCall.invoke({url:'/api/v1/builder'+path,method:data?'POST':'GET',data});
  return response.data as T;
}
