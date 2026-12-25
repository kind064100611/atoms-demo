import { client } from '@/lib/api';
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
