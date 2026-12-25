import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { client } from '@/lib/api';
import { errorDetail } from '@/lib/resume/api';
import { Layout, LAYOUT_LABELS } from '@/lib/resume/types';

interface Props {
  draftId:number; token:string; layout:Layout;
  save:()=>Promise<void>; download:(blob:Blob,layout:Layout)=>void;
}
export default function DemoPdf({draftId,token,layout,save,download}:Props){
  const [error,fail]=useState('');
  const [busy,setBusy]=useState(false);
  async function exportNow(){
    if(busy)return;
    setBusy(true);fail('');
    try{
      await save();
      const res=await client.apiCall.invoke({url:'/api/v1/resume/demo/export',method:'POST',data:{draft_id:draftId,access_token:token,layout},options:{timeout:60000,responseType:'blob'}});
      const pdf=res.data instanceof Blob?res.data:new Blob([res.data],{type:'application/pdf'});
      if(await pdf.slice(0,5).text()!=='%PDF-')throw Error('The server did not return a PDF. Please retry.');
      download(pdf,layout);
    }catch(e){
      const err=e as {response?:{data?:unknown};data?:unknown};
      const raw=err.response?.data??err.data;
      let detail=errorDetail(e,'Could not save or export. Please retry.');
      if(raw instanceof Blob){try{detail=JSON.parse(await raw.text()).detail||detail}catch{detail='Could not export this layout. Please retry.'}}
      fail(typeof detail==='string'?detail:'Check the draft and retry.');
    }finally{setBusy(false)}
  }
  return <>
    <button type="button" aria-label={`Download ${LAYOUT_LABELS[layout]} PDF`} aria-busy={busy} disabled={busy} onClick={exportNow}
      className="card-export absolute right-0 top-0 z-10 inline-flex min-h-9 items-center gap-1.5 rounded-full bg-slate-900 px-3 text-sm font-semibold text-white shadow-sm transition-opacity focus-visible:ring-2 focus-visible:ring-blue-600">
      {busy?<Loader2 className="animate-spin" size={15}/>:<Download size={15}/>}{busy?'Exporting…':'Download'}
    </button>
    {error&&<p className="mb-2 text-sm text-red-800" role="alert">{error}</p>}
  </>;
}
