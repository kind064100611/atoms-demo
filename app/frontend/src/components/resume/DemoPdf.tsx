import { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { client } from '@/lib/api';
import { errorDetail } from '@/lib/resume/api';
import { Layout, LAYOUT_LABELS } from '@/lib/resume/types';

const sessionKey='draftline:pdf-browser';
const notice='draftline:pdf-count-changed';
async function browserSession():Promise<string>{
  const get=async()=>{
    const existing=localStorage.getItem(sessionKey);
    if(existing)return existing;
    const response=await client.apiCall.invoke({url:'/api/v1/resume/demo/session',method:'POST',data:{}});
    const token=response.data?.browser;
    if(typeof token!=='string'||token.length<16)throw Error('Browser authorization unavailable.');
    localStorage.setItem(sessionKey,token);
    return token;
  };
  if(navigator.locks)return navigator.locks.request(sessionKey,get);
  return get();
}
interface Props {
  draftId:number; token:string; layouts:Layout[]; layout:Layout;
  choose:(layout:Layout)=>void; save:()=>Promise<void>; download:(blob:Blob,layout:Layout)=>void;
}
export default function DemoPdf({draftId,token,layouts,layout,choose,save,download}:Props){
  const [remaining,count]=useState<number|null>(null);
  const [error,fail]=useState('');
  const [busy,setBusy]=useState(false);
  const refresh=useCallback(async()=>{
    try{
      const browser=await browserSession();
      const res=await client.apiCall.invoke({url:'/api/v1/resume/demo/allowance',method:'POST',data:{browser,draft_id:draftId,access_token:token}});
      const n=res.data?.remaining;
      if(!Number.isInteger(n)||n<0||n>10)throw Error('Could not verify the free allowance.');
      count(n);
    }catch(e){count(null);fail(errorDetail(e,'Could not authorize free downloads.'))}
  },[draftId,token]);
  useEffect(()=>{
    void refresh();const sync=(event:StorageEvent)=>{if(event.key===notice)void refresh()};
    window.addEventListener('storage',sync);window.addEventListener('focus',refresh);
    return ()=>{window.removeEventListener('storage',sync);window.removeEventListener('focus',refresh)};
  },[refresh]);
  async function exportNow(){
    if(!remaining||busy)return;
    setBusy(true);fail('');
    try{
      const browser=await browserSession();
      await save();
      const export_id=crypto.randomUUID();
      const res=await client.apiCall.invoke({url:'/api/v1/resume/demo/export',method:'POST',data:{browser,export_id,draft_id:draftId,access_token:token,layout},options:{timeout:60000,responseType:'blob'}});
      const pdf=res.data instanceof Blob?res.data:new Blob([res.data],{type:'application/pdf'});
      if(await pdf.slice(0,5).text()!=='%PDF-')throw Error('The server did not return a PDF.');
      download(pdf,layout);count(remaining-1);localStorage.setItem(notice,export_id);
    }catch(e){
      const err=e as {response?:{data?:unknown};data?:unknown};
      const raw=err.response?.data??err.data;
      let detail=errorDetail(e,'Could not save or export. Please retry.');
      if(raw instanceof Blob){try{detail=JSON.parse(await raw.text()).detail||detail}catch{detail='Could not export this layout. Please retry.'}}
      fail(detail);
    }finally{await refresh();setBusy(false)}
  }
  return <section className="card-paper p-5"><h2 className="font-display text-xl">One-page PDF</h2>
    <p className="my-3 text-sm" aria-live="polite">{remaining===null?error?'Authorization unavailable':'Checking allowance…':`${remaining} of 10 free downloads left in this browser`}</p>
    <div className="mb-4 flex flex-wrap gap-1" role="group" aria-label="PDF layout">{layouts.map(l=><button key={l} disabled={busy} className={'chip !min-h-9 !text-xs '+(layout===l?'chip-active':'')} aria-pressed={l===layout} onClick={()=>choose(l)}>{LAYOUT_LABELS[l]}</button>)}</div>
    <button className="btn-primary w-full disabled:opacity-60" disabled={!remaining||busy} onClick={exportNow}><Download size={16}/>{busy?'Saving and exporting…':'Download PDF'}</button>
    {remaining===0&&<p className="mt-3 text-sm">No free downloads left. You can still edit your draft.</p>}
    {error&&<p className="mt-3 text-sm text-red-800" role="alert">{error} {remaining===null&&<button className="underline" onClick={()=>{fail('');void refresh()}}>Retry authorization</button>}</p>}
  </section>;
}
