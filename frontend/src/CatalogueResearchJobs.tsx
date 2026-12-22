import { useCallback, useEffect, useState } from "react";
import type { AuthSession } from "./supabase";
import { enqueueCatalogueResearch, getCatalogueResearchProgress, controlCatalogueResearch } from "./supabase";

type Progress = {
  id:string; state:"running"|"paused"|"completed"; total:number; queued:number; running:number;
  succeeded:number; failed:number; skipped:number; input_tokens:number|null; output_tokens:number|null;
  estimated_cost_usd:number|null; priced_rows:number;
};

export function CatalogueResearchJobs({session,sessionId}:{session:AuthSession;sessionId:string}) {
  const [progress,setProgress]=useState<Progress|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [limit,setLimit]=useState(25);
  const refresh=useCallback(async()=>{
    const data=await getCatalogueResearchProgress(session,sessionId);
    setProgress(data as Progress|null);
  },[session,sessionId]);
  useEffect(()=>{
    let active=true;
    const load=()=>void refresh().catch(e=>{if(active)setError(e instanceof Error?e.message:"Could not load research progress");});
    load();
    const timer=window.setInterval(load,10000);
    return()=>{active=false;window.clearInterval(timer);};
  },[refresh]);
  const action=async(kind:"start"|"pause"|"resume"|"retry_failed")=>{
    setBusy(true);setError("");
    try {
      if(kind==="start")await enqueueCatalogueResearch(session,sessionId,limit);
      else if(progress)await controlCatalogueResearch(session,progress.id,kind);
      await refresh();
    } catch(e){setError(e instanceof Error?e.message:"Research request failed");}
    finally{setBusy(false);}
  };
  return <section style={{border:"1px solid #dbe4ec",borderRadius:12,padding:16,margin:"12px 0",background:"#fff"}}>
    <h3>Background catalogue research</h3>
    <p className="muted">Queued research continues after this page closes when the scheduled worker is running. Each row can be retried up to three times.</p>
    {progress&&<>
      <p><b>{progress.state}</b> · {progress.succeeded} researched · {progress.skipped} skipped · {progress.failed} failed · {progress.queued} queued · {progress.running} running</p>
      <progress value={progress.succeeded+progress.skipped+progress.failed} max={Math.max(1,progress.total)} style={{width:"100%"}} />
      <p className="muted">Tokens in/out {progress.input_tokens??"unknown"} / {progress.output_tokens??"unknown"} · Estimated model cost {progress.estimated_cost_usd===null?"unavailable":`$${Number(progress.estimated_cost_usd).toFixed(4)}`} · {progress.priced_rows} of {progress.succeeded} results priced</p>
    </>}
    {(!progress||progress.state==="completed")&&<label>Maximum rows for this run<input type="number" min={1} max={25000} value={limit} onChange={e=>setLimit(Math.max(1,Math.min(25000,Math.floor(Number(e.target.value)||1))))}/></label>}
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
      {(!progress||progress.state==="completed")&&<button className="primary-button" disabled={busy} onClick={()=>void action("start")}>Queue unresearched rows</button>}
      {progress?.state==="running"&&<button className="outline-button" disabled={busy} onClick={()=>void action("pause")}>Pause new jobs</button>}
      {progress?.state==="paused"&&<button className="primary-button" disabled={busy} onClick={()=>void action("resume")}>Resume</button>}
      {progress?.state==="completed"&&progress.failed>0&&<button className="outline-button" disabled={busy} onClick={()=>void action("retry_failed")}>Retry failed rows</button>}
    </div>
    {error&&<p className="auth-error" role="alert">{error}</p>}
  </section>;
}
