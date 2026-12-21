import { useEffect, useMemo, useRef, useState } from "react";
import type { AuthSession } from "./supabase";
import { adminReviewDistributorCatalogueProposal, fetchDistributorCatalogueImportPage, getCatalogueAIResearchHistory, searchDistributorCatalogueMasterProducts } from "./supabase";

type BatchResult = { rowId:string; rowNumber:number; productName:string; companyName:string; status:string; confidence:number; canonicalName:string; reasons:string[]; sources:any[]; candidateCount:number; researchRunId?:string; researchedAt?:string; matchedCanonicalId?:string|null; error?:string };
type StagedRow = Record<string,any>;
const API_URL="https://kbpxncgwevpyynyfqaxo.supabase.co/functions/v1/catalogue-ai-research";
const PUBLIC_API_KEY="sb_publishable_1XroH7k81CLV3ysQ-gpYvw_nmUWs3AC";
const PAGE_SIZE=200;
const eligible=(row:StagedRow)=>!!row.product_name&&!row.decision&&!row.selected_product_id&&!["approved","skipped"].includes(String(row.match_status||"").toLowerCase());

export function CatalogueAIBatchResearch({session,rows,sessionId,isAdmin}:{session:AuthSession;rows:StagedRow[];sessionId?:string;isAdmin:boolean}){
  const [busy,setBusy]=useState(false);
  const [results,setResults]=useState<BatchResult[]>([]);
  const [error,setError]=useState("");
  const [linkingRowId,setLinkingRowId]=useState<string|null>(null);
  const [progress,setProgress]=useState({done:0,total:0,skipped:0});
  const stopRef=useRef(false);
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
          const row=rows.find(candidate=>String(candidate.id)===item.import_row_id);
          byId.set(item.import_row_id,{
            rowId:item.import_row_id,rowNumber:Number(row?.row_number||0),productName:String(row?.product_name||""),
            companyName:String(row?.company_name||""),status:String(resolution.match_status||"REVIEW_REQUIRED"),
            confidence:Number(resolution.confidence||0),canonicalName:String(resolution.canonical_product_name||""),
            reasons:Array.isArray(resolution.mismatch_reasons)?resolution.mismatch_reasons:[],
            sources:sourceList,candidateCount:0,researchRunId:String(item.id),researchedAt:String(item.created_at),matchedCanonicalId:resolution.matched_canonical_id?String(resolution.matched_canonical_id):null
          });
        }
        setResults([...byId.values()]);
      }catch(e){if(live)setError(e instanceof Error?e.message:"Could not load saved research history.");}
    };
    if(isAdmin&&rows.length)void load();else setResults([]);
    return()=>{live=false;};
  },[session,rows,isAdmin]);
  const queue=useMemo(()=>rows.filter(eligible),[rows]);
  if(!isAdmin||!rows.length)return null;

  const researchOne=async(row:StagedRow):Promise<BatchResult>=>{
    const base={rowId:String(row.id),rowNumber:Number(row.row_number||0),productName:String(row.product_name||""),companyName:String(row.company_name||"")};
    try{
      const found=await searchDistributorCatalogueMasterProducts(session,base.productName);
      const candidates=(found||[]).map((x:any)=>{const company=x.companies||null;const companyRole=String(company?.company_type||"");const companyName=company?.name||x.subsidiary_companies?.name||"";const verifiedRoles=(x.product_company_roles||[]).filter((r:any)=>r.verification_status==="verified");const roleRows=(role:string)=>verifiedRoles.filter((r:any)=>r.role===role);const roleNames=(role:string)=>roleRows(role).map((r:any)=>r.companies?.name).filter(Boolean);const primaryRoleName=(role:string)=>{const rows=roleRows(role);const primary=rows.filter((r:any)=>r.is_primary);const unique=[...new Set(rows.map((r:any)=>r.companies?.name).filter(Boolean))];if(primary.length===1)return primary[0].companies?.name||null;return unique.length===1?unique[0]:null;};return {id:x.id,product_name:x.name,company_name:companyName,company_type:companyRole,legal_manufacturer:primaryRoleName("legal_manufacturer"),marketing_authorization_holder:primaryRoleName("marketing_authorization_holder"),marketers:roleNames("marketer"),brand_owners:roleNames("brand_owner"),division_owners:roleNames("division_owner"),verified_company_roles:verifiedRoles.map((r:any)=>({role:r.role,company_name:r.companies?.name||"",is_primary:r.is_primary,division:r.divisions?.name||null,brand:r.brands?.name||null})),strength_concentration:x.strength_text||[x.strength_value,x.strength_unit].filter(Boolean).join(" "),dosage_form:x.dosage_form,release_type:x.release_type,route:x.route,salt_ester:x.salt_ester,composition:x.composition,active_ingredients:x.composition,product_variant:x.product_variant};});
      // Rank the wider retrieval set before the Edge Function's 12-candidate safety cap.
      // Exact product-name and source-company alignment outrank broad token overlap.
      const normalizeCandidateText=(value:any)=>String(value||"").normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
      const queryName=normalizeCandidateText(base.productName);
      const queryTokens=[...new Set(queryName.split(/\s+/).filter((token:string)=>token.length>1))];
      const queryCompany=normalizeCandidateText(base.companyName);
      const rankedCandidates=candidates.map((candidate:any,index:number)=>{
        const name=normalizeCandidateText(candidate.product_name);
        const nameTokens=new Set(name.split(/\s+/).filter(Boolean));
        const overlap=queryTokens.filter((token:string)=>nameTokens.has(token)).length;
        const company=normalizeCandidateText(candidate.company_name);
        const companyAligned=!!queryCompany&&!!company&&queryCompany===company;
        const score=(name===queryName?1000:0)+(queryTokens.length?overlap/queryTokens.length*100:0)+(companyAligned?250:0);
        return {candidate,index,score};
      }).sort((a:any,b:any)=>b.score-a.score||a.index-b.index).slice(0,12).map((item:any)=>item.candidate);
      const response=await fetch(API_URL,{method:"POST",headers:{apikey:PUBLIC_API_KEY,Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify({import_row_id:base.rowId,candidate:{product_name:base.productName,company_name:base.companyName,strength:row.strength||"",dosage_form:row.dosage_form||"",composition:row.composition||"",release_type:row.release_type||"",route:row.route||"",salt_ester:row.salt_ester||"",pack_size:row.pack_size||""},master_candidates:rankedCandidates})});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"AI research request failed.");
      const r=data.resolution||{};
      return {...base,status:String(r.match_status||"REVIEW_REQUIRED"),confidence:Number(r.confidence||0),canonicalName:String(r.canonical_product_name||""),reasons:Array.isArray(r.mismatch_reasons)?r.mismatch_reasons:[],sources:Array.isArray(data.sources)?data.sources:[],candidateCount:rankedCandidates.length,researchRunId:data.research_run_id||undefined,researchedAt:data.researched_at||undefined,matchedCanonicalId:r.matched_canonical_id?String(r.matched_canonical_id):null};
    }catch(e){return {...base,status:"ERROR",confidence:0,canonicalName:"",reasons:[],sources:[],candidateCount:0,error:e instanceof Error?e.message:"Research failed"};}
  };
  const runRows=async(targetRows:StagedRow[],totalRows=targetRows.length)=>{
    setBusy(true);setError("");stopRef.current=false;setProgress({done:0,total:totalRows,skipped:0});
    let done=0,skipped=0;
    try{
      for(const row of targetRows){
        if(stopRef.current)break;
        const result=await researchOne(row);
        done++;
        setResults(previous=>[...previous.filter(item=>item.rowId!==result.rowId),result].slice(-100));
        setProgress({done,total:totalRows,skipped});
      }
    }finally{
      setBusy(false);
      setProgress({done,total:totalRows,skipped});
    }
    return {done,skipped,stopped:stopRef.current};
  };
  const runCurrent=async()=>{await runRows(queue,queue.length);};
  const runEntireCatalogue=async()=>{
    if(!sessionId)return;
    setBusy(true);setError("");stopRef.current=false;setResults([]);
    let done=0,skipped=0;let totalRows=0;
    try{
      const first=await fetchDistributorCatalogueImportPage(session,sessionId,1,PAGE_SIZE,"all","");
      totalRows=Number(first?.total_count||0);
      const pages=Math.ceil(totalRows/PAGE_SIZE);
      setProgress({done,total:totalRows,skipped});
      for(let page=1;page<=pages;page++){
        if(stopRef.current)break;
        const payload=page===1?first:await fetchDistributorCatalogueImportPage(session,sessionId,page,PAGE_SIZE,"all","");
        const pageRows:StagedRow[]=Array.isArray(payload?.rows)?payload.rows:[];
        const eligibleRows=pageRows.filter(eligible);
        const historyParts=await Promise.all(Array.from({length:Math.ceil(pageRows.length/100)},(_,i)=>getCatalogueAIResearchHistory(session,pageRows.slice(i*100,(i+1)*100).map(row=>String(row.id)))));
        const researchedIds=new Set(historyParts.flat().map((item:any)=>String(item.import_row_id)));
        for(const row of eligibleRows){
          if(stopRef.current)break;
          if(researchedIds.has(String(row.id))){skipped++;continue;}
          const result=await researchOne(row);done++;
          setResults(previous=>[...previous.filter(item=>item.rowId!==result.rowId),result].slice(-100));
          setProgress({done,total:totalRows,skipped});
        }
        setProgress({done,total:totalRows,skipped});
      }
    }catch(e){setError(e instanceof Error?e.message:"The full-catalogue research run stopped because a page could not be loaded.");}
    finally{setBusy(false);setProgress({done,total:totalRows,skipped});}
  };
  const linkSuggested=async(result:BatchResult)=>{
    if(!result.matchedCanonicalId||result.status!=="EXACT_MATCH"||result.confidence<0.98)return;
    setLinkingRowId(result.rowId);setError("");
    try{
      await adminReviewDistributorCatalogueProposal(session,result.rowId,"linked_existing","Administrator accepted the evidence-backed AI exact-match suggestion.",result.matchedCanonicalId);
      setResults(previous=>previous.map(item=>item.rowId===result.rowId?{...item,status:"LINKED_EXISTING",reasons:[...item.reasons,"Administrator linked the suggested canonical product."]}:item));
    }catch(e){setError(e instanceof Error?e.message:"Could not link the suggested canonical product. The catalogue row remains unchanged.");}
    finally{setLinkingRowId(null);}
  };
  const safe=results.filter(r=>r.status==="EXACT_MATCH"&&r.confidence>=0.98);
  return <section style={{border:"1px solid #dbe4ec",borderRadius:12,padding:16,margin:"14px 0",background:"#f9fbfd"}}>
    <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}>
      <div><p className="eyebrow">ADMIN · CATALOGUE INTELLIGENCE</p><h3 style={{margin:"4px 0"}}>AI research for staged catalogue rows</h3><p className="muted">Research is evidence only. It never links, creates, approves or publishes products. Full-catalogue runs resume safely by skipping rows with saved research history.</p></div>
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
        <button className="outline-button" disabled={busy||!queue.length} onClick={()=>void runCurrent()}>{busy?"Research running…":`Research all ${queue.length} eligible rows on this page`}</button>
        <button className="primary-button" disabled={busy||!sessionId} onClick={()=>void runEntireCatalogue()}>{busy?"Processing catalogue…":"Research entire catalogue"}</button>
        {busy&&<button className="outline-button" onClick={()=>{stopRef.current=true;}}>Pause after current row</button>}
      </div>
    </div>
    {busy&&<p><b>Progress:</b> {progress.done.toLocaleString("en-IN")} researched · {progress.skipped.toLocaleString("en-IN")} already researched · {progress.total.toLocaleString("en-IN")} staged rows total. Keep this page open while processing.</p>}
    {error&&<p className="auth-error">{error}</p>}
    {results.length>0&&<div style={{marginTop:12}}>
      <p><b>Results shown:</b> {results.length} · <b>High-confidence exact suggestions:</b> {safe.length} · <b>Review / no match / errors:</b> {results.length-safe.length}</p>
      <div style={{display:"grid",gap:8}}>
        {results.map(r=><article key={r.rowId} style={{background:"#fff",border:"1px solid #e2e8f0",borderRadius:9,padding:10}}>
          <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><b>Row {r.rowNumber||"—"} · {r.productName}</b><span className="status-pill">{r.status.replaceAll("_"," ")} · {Math.round(r.confidence*100)}%</span></div>
          <small className="muted">{r.companyName||"Source company not supplied"} · {r.candidateCount?`${r.candidateCount} master candidates · `:""}{r.canonicalName||"No canonical name verified"} · {r.researchedAt?new Date(r.researchedAt).toLocaleString("en-IN"):"Just researched"}</small>{r.researchRunId&&<small className="muted">Saved research record: {r.researchRunId}</small>}
          {r.error&&<p className="auth-error">{r.error}</p>}
          {r.status==="EXACT_MATCH"&&r.confidence>=0.98&&r.matchedCanonicalId&&<button className="outline-button" disabled={busy||!!linkingRowId} onClick={()=>void linkSuggested(r)}>{linkingRowId===r.rowId?"Linking…":"Accept AI suggestion & link existing product"}</button>}
          {!!r.reasons.length&&<ul>{r.reasons.map((reason,i)=><li key={i}>{reason}</li>)}</ul>}
          {!!r.sources.length&&<details><summary>{r.sources.length} web sources</summary><ul>{r.sources.map((source,i)=><li key={i}><a href={source.url} target="_blank" rel="noreferrer">{source.title||source.url}</a></li>)}</ul></details>}
        </article>)}
      </div>
      <p className="muted">Research history is saved against each staged row. It remains evidence only: no catalogue decision or product master record is changed.</p>
    </div>}
  </section>;
}
