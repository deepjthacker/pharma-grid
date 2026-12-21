import { useState } from "react";
import type { AuthSession } from "./supabase";
import { searchDistributorCatalogueMasterProducts } from "./supabase";
import { ProductCompanyRoleManager } from "./ProductCompanyRoleManager";

type ResearchResult = {resolution:any;sources:any[];researched_at:string;write_performed:boolean};
export function CatalogueAIResearch({session,isAdmin}:{session:AuthSession|null;isAdmin:boolean}){
  const [product,setProduct]=useState("");const [company,setCompany]=useState("");const [strength,setStrength]=useState("");const [form,setForm]=useState("");const [composition,setComposition]=useState("");const [route,setRoute]=useState("");const [release,setRelease]=useState("");const [saltEster,setSaltEster]=useState("");const [master,setMaster]=useState("[]");
  const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [result,setResult]=useState<ResearchResult|null>(null);const [candidateCount,setCandidateCount]=useState(0);
  if(!isAdmin)return null;
  const run=async()=>{
    if(!session){setError("Administrator session is required.");return;}
    let candidates:any[]=[];try{candidates=JSON.parse(master||"[]");if(!Array.isArray(candidates))throw new Error();}catch{setError("Master candidates must be a valid JSON array.");return;}
    setBusy(true);setError("");setResult(null);setCandidateCount(0);
    try{
      if(!candidates.length){
        const found=await searchDistributorCatalogueMasterProducts(session,product);
        candidates=(found||[]).map((x:any)=>{const company=x.companies||null;const companyRole=String(company?.company_type||"");const companyName=company?.name||x.subsidiary_companies?.name||"";const verifiedRoles=(x.product_company_roles||[]).filter((r:any)=>r.verification_status==="verified");const roleRows=(role:string)=>verifiedRoles.filter((r:any)=>r.role===role);const roleNames=(role:string)=>roleRows(role).map((r:any)=>r.companies?.name).filter(Boolean);const primaryRoleName=(role:string)=>{const rows=roleRows(role);const primary=rows.filter((r:any)=>r.is_primary);const unique=[...new Set(rows.map((r:any)=>r.companies?.name).filter(Boolean))];if(primary.length===1)return primary[0].companies?.name||null;return unique.length===1?unique[0]:null;};return {id:x.id,product_name:x.name,company_name:companyName,company_type:companyRole,legal_manufacturer:primaryRoleName("legal_manufacturer"),marketing_authorization_holder:primaryRoleName("marketing_authorization_holder"),marketers:roleNames("marketer"),brand_owners:roleNames("brand_owner"),division_owners:roleNames("division_owner"),verified_company_roles:verifiedRoles.map((r:any)=>({role:r.role,company_name:r.companies?.name||"",is_primary:r.is_primary,division:r.divisions?.name||null,brand:r.brands?.name||null})),strength_concentration:x.strength_text||[x.strength_value,x.strength_unit].filter(Boolean).join(" "),dosage_form:x.dosage_form,release_type:x.release_type,route:x.route,salt_ester:x.salt_ester,composition:x.composition,active_ingredients:x.composition,product_variant:x.product_variant};});
      }
      setCandidateCount(candidates.length);
      const response=await fetch("https://kbpxncgwevpyynyfqaxo.supabase.co/functions/v1/catalogue-ai-research",{method:"POST",headers:{apikey:"sb_publishable_1XroH7k81CLV3ysQ-gpYvw_nmUWs3AC",Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify({candidate:{product_name:product,company_name:company,strength,dosage_form:form,composition,route,release_type:release,salt_ester:saltEster},master_candidates:candidates})});
      const data=await response.json();if(!response.ok)throw new Error(data.error||"AI research failed.");setResult(data);
    }catch(e){setError(e instanceof Error?e.message:"AI research failed.");}finally{setBusy(false);}
  };
  const r=result?.resolution;
  return <section style={{border:"1px solid #dbe4ec",borderRadius:14,padding:18,margin:"18px 0",background:"#fff"}}>
    <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}><div><p className="eyebrow">ADMINISTRATOR · AI INTELLIGENCE</p><h3 style={{margin:"4px 0"}}>AI Web Research & Entity Resolution</h3><p className="muted">Search external sources, verify pharmaceutical identity and compare against supplied master candidates. No master-data writes.</p></div><span className="status-pill">Evidence-backed research</span></div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:10,marginTop:12}}>
      <label>Catalogue product name<input value={product} onChange={e=>setProduct(e.target.value)} placeholder="e.g. LIVOGEN Z CAP"/></label>
      <label>Catalogue company heading<input value={company} onChange={e=>setCompany(e.target.value)} placeholder="Company as printed"/></label>
      <label>Strength / concentration<input value={strength} onChange={e=>setStrength(e.target.value)} placeholder="e.g. 100 mg"/></label>
      <label>Dosage form<input value={form} onChange={e=>setForm(e.target.value)} placeholder="Tablet / capsule / syrup"/></label>
      <label>Composition / ingredients<input value={composition} onChange={e=>setComposition(e.target.value)} placeholder="If printed in catalogue"/></label>
      <label>Route<input value={route} onChange={e=>setRoute(e.target.value)} placeholder="Oral / topical / IV"/></label>
      <label>Release type<input value={release} onChange={e=>setRelease(e.target.value)} placeholder="Immediate / SR / ER"/></label>
      <label>Salt / ester<input value={saltEster} onChange={e=>setSaltEster(e.target.value)} placeholder="Enter verified salt/ester or none"/></label>
    </div>
    <label style={{display:"block",marginTop:12}}>Existing master candidates override (JSON array; leave [] to search Pharma Grid automatically)<textarea value={master} onChange={e=>setMaster(e.target.value)} rows={3} style={{width:"100%",fontFamily:"monospace"}} placeholder='[{"id":"...","product_name":"...","company_name":"..."}]'/></label>
    <button className="primary-button" disabled={busy||!product.trim()} onClick={()=>void run()} style={{marginTop:12}}>{busy?"Researching official and supporting websites…":"Search web & resolve identity"}</button>
    {error&&<p className="auth-error" role="alert">{error}</p>}
    {r&&<div style={{marginTop:18,borderTop:"1px solid #e2e8f0",paddingTop:16}}>
      <div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}><h4 style={{margin:0}}>Research decision</h4><span className={"status-pill "+String(r.match_status||"").toLowerCase()}>{r.match_status}</span></div>
      <p><b>Master candidates checked:</b> {candidateCount} · <b>Canonical product:</b> {r.canonical_product_name||"Unverified"} · <b>Confidence:</b> {Math.round((r.confidence||0)*100)}%</p>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:8}}>
        {Object.entries({Ingredients:(r.active_ingredients||[]).join("; "),Strength:r.strength_concentration,Form:r.dosage_form,Route:r.route,Release:r.release_type,Salt:r.salt_ester,"Legal manufacturer":r.legal_manufacturer,"Marketing authorization holder":r.marketing_authorization_holder,"Marketer":r.marketer,"Brand owner":r.brand_owner,"Subsidiary / division":r.subsidiary_division,"Distributor / CFA":r.distributor_cfa}).map(([k,v])=><div key={k} style={{padding:9,background:"#f7f9fb",borderRadius:8}}><small className="muted">{k}</small><div>{String(v||"Not verified")}</div></div>)}
      </div>
      {!!r.mismatch_reasons?.length&&<div style={{marginTop:12}}><b>Review flags</b><ul>{r.mismatch_reasons.map((x:string,i:number)=><li key={i}>{x}</li>)}</ul></div>}
      <h4>Evidence by field</h4>{(r.field_evidence||[]).map((x:any,i:number)=><p key={i} style={{margin:"6px 0"}}><b>{x.field}:</b> {x.value} — <a href={x.source_url} target="_blank" rel="noreferrer">{x.source_title||x.source_url}</a> <small>({x.source_type})</small></p>)}
      <h4>Web sources searched</h4><ul>{result.sources.map((x:any,i:number)=><li key={i}><a href={x.url} target="_blank" rel="noreferrer">{x.title||x.url}</a><small> — {x.snippet}</small></li>)}</ul>
      <p className="muted">Researched {new Date(result.researched_at).toLocaleString()} · No database records changed.</p>
    </div>}
    <ProductCompanyRoleManager session={session} isAdmin={isAdmin}/>
  </section>;
}
