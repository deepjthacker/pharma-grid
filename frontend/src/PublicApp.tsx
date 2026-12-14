import { useEffect, useState } from "react";
import { Search, CheckCircle2, MapPin, ShieldCheck } from "lucide-react";
import { fetchPublicDirectoryRecord, fetchPublicProductSubstitutes, fetchPublicProductDistributors, searchPublicDirectory, trackDistributorEvent } from "./supabase";

type Workspace = "retailer" | "distributor" | "admin";
type PublicRoute={kind:"product"|"company"|"division"|"brand"|"distributor"|"composition"|"city";slug:string};
type DirectoryKind="company"|"division"|"brand"|"product"|"distributor";
const DIRECTORY_ITEMS:[DirectoryKind,string,string][]=[["company","Companies","/companies/"],["division","Divisions","/divisions/"],["brand","Brands","/brands/"],["product","Products","/products/"],["distributor","Distributors","/distributors/"]];
function parseDirectoryPath(path:string){const key=path.split("/").filter(Boolean).join("/").toLowerCase();return DIRECTORY_ITEMS.find((item)=>item[2].split("/").filter(Boolean).join("/")===key)||null;}
function parsePublicRoute(path:string):PublicRoute|null{
  const match=path.match(/^\/(product|company|division|brand|distributor|composition|city)\/([^/]+)\/?$/i);
  return match?{kind:match[1].toLowerCase() as PublicRoute["kind"],slug:decodeURIComponent(match[2])}:null;
}
function publicSlug(value:string){return value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");}
function PublicRecordPage({route}:{route:PublicRoute}){
  const [record,setRecord]=useState<any|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [substitutes,setSubstitutes]=useState<any[]>([]);
  const [substituteLoading,setSubstituteLoading]=useState(false);
  useEffect(()=>{
    let active=true;setLoading(true);setError("");
    fetchPublicDirectoryRecord(route.kind,route.slug).then(async(value:any)=>{if(active){setRecord(value);if(!value)setError("This directory record could not be found or is not publicly available.");if(route.kind==="product"&&value?.id){setSubstituteLoading(true);try{const matches=await fetchPublicProductSubstitutes(String(value.id));if(active)setSubstitutes(Array.isArray(matches)?matches:[]);}catch{}finally{if(active)setSubstituteLoading(false);}}}})
      .catch((e:any)=>{if(active)setError(e instanceof Error?e.message:"This record is temporarily unavailable.");})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[route.kind,route.slug]);
  const linked=record?.distributor_accounts||record||{};
  const title=record?.name||record?.legal_business_name||linked?.legal_business_name||route.slug.replace(/-/g," ").replace(/\b\w/g,(c:string)=>c.toUpperCase());
  useEffect(()=>{
    document.title=title+" | Pharma Grid";
    let meta=document.querySelector('meta[name="description"]') as HTMLMetaElement|null;
    if(!meta){meta=document.createElement("meta");meta.name="description";document.head.appendChild(meta);}
    meta.content="Directory profile for "+title+" on Pharma Grid.";
    let canonical=document.querySelector('link[rel="canonical"]') as HTMLLinkElement|null;
    if(!canonical){canonical=document.createElement("link");canonical.rel="canonical";document.head.appendChild(canonical);}
    canonical.href=window.location.origin+"/"+route.kind+"/"+route.slug+"/";
  },[title,route.kind,route.slug]);
  const fields=route.kind==="distributor"?[
    ["Location",[linked.business_city_name,linked.business_district_name,linked.business_state_name].filter(Boolean).join(", ")],
    ["Business address",record?.public_address||linked.business_address],
    ["Contact person",record?.public_contact_person],
    ["Direct contact number",record?.public_contact_person_phone],
    ["PIN code",record?.business_pincode],
    ["Public phone",record?.public_phone],
    ["WhatsApp",record?.public_whatsapp],
    ["Public email",record?.public_email],
    ["Website",record?.website_url]
  ]:route.kind==="company"?[
    ["Headquarters",[record?.headquarters_city,record?.headquarters_country].filter(Boolean).join(", ")],
    ["Website",record?.official_website_url],
    ["Description",record?.company_description||record?.description],
    ["Official contact",record?.official_contact_phone],
    ["Official email",record?.official_contact_email],
    ["Official source",record?.official_source_url],
    ["Verification",record?.verification_status]
  ]:route.kind==="product"?[
    ["Company",record?.company_name],
    ["Division",record?.division_name],
    ["Brand",record?.brand_name],
    ["Strength",[record?.strength_value,record?.strength_unit].filter(Boolean).join(" ")||record?.strength_text],
    ["Dosage form",record?.dosage_form],
    ["Release type",record?.release_type],
    ["Composition",Array.isArray(record?.structured_composition)?record.structured_composition.map((x:any)=>[x.ingredient_name,x.strength_value,x.strength_unit,x.salt_form].filter(Boolean).join(" ")).join(" + "):record?.composition],
    ["Product variant",record?.product_variant],
    ["Generic name",record?.generic_name],
    ["Description",record?.product_description],
    ["Verification",record?.verification_status]
  ]:[
    ["Parent company",record?.company_name||record?.companies?.name],
    ["Description",record?.division_description||record?.brand_description||record?.description],
    ["Location",record?.district_name||record?.state_name],
    ["Verification",record?.verification_status]
  ];
  const relatedLinks=route.kind==="product"?[
    record?.company_name?{kind:"company",name:record.company_name}:null,
    record?.division_name?{kind:"division",name:record.division_name}:null,
    record?.brand_name?{kind:"brand",name:record.brand_name}:null
  ].filter(Boolean) as {kind:string;name:string}[]:[];
  return <div className="public-shell"><header className="public-header"><a className="public-brand" href="/"><img src="/Pharma%20Grid.png" alt="Pharma Grid"/><b>Pharma Grid</b></a><nav className="public-links"><a className={window.location.pathname==="/"?"is-current":""} href="/">Search</a>{DIRECTORY_ITEMS.map(item=><a className={window.location.pathname===item[2]?"is-current":""} key={item[0]} href={item[2]}>{item[1]}</a>)}<a className={window.location.pathname.startsWith("/distributor")?"is-current":""} href="/distributor/">Distributor portal</a><a className={"nav-admin-link "+(window.location.pathname.startsWith("/admin")?"is-current":"")} href="/admin/">Admin</a></nav></header><main className="public-detail-wrap"><div className="public-breadcrumb"><a href="/">Home</a><span>/</span><span>{route.kind}</span><span>/</span><b>{title}</b></div>{loading?<div className="public-detail-card"><p>Loading directory record…</p></div>:error?<div className="public-detail-card"><p className="eyebrow">DIRECTORY RECORD</p><h1>{title}</h1><p>{error}</p><a className="primary-button" href="/">Back to search</a></div>:<><section className="public-detail-hero"><p className="eyebrow">PHARMA GRID DIRECTORY · {route.kind.toUpperCase()}</p><h1>{title}</h1><p>Directory information and verified relationships, where available.</p><span className={(record?.verification_status==="verified"||record?.verification_label==="Account approved")?"public-verified-label":"public-unverified-label"}>{record?.verification_status==="verified"?"Verified":record?.verification_label||("Verification status: "+(record?.verification_status||"Not stated"))}</span></section>{(route.kind==="company"&&record?.company_description||route.kind==="division"&&record?.division_description||route.kind==="brand"&&record?.brand_description||route.kind==="product"&&record?.product_description||route.kind==="distributor"&&record?.business_description)&&<section className="public-detail-card public-about-card"><h2>About {title}</h2><p>{record?.company_description||record?.division_description||record?.brand_description||record?.product_description||record?.business_description}</p></section>}<section className="public-detail-card"><h2>Overview</h2><div className="public-detail-grid">{fields.filter(([,value])=>value!==undefined&&value!==null&&value!=="").map(([label,value])=><div className="public-detail-field" key={String(label)}><small>{label}</small><p>{String(value)}</p></div>)}</div></section>{route.kind==="distributor"&&<section className="public-detail-card"><h2>Contact this distributor</h2><div className="public-profile-actions">{record?.public_phone&&<a href={"tel:"+String(record.public_phone).replace(/[^0-9+]/g,"")}>Call {record.public_phone}</a>}{record?.public_whatsapp&&<a href={"https://wa.me/"+String(record.public_whatsapp).replace(/[^0-9]/g,"")} target="_blank" rel="noreferrer">WhatsApp</a>}{record?.public_email&&<a href={"mailto:"+record.public_email}>Email</a>}{(record?.website_url||record?.website)&&<a href={record.website_url||record.website} target="_blank" rel="noreferrer">Website</a>}</div><p className="public-profile-note">Only contact details explicitly shared for public display are shown here.</p></section>}{route.kind==="product"&&<section className="public-detail-card"><h2>Composition substitutes</h2>{substituteLoading?<p>Checking exact composition matches…</p>:substitutes.length===0?<p>No exact verified substitute is currently listed for this product.</p>:<div className="public-directory-list">{substitutes.map((item:any)=><a className="public-directory-row" key={item.product_id} href={"/product/"+publicSlug(item.product_name)+"/"}><b>{item.product_name}</b><small>{[item.company_name,item.dosage_form,item.release_type].filter(Boolean).join(" · ")}</small><span>{item.composition||"Composition match"}</span></a>)}</div>}</section>}{relatedLinks.length>0&&<section className="public-detail-card"><h2>Related directory records</h2><div className="public-related-links">{relatedLinks.map(link=><a key={link.kind} href={"/"+link.kind+"/"+publicSlug(link.name)+"/"}><small>{link.kind}</small><b>{link.name}</b><span>View profile →</span></a>)}</div></section>}</>}</main><footer className="public-footer">Pharma Grid · Pharmaceutical directory and distribution network</footer></div>;
}

function PublicDirectoryPage({kind,title}:{kind:DirectoryKind;title:string}){
  const [query,setQuery]=useState("");const [rows,setRows]=useState<any[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [offset,setOffset]=useState(0);
  const load=async(term=query,nextOffset=0)=>{setLoading(true);setError("");try{const found=await searchPublicDirectory(kind==="product"?"Product":kind==="distributor"?"Distributor":kind==="company"?"Company":kind==="division"?"Division":"Brand",term,nextOffset);setRows(Array.isArray(found)?found:[]);setOffset(nextOffset);}catch(e){setError(e instanceof Error?e.message:"Directory could not be loaded.");}finally{setLoading(false);}};
  useEffect(()=>{void load("");},[kind]);
  return <div className="public-shell"><header className="public-header"><a className="public-brand" href="/"><img src="/Pharma%20Grid.png" alt="Pharma Grid"/><b>Pharma Grid</b></a><nav className="public-links"><a className={window.location.pathname==="/"?"is-current":""} href="/">Search</a>{DIRECTORY_ITEMS.map(item=><a className={window.location.pathname===item[2]?"is-current":""} key={item[0]} href={item[2]}>{item[1]}</a>)}</nav></header><main className="public-detail-wrap"><div className="public-breadcrumb"><a href="/">Home</a><span>/</span><b>{title}</b></div><section className="public-detail-hero"><p className="eyebrow">PHARMA GRID DIRECTORY</p><h1>{title}</h1><p>Explore published directory records. Verification status is displayed separately and does not hide unverified records.</p></section><section className="public-detail-card"><div className="directory-search-bar"><input value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")void load(query,0);}} placeholder={"Search "+title.toLowerCase()+"…"} /><button onClick={()=>void load(query,0)}>Search</button></div>{loading?<p>Loading {title.toLowerCase()}…</p>:error?<p>{error}</p>:rows.length===0?<p>No records found. Try another search term.</p>:<div className="public-directory-list">{rows.map((row:any)=>{const name=row.name||row.display_name||row.legal_business_name||"Directory record";const slug=publicSlug(name);const meta=kind==="distributor"?[row.business_city_name,row.business_district_name,row.business_state_name].filter(Boolean).join(", "):[row.company_name,row.headquarters_city,row.dosage_form].filter(Boolean).join(" · ");const href="/"+kind+"/"+slug+"/";const status=row.verification_status==="verified"||row.verification_status==="account_approved"||row.verification_label==="Account approved"?"Verified / approved":"Unverified";return <a className="public-directory-row" href={href} key={row.id||row.account_id||slug}><b>{name}</b><small>{meta||title.slice(0,-1)}</small><span>{kind==="product"?(row.composition||row.generic_name||"Product profile"):kind==="distributor"?(row.business_description||"Distributor profile"):row.company_description||row.description||"Open profile for details"}</span><em>{status}</em></a>;})}</div>}{!loading&&!error&&kind!=="distributor"&&(offset>0||rows.length===100)&&<div className="directory-pagination"><button className="outline-button" disabled={offset===0} onClick={()=>void load(query,Math.max(0,offset-100))}>Previous</button><span>Showing {offset+1}–{offset+rows.length}</span><button className="outline-button" disabled={rows.length<100} onClick={()=>void load(query,offset+100)}>Next</button></div>}</section></main><footer className="public-footer">Pharma Grid · Pharmaceutical directory and distribution network</footer></div>;
}

function PublicWorkspace({search,setSearch,searchType,setSearchType,onSwitch}:{search:string;setSearch:(v:string)=>void;searchType:string;setSearchType:(v:string)=>void;onSwitch:(w:Workspace)=>void}) {
  const [submitted,setSubmitted]=useState(false);
  const [results,setResults]=useState<any[]>([]);
  const [selectedProduct,setSelectedProduct]=useState<any|null>(null);
  const [substitutes,setSubstitutes]=useState<any[]>([]);
  const [loading,setLoading]=useState(false);
  const [substituteLoading,setSubstituteLoading]=useState(false);
  const [searchError,setSearchError]=useState("");
  const [distributorRows,setDistributorRows]=useState<any[]>([]);
  const [locationField,setLocationField]=useState<"all"|"city"|"district"|"state">("all");
  const [locationQuery,setLocationQuery]=useState("");
  const runSearch=async()=>{
    if(!search.trim()){setSearchError("Enter a product name or active ingredient.");setResults([]);return;}
    setLoading(true);setSearchError("");setSubmitted(true);setSelectedProduct(null);setSubstitutes([]);setDistributorRows([]);
    try{
      const found=await searchPublicDirectory(searchType,search.trim());
      const rows=Array.isArray(found)?found:[];setResults(rows);
      const productIds=rows.filter((row:any)=>(row.record_type||"product")==="product").map((row:any)=>String(row.id)).filter(Boolean);
      if(productIds.length){const listings=await fetchPublicProductDistributors(productIds);setDistributorRows(Array.isArray(listings)?listings:[]);}
    }catch(e){setSearchError(e instanceof Error?e.message:"Product search is temporarily unavailable.");setResults([]);setDistributorRows([]);}
    finally{setLoading(false);}
  };
  const showSubstitutes=async(product:any)=>{
    setSelectedProduct(product);setSubstitutes([]);setSubstituteLoading(true);
    try{const found=await fetchPublicProductSubstitutes(product.id);setSubstitutes(Array.isArray(found)?found:[]);}
    catch(e){setSearchError(e instanceof Error?e.message:"Could not load composition substitutes.");}
    finally{setSubstituteLoading(false);}
  };
  return <div className="public-shell"><header className="public-header"><a className="public-brand" href="../"><img src="../Pharma%20Grid.png" alt="Pharma Grid"/><b>Pharma Grid</b></a><div className="public-links">{DIRECTORY_ITEMS.map(item=><a className={window.location.pathname===item[2]?"is-current":""} key={item[0]} href={item[2]}>{item[1]}</a>)}<button className={window.location.pathname.startsWith("/distributor")?"is-current":""} onClick={()=>onSwitch("distributor")}>Distributor portal</button><button className={"nav-admin-link "+(window.location.pathname.startsWith("/admin")?"is-current":"")} onClick={()=>onSwitch("admin")}>Admin</button></div></header><main className="public-content"><p className="eyebrow">PHARMACEUTICAL DISTRIBUTION DIRECTORY</p><h1>Find the right distributor.<br/><em>Without the guesswork.</em></h1><p className="public-lead">Search medicines by product name, company, brand or active composition. Compare exact strengths and dosage forms, then contact eligible distributors directly.</p><div className="public-search"><div className="search-tabs">{["All","Company","Division","Brand","Product","Distributor"].map(t=><button className={searchType===t?"chosen":""} onClick={()=>setSearchType(t)} key={t}>{t}</button>)}</div><div className="search-entry"><Search/><input value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")runSearch();}} placeholder="Medicine, company, brand or composition — e.g. Paracetamol 500 mg"/><button onClick={runSearch} disabled={loading}>{loading?"Searching…":"Search"}</button></div><div className="public-location-search"><div><label htmlFor="distributor-location-query">Find distributors by business location (optional)</label><input id="distributor-location-query" value={locationQuery} onChange={e=>setLocationQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")runSearch();}} placeholder="City, district or state — e.g. Bhuj, Kachchh, Ahmedabad"/></div><div><label htmlFor="distributor-location-field">Match location field</label><select id="distributor-location-field" value={locationField} onChange={e=>setLocationField(e.target.value as any)}><option value="all">Any location / all India</option><option value="city">City</option><option value="district">District</option><option value="state">State</option></select></div></div><div className="directory-shortcuts">{DIRECTORY_ITEMS.map(item=><a key={item[0]} href={item[2]}>{item[1]} <span>Browse →</span></a>)}</div><div className="sample-note">Search distributors by where their business is based—not by delivery PIN. Retailers and distributors can discuss stock, delivery, freight and minimum order directly by phone or WhatsApp.</div>{searchError&&<div className="search-feedback">{searchError}</div>}</div>
    {submitted&&<section className="public-product-results"><h2>Directory results</h2>{loading?<p>Searching the public directory…</p>:results.length===0?<p>No public directory record found for this search.</p>:results.map((p:any)=>{const kind=p.record_type||"product";const name=p.name||p.legal_business_name||"Directory record";const productStrength=[p.strength_text||([p.strength_value,p.strength_unit].filter(Boolean).join(" "))].filter(Boolean)[0]||"";const meta=kind==="product"?[p.company_name,p.brand_name,productStrength,p.dosage_form||"Form not supplied",p.release_type||"Release type not supplied"].filter(Boolean).join(" · "):kind==="distributor"?[p.business_city_name,p.business_district_name,p.business_state_name].filter(Boolean).join(", "):[p.headquarters_city,p.headquarters_country,p.company_name].filter(Boolean).join(" · ");const detail=kind==="product"?(Array.isArray(p.structured_composition)&&p.structured_composition.length?p.structured_composition.map((x:any)=>`${x.ingredient_name} ${x.strength_value??""} ${x.strength_unit||""}${x.salt_form?" ("+x.salt_form+")":""}`).join(" + "):p.composition||p.generic_name||"Composition not yet supplied"):p.description||p.official_website_url||"Open this directory profile for available details.";return <article className={"public-product-card "+(selectedProduct?.id===p.id?"selected":"")} key={p.id||kind+"-"+name}><div><a className="public-product-title-link" href={"/"+kind+"/"+publicSlug(name)+"/"}>{name}</a><small>{meta||kind.charAt(0).toUpperCase()+kind.slice(1)}</small><p>{detail}</p></div>{p.verification_status&&<span className={p.verification_status==="verified"||p.verification_status==="account_approved"?"public-verified-label":"public-unverified-label"}>{p.verification_status==="verified"?"Verified":p.verification_status==="account_approved"?"Account approved":"Unverified"}</span>}{kind==="product"&&p.verification_status==="verified"&&Array.isArray(p.structured_composition)&&p.structured_composition.length>0&&<><button className="outline-button" onClick={()=>showSubstitutes(p)} disabled={p.structured_composition.some((x:any)=>x.strength_value===null||!x.strength_unit||x.verification_status!=="verified")||!p.dosage_form||!p.release_type||substituteLoading}>{substituteLoading?"Checking…":p.structured_composition.some((x:any)=>x.strength_value===null||!x.strength_unit||x.verification_status!=="verified")||!p.dosage_form||!p.release_type?"Exact substitutes unavailable":"Find exact substitutes"}</button>{(!p.dosage_form||!p.release_type)&&<small className="substitute-data-warning">Exact substitute matching is withheld until dosage form and release type are populated and verified for this product.</small>}</>}{kind==="product"&&(()=>{const matches=distributorRows.filter((d:any)=>String(d.product_id)===String(p.id));const eligible=matches.filter((d:any)=>{if(!locationQuery.trim())return true;const key=locationField==="city"?"business_city_name":locationField==="district"?"business_district_name":locationField==="state"?"business_state_name":"";const haystack=key?d[key]:[d.business_city_name,d.business_district_name,d.business_state_name].filter(Boolean).join(" ");return String(haystack||"").toLowerCase().includes(locationQuery.trim().toLowerCase());});const ranked=[...eligible].sort((a:any,b:any)=>Number(Boolean(b.is_sponsored))-Number(Boolean(a.is_sponsored)));return <div className="product-distributor-results"><div className="product-distributor-heading"><b>Distributors for this product</b><span>{ranked.length} matching {ranked.length===1?"business":"businesses"}</span></div>{ranked.length===0?<p className="no-distributor-match">{matches.length?"No distributor matches that location. Try another city, district, state or all India.":"No eligible public distributor listing is currently available for this product."}</p>:ranked.map((d:any)=><div className="public-distributor-card" key={String(d.account_id)+String(d.product_id)}><div className="public-distributor-main"><b>{d.display_name||d.legal_business_name}</b><small>{[d.business_city_name,d.business_district_name,d.business_state_name].filter(Boolean).join(", ")||"Business location not supplied"}</small>{d.public_address&&<small>{d.public_address}</small>}{d.public_phone&&<small>Phone: {d.public_phone}</small>}{d.is_sponsored&&<span className="public-sponsored-label">Sponsored listing</span>}</div><div className="public-distributor-actions">{d.public_phone&&<a href={"tel:"+String(d.public_phone).replace(/[^0-9+]/g,"")} onClick={()=>void trackDistributorEvent(String(d.account_id),"call_click",String(p.id)).catch(()=>{})}>Call</a>}{d.public_whatsapp&&<a href={"https://wa.me/"+String(d.public_whatsapp).replace(/[^0-9]/g,"")} target="_blank" rel="noreferrer" onClick={()=>void trackDistributorEvent(String(d.account_id),"whatsapp_click",String(p.id)).catch(()=>{})}>WhatsApp</a>}</div></div>)}</div>})()}</article>})}</section>}
    {selectedProduct&&<section className="public-substitute-panel"><p className="eyebrow">COMPOSITION MATCH</p><h2>Substitutes for {selectedProduct.name}</h2><p>{Array.isArray(selectedProduct.structured_composition)&&selectedProduct.structured_composition.length?selectedProduct.structured_composition.map((x:any)=>`${x.ingredient_name} ${x.strength_value??""} ${x.strength_unit||""}`).join(" + "):selectedProduct.composition||"Structured composition is not available."}</p>{substituteLoading?<p>Checking exact composition matches…</p>:substitutes.length===0?<p>No verified substitute with the same complete composition, dosage form and release type is currently listed.</p>:substitutes.map((p:any)=><article className="public-product-card" key={p.product_id}><div><b>{p.product_name}</b><small>{p.company_name} · {p.dosage_form||"Form not specified"} · {p.release_type||"Release type not specified"}</small><p>{p.composition}</p></div><span className="public-verified-label">Verified</span></article>)}</section>}
    <div className="public-benefits"><div><CheckCircle2/><b>Clear distributor details</b><small>Call or WhatsApp the right business.</small></div><div><MapPin/><b>City-wise results</b><small>See who serves your location.</small></div><div><ShieldCheck/><b>Reviewed listings</b><small>Verification status is displayed clearly on each listing.</small></div></div></main><footer className="public-footer">Pharma Grid · Gujarat first, designed to expand across India</footer></div>;
}

