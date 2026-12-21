import { useEffect, useMemo, useState } from "react";
import type { AuthSession } from "./supabase";
import { getCatalogueAIResearchHistory, searchDistributorCatalogueMasterProducts } from "./supabase";

type BatchResult = { rowId:string; rowNumber:number; productName:string; companyName:string; status:string; confidence:number; canonicalName:string; reasons:string[]; sources:any[]; candidateCount:number; researchRunId?:string; researchedAt?:string; error?:string };
const API_URL="https://kbpxncgwevpyynyfqaxo.supabase.co/functions/v1/catalogue-ai-research";
const PUBLIC_API_KEY="sb_publishable_1XroH7k81CLV3ysQ-gpYvw_nmUWs3AC";

export function CatalogueAIBatchResearch({session,rows,isAdmin}:{session:AuthSession;rows:any[];isAdmin:boolean}){
  const [busy,setBusy]=useState(false);
  const [results,setResults]=useState<BatchResult[]>([]);
  const [error,setError]=useState("");
  useEffect(()=>{
    let live=true;
    const load=async()=>{
      try{
        const history=await getCatalogueAIResearchHistory(session,rows.map(row=>String(row.id)));
        if(!live)return;
        const byId=new Map<string,BatchResult>();
        for(const item of history||[]){
          if(byId.has(item.import_row_id))continue;
          const resolution=item.resolution||{};
          const sourceList=Array.isArray(item.sources)?item.sources:[];
          byId.set(item.import_row_id,{
            rowId:item.import_row_id,rowNumber:Number(rows.find(row=>String(row.id)===item.import_row_id)?.row_number||0),
            productName:String(rows.find(row=>String(row.id)===item.import_row_id)?.product_name||""),
            companyName:String(rows.find(row=>String(row.id)===item.import_row_id)?.company_name||""),
            status:String(resolution.match_status||"REVIEW_REQUIRED"),confidence:Number(resolution.confidence||0),
            canonicalName:String(resolution.canonical_product_name||""),
            reasons:Array.isArray(resolution.mismatch_reasons)?resolution.mismatch_reasons:[],
            sources:sourceList,candidateCount:0,researchRunId:String(item.id),researchedAt:String(item.created_at)
          });
        }
        setResults([...byId.values()]);
      }catch(e){if(live)setError(e instanceof Error?e.message:"Could not load saved research history.");}
    };
    if(isAdmin&&rows.length)void load();else setResults([]);
    return()=>{live=false;};
  },[session,rows,isAdmin]);
  const queue=useMemo(()=>rows.filter(row=>row.product_name&&!row.decision&&!row.selected_product_id&&row.match_status!=="approved"&&row.match_status!=="skipped").slice(0,10),[rows]);
  if(!isAdmin||!rows.length)return null;
  const run=async()=>{
    setBusy(true);setError("");setResults([]);
    const completed:BatchResult[]=[];
    try{
      for(const row of queue){
        const base={rowId:String(row.id),rowNumber:Number(row.row_number||0),productName:String(row.product_name||""),companyName:String(row.company_name||"")};
        try{
          const found=await searchDistributorCatalogueMasterProducts(session,base.productName);
          const candidates=(found||[]).map((x:any)=>({id:x.id,product_name:x.name,company_name:x.companies?.name||x.subsidiary_companies?.name||"",strength_concentration:x.strength_text||[x.strength_value,x.strength_unit].filter(Boolean).join(" "),dosage_form:x.dosage_form,release_type:x.release_type,composition:x.composition,active_ingredients:x.composition,product_variant:x.product_variant}));
          const response=await fetch(API_URL,{method:"POST",headers:{apikey:PUBLIC_API_KEY,Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify({import_row_id:base.rowId,candidate:{product_name:base.productName,company_name:base.companyName,strength:row.strength||"",dosage_form:row.dosage_form||"",composition:row.composition||"",release_type:row.release_type||"",pack_size:row.pack_size||""},master_candidates:candidates})});
          const data=await response.json();
          if(!response.ok)throw new Error(data.error||"AI research request failed.");
          const r=data.resolution||{};
          completed.push({...base,status:String(r.match_status||"REVIEW_REQUIRED"),confidence:Number(r.confidence||0),canonicalName:String(r.canonical_product_name||""),reasons:Array.isArray(r.mismatch_reasons)?r.mismatch_reasons:[],sources:Array.isArray(data.sources)?data.sources:[],candidateCount:candidates.length,researchRunId:data.research_run_id||undefined,researchedAt:data.researched_at||undefined});
        }catch(e){completed.push({...base,status:"ERROR",confidence:0,canonicalName:"",reasons:[],sources:[],candidateCount:0,error:e instanceof Error?e.message:"Research failed"});}
        setResults([...completed]);
      }
    }finally{setBusy(false);}
  };
  const safe=results.filter(r=>r.status==="EXACT_MATCH"&&r.confidence>=0.98);
  return <section style={{border:"1px solid #dbe4ec",borderRadius:12,padding:16,margin:"14px 0",background:"#f9fbfd"}}>
    <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}>
      <div><p className="eyebrow">ADMIN · PAGE-LEVEL BATCH</p><h3 style={{margin:"4px 0"}}>AI research for staged catalogue rows</h3><p className="muted">Researches up to 10 unresolved rows from this page against web sources and the published master. Results are suggestions only; this batch does not link, create, approve or publish records.</p></div>
      <button className="primary-button" disabled={busy||!queue.length} onClick={()=>void run()}>{busy?"Researching rows…":`Research next ${queue.length} rows`}</button>
    </div>
    {error&&<p className="auth-error">{error}</p>}
    {results.length>0&&<div style={{marginTop:12}}>
      <p><b>Completed:</b> {results.length} · <b>High-confidence exact suggestions:</b> {safe.length} · <b>Review / no match / errors:</b> {results.length-safe.length}</p>
      <div style={{display:"grid",gap:8}}>
        {results.map(r=><article key={r.rowId} style={{background:"#fff",border:"1px solid #e2e8f0",borderRadius:9,padding:10}}>
          <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><b>Row {r.rowNumber||"—"} · {r.productName}</b><span className="status-pill">{r.status.replaceAll("_"," ")} · {Math.round(r.confidence*100)}%</span></div>
          <small className="muted">{r.companyName||"Source company not supplied"} · {r.candidateCount?`${r.candidateCount} master candidates · `:""}{r.canonicalName||"No canonical name verified"} · {r.researchedAt?new Date(r.researchedAt).toLocaleString("en-IN"):"Just researched"}</small>{r.researchRunId&&<small className="muted">Saved research record: {r.researchRunId}</small>}
          {r.error&&<p className="auth-error">{r.error}</p>}
          {!!r.reasons.length&&<ul>{r.reasons.map((reason,i)=><li key={i}>{reason}</li>)}</ul>}
          {!!r.sources.length&&<details><summary>{r.sources.length} web sources</summary><ul>{r.sources.map((source,i)=><li key={i}><a href={source.url} target="_blank" rel="noreferrer">{source.title||source.url}</a></li>)}</ul></details>}
        </article>)}
      </div>
      <p className="muted">Research history is saved against each staged row for administrator review. It remains evidence only: it does not create or approve products, change catalogue decisions, or publish distributor records.</p>
    </div>}
  </section>;
}
