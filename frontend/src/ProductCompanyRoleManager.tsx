import { useState } from "react";
import type { AuthSession } from "./supabase";
import {
  searchDistributorCatalogueMasterProducts,
  searchAdminCatalogueCompanies,
  fetchAdminProductCompanyRoles,
  upsertAdminProductCompanyRole,
  setAdminProductCompanyRoleVerification
} from "./supabase";

const ROLE_OPTIONS=[
  ["legal_manufacturer","Legal manufacturer"],
  ["marketing_authorization_holder","Marketing authorization holder (MAH)"],
  ["marketer","Marketer"],
  ["brand_owner","Brand owner"],
  ["division_owner","Division owner"],
  ["contract_manufacturer","Contract manufacturer"],
  ["packager","Packager"]
];
export function ProductCompanyRoleManager({session,isAdmin}:{session:AuthSession|null;isAdmin:boolean}){
  const [productQuery,setProductQuery]=useState("");
  const [products,setProducts]=useState<any[]>([]);
  const [selected,setSelected]=useState<any|null>(null);
  const [companyQuery,setCompanyQuery]=useState("");
  const [companies,setCompanies]=useState<any[]>([]);
  const [companyId,setCompanyId]=useState("");
  const [role,setRole]=useState("legal_manufacturer");
  const [sourceUrl,setSourceUrl]=useState("");
  const [note,setNote]=useState("");
  const [primary,setPrimary]=useState(false);
  const [rows,setRows]=useState<any[]>([]);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  if(!isAdmin)return null;
  const loadRows=async(productId:string)=>{
    if(!session)return;
    const data=await fetchAdminProductCompanyRoles(session,productId);
    setRows(Array.isArray(data)?data:[]);
  };
  const findProducts=async()=>{
    if(!session||productQuery.trim().length<2)return;
    setBusy(true);setMessage("");
    try{const data=await searchDistributorCatalogueMasterProducts(session,productQuery);setProducts(data||[]);setSelected(null);setRows([]);}
    catch(e){setMessage(e instanceof Error?e.message:"Product search failed.");}
    finally{setBusy(false);}
  };
  const findCompanies=async()=>{
    if(!session||companyQuery.trim().length<2)return;
    setBusy(true);setMessage("");
    try{const data=await searchAdminCatalogueCompanies(session,companyQuery);setCompanies((data||[]).filter((company:any)=>company.entity_type==="company"));}
    catch(e){setMessage(e instanceof Error?e.message:"Company search failed.");}
    finally{setBusy(false);}
  };
  const save=async()=>{
    if(!session||!selected||!companyId||!sourceUrl.trim())return;
    setBusy(true);setMessage("");
    try{
      await upsertAdminProductCompanyRole(session,{productId:selected.id,companyId,role,sourceUrl:sourceUrl.trim(),evidenceNote:note.trim(),isPrimary:primary});
      await loadRows(selected.id);
      setMessage("Role relationship saved as UNVERIFIED. Verify it only after checking the evidence.");
      setSourceUrl("");setNote("");setPrimary(false);
    }catch(e){setMessage(e instanceof Error?e.message:"Could not save company role.");}
    finally{setBusy(false);}
  };
  const verify=async(id:string,status:"verified"|"rejected")=>{
    if(!session)return;setBusy(true);setMessage("");
    try{await setAdminProductCompanyRoleVerification(session,id,status);if(selected)await loadRows(selected.id);setMessage("Role status updated.");}
    catch(e){setMessage(e instanceof Error?e.message:"Could not update role status.");}
    finally{setBusy(false);}
  };
  const field:any={width:"100%",padding:9,border:"1px solid #cbd5e1",borderRadius:7,boxSizing:"border-box" as const};
  return <section style={{marginTop:20,padding:16,border:"1px solid #d8e2eb",borderRadius:12,background:"#f9fbfd"}}>
    <h3 style={{marginTop:0}}>Product–Company Legal Role Registry</h3>
    <p className="muted">Record manufacturer, MAH, marketer and brand ownership independently. New records remain unverified until an administrator checks the evidence.</p>
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
      <input style={{...field,flex:"1 1 260px"}} value={productQuery} onChange={e=>setProductQuery(e.target.value)} placeholder="Search existing master product"/>
      <button className="secondary-button" disabled={busy} onClick={()=>void findProducts()}>Find products</button>
    </div>
    {products.length>0&&<div style={{display:"grid",gap:6,marginTop:8}}>{products.slice(0,12).map((p:any)=><button key={p.id} className="secondary-button" style={{textAlign:"left",whiteSpace:"normal"}} onClick={()=>{setSelected(p);void loadRows(p.id);}}>{p.name} <small>— {p.companies?.name||p.subsidiary_companies?.name||"Company not linked"}</small></button>)}</div>}
    {selected&&<div style={{marginTop:12}}>
      <b>Selected product:</b> {selected.name}
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:8,marginTop:10}}>
        <label>Company search<input style={field} value={companyQuery} onChange={e=>setCompanyQuery(e.target.value)} placeholder="Search legal entity"/></label>
        <label>Relationship role<select style={field} value={role} onChange={e=>setRole(e.target.value)}>{ROLE_OPTIONS.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
        <label>Evidence URL<input style={field} value={sourceUrl} onChange={e=>setSourceUrl(e.target.value)} placeholder="https://official-source..."/></label>
        <label>Evidence note<input style={field} value={note} onChange={e=>setNote(e.target.value)} placeholder="Product label / official page / approval"/></label>
      </div>
      <button className="secondary-button" disabled={busy} onClick={()=>void findCompanies()} style={{marginTop:8}}>Find companies</button>
      {companies.length>0&&<div style={{display:"grid",gap:5,marginTop:8}}>{companies.slice(0,12).map((co:any)=><label key={co.id} style={{display:"flex",gap:8,alignItems:"center"}}><input type="radio" checked={companyId===co.id} onChange={()=>setCompanyId(co.id)}/>{co.name} <small className="muted">{co.entity_type}</small></label>)}</div>}
      <label style={{display:"flex",gap:8,alignItems:"center",marginTop:8}}><input type="checkbox" checked={primary} onChange={e=>setPrimary(e.target.checked)}/> Primary company for this role (only one verified primary per product/role)</label>
      <button className="primary-button" disabled={busy||!companyId||!sourceUrl.trim()} onClick={()=>void save()} style={{marginTop:10}}>Save unverified relationship</button>
      <h4>Existing role relationships</h4>
      {rows.length===0?<p className="muted">No product-company role records found.</p>:<div style={{display:"grid",gap:8}}>{rows.map((r:any)=><div key={r.id} style={{padding:10,background:"#fff",border:"1px solid #e2e8f0",borderRadius:8}}>
        <b>{r.role.replaceAll("_"," ")}</b> — {r.companies?.name||"Company"} {r.is_primary?" · Primary":""}
        <div><small>{r.verification_status} · <a href={r.source_url} target="_blank" rel="noreferrer">Evidence</a></small></div>
        {r.evidence_note&&<small>{r.evidence_note}</small>}
        {r.verification_status!=="verified"&&<div style={{display:"flex",gap:6,marginTop:6}}><button className="secondary-button" disabled={busy} onClick={()=>void verify(r.id,"verified")}>Verify</button><button className="secondary-button" disabled={busy} onClick={()=>void verify(r.id,"rejected")}>Reject</button></div>}
      </div>)}</div>}
    </div>}
    {message&&<p className="muted" role="status">{message}</p>}
  </section>;
}