function PublicApp(){
  const [search,setSearch]=useState("");
  const [searchType,setSearchType]=useState("All");
  const [route,setRoute]=useState<PublicRoute|null>(()=>{const value=new URLSearchParams(window.location.search).get("route");return parsePublicRoute(value||window.location.pathname);});
  const [directory,setDirectory]=useState<ReturnType<typeof parseDirectoryPath>>(()=>{const value=new URLSearchParams(window.location.search).get("route");return parseDirectoryPath(value||window.location.pathname);});
  useEffect(()=>{
    const params=new URLSearchParams(window.location.search);
    const value=params.get("route");
    if(value){const path=value.startsWith("/")?value:"/"+value;const nextRoute=parsePublicRoute(path);const nextDirectory=parseDirectoryPath(path);window.history.replaceState({pharmaGrid:true,workspace:"retailer"},"",path);setRoute(nextRoute);setDirectory(nextDirectory);}
    else if(params.get("home")==="1"){window.history.replaceState({pharmaGrid:true,workspace:"retailer"},"","/");setRoute(null);setDirectory(null);}
    const onPop=()=>{setRoute(parsePublicRoute(window.location.pathname));setDirectory(parseDirectoryPath(window.location.pathname));};
    window.addEventListener("popstate",onPop);
    return ()=>window.removeEventListener("popstate",onPop);
  },[]);
  const switchWorkspace=(workspace:Workspace)=>{window.location.href=workspace==="admin"?"/admin/":workspace==="distributor"?"/distributor/":"/";};
  if(route)return <PublicRecordPage route={route}/>;
  if(directory)return <PublicDirectoryPage kind={directory[0]} title={directory[1]}/>;
  return <PublicWorkspace search={search} setSearch={setSearch} searchType={searchType} setSearchType={setSearchType} onSwitch={switchWorkspace}/>;
}
export default PublicApp;
