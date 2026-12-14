import { useEffect, useState } from "react";
import { Search, CheckCircle2, MapPin, ShieldCheck } from "lucide-react";
import { fetchPublicDirectoryRecord, fetchPublicProductSubstitutes, fetchPublicProductDistributors, searchPublicDirectory, trackDistributorEvent } from "./supabase";

type Workspace = "retailer" | "distributor" | "admin";
type PublicRoute={kind:"product"|"company"|"division"|"brand"|"distributor"|"composition"|"city";slug:string};
type DirectoryKind="company"|"division"|"brand"|"product"|"distributor";
const DIRECTORY_ITEMS:[DirectoryKind,string,string][]=[["company","Companies","/companies/"],["division","Divisions","/divisions/"],["brand","Brands","/brands/"],["product","Products","/products/"],["distributor","Distributors","/distributors/"]];
function PublicFooter(){
 return <footer className="public-footer">
  <div className="footer-main">
   <div className="footer-brand-block">
    <a className="footer-brand" href="/"><img src="/Pharma%20Grid.png" alt="Pharma Grid logo"/><span><b>Pharma Grid</b><small>Pharmaceutical Directory &amp; Distribution Network</small></span></a>
    <p>Connecting retailers, pharmaceutical companies and distributors through a structured business directory.</p>
    <small className="footer-copyright">© {new Date().getFullYear()} Pharma Grid. All rights reserved.</small>
   </div>
   <div className="footer-column"><h3>Explore directory</h3><a href="/products/">Products</a><a href="/distributors/">Distributors</a><a href="/companies/">Companies</a><a href="/divisions/">Divisions</a><a href="/brands/">Brands</a></div>
   <div className="footer-column footer-contact"><h3>Contact &amp; support</h3><a href="tel:+918980043357">+91 89800 43357</a><a href="mailto:deepthacker9666@gmail.com">deepthacker9666@gmail.com</a><p>Shop No. 2, K.R. Mansions,<br/>Near Bus Station, Baroi Road,<br/>Mundra, Kutch, Gujarat – 370421</p><p><b>Working hours</b><br/>10:00 AM – 6:00 PM</p></div>
   <div className="footer-column"><h3>Policies &amp; information</h3><a href="/contact/">Contact Us</a><a href="/privacy-policy/">Privacy Policy</a><a href="/terms/">Terms of Use</a><a href="/disclaimer/">Disclaimer</a><a href="/listing-policy/">Listing Policy</a><a href="/grievance/">Grievance Redressal</a></div>
  </div>
 </footer>;
}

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
  return <div className="public-shell"><header className="public-header"><a className="public-brand" href="/"><img src="/Pharma%20Grid.png" alt="Pharma Grid"/><b>Pharma Grid</b></a><nav className="public-links"><a className={window.location.pathname==="/"?"is-current":""} href="/">Search</a>{DIRECTORY_ITEMS.map(item=><a className={window.location.pathname===item[2]?"is-current":""} key={item[0]} href={item[2]}>{item[1]}</a>)}<a className={window.location.pathname.startsWith("/distributor")?"is-current":""} href="/distributor/">Distributor portal</a><a className={"nav-admin-link "+(window.location.pathname.startsWith("/admin")?"is-current":"")} href="/admin/">Admin</a></nav></header><main className="public-detail-wrap"><div className="public-breadcrumb"><a href="/">Home</a><span>/</span><span>{route.kind}</span><span>/</span><b>{title}</b></div>{loading?<div className="public-detail-card"><p>Loading directory record…</p></div>:error?<div className="public-detail-card"><p className="eyebrow">DIRECTORY RECORD</p><h1>{title}</h1><p>{error}</p><a className="primary-button" href="/">Back to search</a></div>:<><section className="public-detail-hero"><p className="eyebrow">PHARMA GRID DIRECTORY · {route.kind.toUpperCase()}</p><h1>{title}</h1><p>Directory information and verified relationships, where available.</p><span className={(record?.verification_status==="verified"||record?.verification_label==="Account approved")?"public-verified-label":"public-unverified-label"}>{record?.verification_status==="verified"?"Verified":record?.verification_label||("Verification status: "+(record?.verification_status||"Not stated"))}</span></section>{(route.kind==="company"&&record?.company_description||route.kind==="division"&&record?.division_description||route.kind==="brand"&&record?.brand_description||route.kind==="product"&&record?.product_description||route.kind==="distributor"&&record?.business_description)&&<section className="public-detail-card public-about-card"><h2>About {title}</h2><p>{record?.company_description||record?.division_description||record?.brand_description||record?.product_description||record?.business_description}</p></section>}<section className="public-detail-card"><h2>Overview</h2><div className="public-detail-grid">{fields.filter(([,value])=>value!==undefined&&value!==null&&value!=="").map(([label,value])=><div className="public-detail-field" key={String(label)}><small>{label}</small><p>{String(value)}</p></div>)}</div></section>{route.kind==="distributor"&&<section className="public-detail-card"><h2>Contact this distributor</h2><div className="public-profile-actions">{record?.public_phone&&<a href={"tel:"+String(record.public_phone).replace(/[^0-9+]/g,"")}>Call {record.public_phone}</a>}{record?.public_whatsapp&&<a href={"https://wa.me/"+String(record.public_whatsapp).replace(/[^0-9]/g,"")} target="_blank" rel="noreferrer">WhatsApp</a>}{record?.public_email&&<a href={"mailto:"+record.public_email}>Email</a>}{(record?.website_url||record?.website)&&<a href={record.website_url||record.website} target="_blank" rel="noreferrer">Website</a>}</div><p className="public-profile-note">Only contact details explicitly shared for public display are shown here.</p></section>}{route.kind==="product"&&<section className="public-detail-card"><h2>Composition substitutes</h2>{substituteLoading?<p>Checking exact composition matches…</p>:substitutes.length===0?<p>No exact verified substitute is currently listed for this product.</p>:<div className="public-directory-list">{substitutes.map((item:any)=><a className="public-directory-row" key={item.product_id} href={"/product/"+publicSlug(item.product_name)+"/"}><b>{item.product_name}</b><small>{[item.company_name,item.dosage_form,item.release_type].filter(Boolean).join(" · ")}</small><span>{item.composition||"Composition match"}</span></a>)}</div>}</section>}{relatedLinks.length>0&&<section className="public-detail-card"><h2>Related directory records</h2><div className="public-related-links">{relatedLinks.map(link=><a key={link.kind} href={"/"+link.kind+"/"+publicSlug(link.name)+"/"}><small>{link.kind}</small><b>{link.name}</b><span>View profile →</span></a>)}</div></section>}</>}</main><PublicFooter/></div>;
}

function PublicDirectoryPage({kind,title}:{kind:DirectoryKind;title:string}){
  const [query,setQuery]=useState("");const [rows,setRows]=useState<any[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [offset,setOffset]=useState(0);
  const load=async(term=query,nextOffset=0)=>{setLoading(true);setError("");try{const found=await searchPublicDirectory(kind==="product"?"Product":kind==="distributor"?"Distributor":kind==="company"?"Company":kind==="division"?"Division":"Brand",term,nextOffset);setRows(Array.isArray(found)?found:[]);setOffset(nextOffset);}catch(e){setError(e instanceof Error?e.message:"Directory could not be loaded.");}finally{setLoading(false);}};
  useEffect(()=>{void load("");},[kind]);
  return <div className="public-shell"><header className="public-header"><a className="public-brand" href="/"><img src="/Pharma%20Grid.png" alt="Pharma Grid"/><b>Pharma Grid</b></a><nav className="public-links"><a className={window.location.pathname==="/"?"is-current":""} href="/">Search</a>{DIRECTORY_ITEMS.map(item=><a className={window.location.pathname===item[2]?"is-current":""} key={item[0]} href={item[2]}>{item[1]}</a>)}</nav></header><main className="public-detail-wrap"><div className="public-breadcrumb"><a href="/">Home</a><span>/</span><b>{title}</b></div><section className="public-detail-hero"><p className="eyebrow">PHARMA GRID DIRECTORY</p><h1>{title}</h1><p>Explore published directory records. Verification status is displayed separately and does not hide unverified records.</p></section><section className="public-detail-card"><div className="directory-search-bar"><input value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")void load(query,0);}} placeholder={"Search "+title.toLowerCase()+"…"} /><button onClick={()=>void load(query,0)}>Search</button></div>{loading?<p>Loading {title.toLowerCase()}…</p>:error?<p>{error}</p>:rows.length===0?<p>No records found. Try another search term.</p>:<div className="public-directory-list">{rows.map((row:any)=>{const name=row.name||row.display_name||row.legal_business_name||"Directory record";const slug=publicSlug(name);const meta=kind==="distributor"?[row.business_city_name,row.business_district_name,row.business_state_name].filter(Boolean).join(", "):[row.company_name,row.headquarters_city,row.dosage_form].filter(Boolean).join(" · ");const href="/"+kind+"/"+slug+"/";const status=row.verification_status==="verified"||row.verification_status==="account_approved"||row.verification_label==="Account approved"?"Verified / approved":"Unverified";return <a className="public-directory-row" href={href} key={row.id||row.account_id||slug}><b>{name}</b><small>{meta||title.slice(0,-1)}</small><span>{kind==="product"?(row.composition||row.generic_name||"Product profile"):kind==="distributor"?(row.business_description||"Distributor profile"):row.company_description||row.description||"Open profile for details"}</span><em>{status}</em></a>;})}</div>}{!loading&&!error&&kind!=="distributor"&&(offset>0||rows.length===100)&&<div className="directory-pagination"><button className="outline-button" disabled={offset===0} onClick={()=>void load(query,Math.max(0,offset-100))}>Previous</button><span>Showing {offset+1}–{offset+rows.length}</span><button className="outline-button" disabled={rows.length<100} onClick={()=>void load(query,offset+100)}>Next</button></div>}</section></main><PublicFooter/></div>;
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
  const [substituteCounts,setSubstituteCounts]=useState<Record<string,number>>({});
  const [substituteCountsLoading,setSubstituteCountsLoading]=useState(false);
  const [locationField,setLocationField]=useState<"all"|"city"|"district"|"state">("all");
  const [locationQuery,setLocationQuery]=useState("");
  const runSearch=async()=>{
    if(!search.trim()){setSearchError("Enter a product name or active ingredient.");setResults([]);return;}
    setLoading(true);setSearchError("");setSubmitted(true);setSelectedProduct(null);setSubstitutes([]);setDistributorRows([]);setSubstituteCounts({});
    try{
      const found=await searchPublicDirectory(searchType,search.trim());
      const rows=Array.isArray(found)?found:[];setResults(rows);
      const productIds=rows.filter((row:any)=>(row.record_type||"product")==="product").map((row:any)=>String(row.id)).filter(Boolean);
      if(productIds.length){const [listings]=await Promise.all([fetchPublicProductDistributors(productIds)]);setDistributorRows(Array.isArray(listings)?listings:[]);setSubstituteCountsLoading(true);const counts=await Promise.all(productIds.map(async(id:string)=>{try{const matches=await fetchPublicProductSubstitutes(id);return [id,Array.isArray(matches)?matches.length:0] as const;}catch{return [id,0] as const;}}));setSubstituteCounts(Object.fromEntries(counts));setSubstituteCountsLoading(false);}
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
    {submitted&&<section className="public-product-results"><h2>Directory results</h2>{loading?<p>Searching the public directory…</p>:results.length===0?<p>No public directory record found for this search.</p>:results.map((p:any)=>{const kind=p.record_type||"product";const name=p.name||p.legal_business_name||"Directory record";const productStrength=[p.strength_text||([p.strength_value,p.strength_unit].filter(Boolean).join(" "))].filter(Boolean)[0]||"";const meta=kind==="product"?[p.company_name,p.brand_name,productStrength,p.dosage_form||"Form not supplied",p.release_type||"Release type not supplied"].filter(Boolean).join(" · "):kind==="distributor"?[p.business_city_name,p.business_district_name,p.business_state_name].filter(Boolean).join(", "):[p.headquarters_city,p.headquarters_country,p.company_name].filter(Boolean).join(" · ");const detail=kind==="product"?(Array.isArray(p.structured_composition)&&p.structured_composition.length?p.structured_composition.map((x:any)=>`${x.ingredient_name} ${x.strength_value??""} ${x.strength_unit||""}${x.salt_form?" ("+x.salt_form+")":""}`).join(" + "):p.composition||p.generic_name||"Composition not yet supplied"):p.description||p.official_website_url||"Open this directory profile for available details.";{kind==="product"?(()=>{const matches=distributorRows.filter((d:any)=>String(d.product_id)===String(p.id));const eligible=matches.filter((d:any)=>{if(!locationQuery.trim())return true;const key=locationField==="city"?"business_city_name":locationField==="district"?"business_district_name":locationField==="state"?"business_state_name":"";const haystack=key?d[key]:[d.business_city_name,d.business_district_name,d.business_state_name].filter(Boolean).join(" ");return String(haystack||"").toLowerCase().includes(locationQuery.trim().toLowerCase());});const verified=p.verification_status==="verified";return <article className="public-product-card public-product-card-compact" key={p.id||kind+"-"+name}><div className="compact-product-main"><div className="compact-product-heading">{p.verification_status&&<span className={verified?"public-verified-label":"public-unverified-label"}>{verified?"Verified":p.verification_status==="account_approved"?"Account approved":"Unverified"}</span>}<a className="public-product-title-link" href={"/product/"+publicSlug(name)+"/"}>{name}</a></div><small className="compact-product-company">{p.company_name||"Company not supplied"}</small><div className="compact-product-availability"><span>Substitutes: <b>{substituteCountsLoading&&!Object.prototype.hasOwnProperty.call(substituteCounts,String(p.id))?"…":(substituteCounts[String(p.id)]||0)}</b> Available</span><span>Distributors: <b>{eligible.length}</b> Available</span></div></div></article>;})():<article className="public-product-card" key={p.id||kind+"-"+name}><div><a className="public-product-title-link" href={"/"+kind+"/"+publicSlug(name)+"/"}>{name}</a><small>{meta||kind.charAt(0).toUpperCase()+kind.slice(1)}</small><p>{detail}</p></div>{p.verification_status&&<span className={p.verification_status==="verified"||p.verification_status==="account_approved"?"public-verified-label":"public-unverified-label"}>{p.verification_status==="verified"?"Verified":p.verification_status==="account_approved"?"Account approved":"Unverified"}</span>}</article>}})}</section>}
    {selectedProduct&&<section className="public-substitute-panel"><p className="eyebrow">COMPOSITION MATCH</p><h2>Substitutes for {selectedProduct.name}</h2><p>{Array.isArray(selectedProduct.structured_composition)&&selectedProduct.structured_composition.length?selectedProduct.structured_composition.map((x:any)=>`${x.ingredient_name} ${x.strength_value??""} ${x.strength_unit||""}`).join(" + "):selectedProduct.composition||"Structured composition is not available."}</p>{substituteLoading?<p>Checking exact composition matches…</p>:substitutes.length===0?<p>No verified substitute with the same complete composition, dosage form and release type is currently listed.</p>:substitutes.map((p:any)=><article className="public-product-card" key={p.product_id}><div><b>{p.product_name}</b><small>{p.company_name} · {p.dosage_form||"Form not specified"} · {p.release_type||"Release type not specified"}</small><p>{p.composition}</p></div><span className="public-verified-label">Verified</span></article>)}</section>}
    <div className="public-benefits"><div><CheckCircle2/><b>Clear distributor details</b><small>Call or WhatsApp the right business.</small></div><div><MapPin/><b>City-wise results</b><small>See who serves your location.</small></div><div><ShieldCheck/><b>Reviewed listings</b><small>Verification status is displayed clearly on each listing.</small></div></div></main><PublicFooter/></div>;
}


type LegalPageKey = "contact"|"privacy"|"terms"|"disclaimer"|"listing-policy"|"grievance";
const LEGAL_PAGES:Record<LegalPageKey,{title:string;intro:string;sections:{heading:string;body:string[]}[]}> = {
 contact:{title:"Contact Us",intro:"Contact the Pharma Grid team for platform support, directory corrections, business enquiries, privacy requests or grievance escalation.",sections:[
 {heading:"General and platform enquiries",body:["Email: deepthacker9666@gmail.com","Business address: Shop No. 2, K.R. Mansions, Near Bus Station, Baroi Road, Mundra, Kutch, Gujarat – 370421","Phone: +91 89800 43357","Support hours: 10:00 AM to 6:00 PM"]},
 {heading:"Directory corrections and listing requests",body:["If you notice an incorrect company, division, brand, product or distributor listing, contact us with the page URL, the correct information and supporting public or official source material.","For urgent safety, impersonation, ownership or unlawful-content concerns, use the grievance contact details that will be published here once provided."]},
 {heading:"Business and partnership enquiries",body:["For distributor onboarding, company data partnerships, sponsorship enquiries or platform collaboration, contact: deepthacker9666@gmail.com."]},
 {heading:"Before publication",body:["Pharma Grid is owned and operated by Deep Thacker as an individual. Operating location: Mundra, Kachchh, Gujarat, India. Postal address: Shop No. 2, K.R. Mansions, Near Bus Station, Baroi Road, Mundra, Kutch, Gujarat – 370421."]}
 ]},
 privacy:{title:"Privacy Policy",intro:"This notice explains how Pharma Grid may collect, use, disclose and protect information when people browse the directory or use its retailer, distributor and administrative services.",sections:[
 {heading:"1. Who operates Pharma Grid",body:["Pharma Grid is an information and business-discovery directory intended to help retailers find pharmaceutical companies, products and distributors. Pharma Grid is owned and operated by Deep Thacker as an individual from Mundra, Kachchh, Gujarat, India. Privacy contact: deepthacker9666@gmail.com. Postal correspondence address: Shop No. 2, K.R. Mansions, Near Bus Station, Baroi Road, Mundra, Kutch, Gujarat – 370421."]},
 {heading:"2. Information we may collect",body:["Account and business information supplied during registration, such as name, business name, business contact details, address, city, PIN code, GST or licence information where requested for verification.","Directory submissions, product and distributorship claims, corrections, supporting documents and communications sent to the platform.","Technical and usage information such as device/browser details, log data, approximate location derived from submitted location fields, and interaction events needed to operate, secure and improve the service.","Information displayed publicly is limited to fields designated for public display. Private verification documents and restricted account information are not intended for public display."]},
 {heading:"3. Purposes and lawful handling",body:["We use information to operate user accounts, maintain directory records, process submissions and claims, verify business relationships, respond to enquiries, prevent misuse, maintain security, comply with legal obligations and improve platform performance.","We will identify the applicable legal basis and provide any additional notices or consent flows required by applicable Indian data-protection law before collecting or using personal data for a new purpose."]},
 {heading:"4. Public directory information",body:["Business and directory information may be visible to visitors where submitted for public listing or obtained from public/official sources. Public visibility does not mean that a record has been independently verified or endorsed. Verification status is displayed separately where available.","Do not submit personal, confidential or sensitive information in a public description or listing field."]},
 {heading:"5. Sharing and service providers",body:["Information may be processed by hosting, database, authentication, communications, analytics and security providers engaged to operate the platform, and may be disclosed where required by law or necessary to protect users and the platform.","We do not offer personal information for sale. Any additional third-party integrations and their purposes will be identified here as the platform's services are finalised."]},
 {heading:"6. Retention and security",body:["Information is retained only for as long as reasonably required for the purposes described above, legitimate operational needs, dispute handling and legal obligations. Retention periods for account, transaction, verification and audit records will be specified in the final policy.","We use reasonable technical and organisational safeguards. No internet transmission or storage system can be guaranteed to be completely secure."]},
 {heading:"7. Your choices and requests",body:["Subject to applicable law, you may request access, correction, updating, erasure or withdrawal of consent where relevant by contacting deepthacker9666@gmail.com. We may need to verify your identity and may retain information where legally permitted or required.","You may also contact us to request correction or removal of a public directory entry, providing the relevant URL and evidence of authority or error."]},
 {heading:"8. Children and health information",body:["Pharma Grid is a business directory, not a service intended for children. Do not submit patient records, prescriptions, medical histories or other personal health information."]},
 {heading:"9. Changes and contact",body:["We may update this policy when platform features or legal requirements change. The effective date and version history will be shown here after the operator details and final policy are approved.","Privacy contact: deepthacker9666@gmail.com · Shop No. 2, K.R. Mansions, Near Bus Station, Baroi Road, Mundra, Kutch, Gujarat – 370421."]}
 ]},
 terms:{title:"Terms of Use",intro:"These terms govern access to and use of Pharma Grid's public directory, retailer services, distributor portal and related features.",sections:[
 {heading:"1. Nature of the platform",body:["Pharma Grid is a directory and business-discovery platform. Unless expressly stated otherwise, it is not a pharmaceutical manufacturer, stockist, wholesaler, retailer, marketplace seller, medical practitioner or dispensing pharmacy, and it does not itself sell, supply or dispense medicines."]},
 {heading:"2. Eligibility and accounts",body:["You must provide accurate information, keep account credentials secure and use the platform only for lawful business purposes. You are responsible for activity performed through your account and must promptly report suspected unauthorised access to deepthacker9666@gmail.com.","Account approval, business verification, distributorship approval and publication status are separate platform decisions. A visible or unverified listing is not a certification, endorsement or proof of authorisation."]},
 {heading:"3. User submissions",body:["You must have the right and authority to submit business details, product information, logos, documents and distributorship claims. Submissions must be accurate, current, lawful and not misleading or infringing.","You grant the platform permission to host, format, display and use submitted material to operate and promote the directory, subject to your settings, applicable law and any separate agreement."]},
 {heading:"4. Directory information and third parties",body:["Listings may be supplied by users, businesses, public sources or data partners. Information may be incomplete, outdated or inaccurate. Users must independently confirm identity, licences, product details, stock, prices, credit terms, delivery and authority before transacting.","Any transaction or communication between retailers, distributors, companies or other third parties is between those parties. Pharma Grid is not a party to such transaction unless a separate written agreement expressly says otherwise."]},
 {heading:"5. Acceptable use",body:["Do not use the platform for unlawful trade, counterfeit or unlicensed products, fraud, impersonation, scraping that disrupts the service, unauthorised access, malware, harassment or submission of false claims.","Do not upload patient data, prescriptions or confidential personal health information."]},
 {heading:"6. Intellectual property and reports",body:["Platform software, branding and original content are protected by applicable intellectual-property laws. User-submitted materials remain subject to the rights of their owners.","Report suspected infringement, inaccurate listings or unlawful content through deepthacker9666@gmail.com, with the relevant URL and supporting details."]},
 {heading:"7. Suspension and changes",body:["We may restrict, suspend, correct or remove accounts or listings where reasonably necessary for security, legal compliance, policy enforcement or investigation of a credible complaint. We may modify platform features and these terms, subject to applicable law."]},
 {heading:"8. Disclaimers and liability",body:["The platform is provided on an 'as available' basis. To the extent permitted by law, we do not warrant uninterrupted availability, completeness or accuracy of third-party listings, and disclaim liability for independent third-party dealings. Nothing in these terms excludes liability that cannot lawfully be excluded."]},
 {heading:"9. Governing law and contact",body:["These terms are governed by the laws of India. The appropriate courts and dispute-resolution venue will be specified after the operator's registered address and legal entity details are confirmed: [JURISDICTION / VENUE TO BE CONFIRMED].","Questions: deepthacker9666@gmail.com."]}
 ]},
 disclaimer:{title:"Disclaimer",intro:"Important information about the scope, accuracy and use of information published on Pharma Grid.",sections:[
 {heading:"Directory information only",body:["Pharma Grid provides business-directory, product-reference and distributor-discovery information. It is not a medical advice service, prescribing service, pharmacy, drug wholesaler or seller of medicines."]},
 {heading:"No medical advice",body:["Product names, compositions, strengths and dosage forms are displayed for identification and directory purposes only. They must not be used to diagnose, prescribe, select treatment, determine dosage or replace advice from a qualified healthcare professional.","Never substitute one medicine for another solely because a directory search displays a composition or similarity match. Confirm the complete formulation, strength, dosage form, release characteristics, regulatory status and suitability with a qualified professional."]},
 {heading:"No guarantee of stock or authorisation",body:["A distributor listing does not guarantee stock availability, price, delivery, geographic service, credit terms or current licence status. Contact the business and independently verify relevant licences and authorisations before placing an order.","Verification labels describe the platform's recorded review status only. They are not a government approval, regulatory certification or guarantee."]},
 {heading:"Third-party content and external links",body:["Company, brand, product and distributor information may originate from users or third parties. Names, trademarks and logos belong to their respective owners. Inclusion does not imply sponsorship, affiliation or endorsement unless explicitly stated."]},
 {heading:"Limitation",body:["Users access and rely on directory information at their own discretion. To the extent permitted by law, Pharma Grid disclaims responsibility for loss arising from reliance on incomplete or outdated third-party information or transactions between users."]}
 ]},
 "listing-policy":{title:"Directory Listing & Content Policy",intro:"Standards for submitting, publishing, correcting and rejecting company, division, brand, product and distributor records.",sections:[
 {heading:"Publication and verification are separate",body:["Non-rejected directory records may be publicly visible while marked Unverified or Pending. Public visibility is not verification, endorsement or confirmation of regulatory compliance.","Records explicitly rejected by the platform are not intended to appear in public directory search. A record may be corrected, restricted or removed where credible evidence indicates it is false, unlawful, unsafe, infringing or otherwise unsuitable."]},
 {heading:"Accuracy and supporting evidence",body:["Submit exact business and product names, manufacturer/company relationships, ingredient strengths, dosage forms, release types and pack details where known. Use official company sources or reliable documentary evidence for corrections and claims.","Do not create duplicate records intentionally, misrepresent distributorship rights, or claim affiliation without authority. Similar product names with different strengths or formulations must not be represented as identical."]},
 {heading:"Regulated products and prohibited content",body:["Do not submit counterfeit, recalled, prohibited, unlicensed or unlawfully marketed products, or content that promotes unlawful supply. Do not upload patient information, prescriptions or confidential health records.","Pharma Grid does not authorise the sale or supply of any medicine through a directory listing. Users remain responsible for compliance with applicable drug, pharmacy, advertising and other laws."]},
 {heading:"Corrections, complaints and removal",body:["Send the listing URL, requested correction, explanation and supporting evidence to deepthacker9666@gmail.com. We may request proof of identity or authority before changing a record.","We may label a record as disputed, request additional evidence, restrict visibility or reject/remove content while reviewing a credible complaint."]}
 ]},
 grievance:{title:"Grievance Redressal",intro:"A channel for complaints concerning directory accuracy, privacy, impersonation, intellectual property, unlawful content or platform conduct.",sections:[
 {heading:"Grievance officer / contact",body:["Name: Deep Thacker","Designation: Platform owner and operator (individual). Any statutory grievance-officer designation will be confirmed if applicable.","Email: deepthacker9666@gmail.com","Postal address: Shop No. 2, K.R. Mansions, Near Bus Station, Baroi Road, Mundra, Kutch, Gujarat – 370421.","Working days and hours: 10:00 AM to 6:00 PM; working days to be confirmed."]},
 {heading:"How to submit a complaint",body:["Include your name and contact details, the relevant page URL or record ID, a clear description of the issue, the action requested and supporting documents or evidence.","For a privacy request, identify the personal data concerned and the right or action you are seeking. For an intellectual-property complaint, identify the protected work or mark and explain your authority to act."]},
 {heading:"Acknowledgement and resolution",body:["We will acknowledge and handle grievances within the timelines required by applicable law. The final operational process, escalation route and statutory response timelines will be confirmed when the platform operator and grievance officer details are supplied.","We may request additional information to verify the complaint and may restrict a disputed listing while reviewing it. Submitting a complaint does not guarantee removal."]}
 ]}
};
function LegalPage({page}:{page:LegalPageKey}){
 const data=LEGAL_PAGES[page];
 useEffect(()=>{document.title=data.title+" | Pharma Grid";const meta=document.querySelector('meta[name="description"]') as HTMLMetaElement|null;if(meta)meta.content=data.intro;},[page]);
 return <div className="public-shell"><header className="public-header"><a className="public-brand" href="/"><img src="/Pharma%20Grid.png" alt="Pharma Grid"/><b>Pharma Grid</b></a><nav className="public-links"><a href="/">Search</a>{DIRECTORY_ITEMS.map(item=><a key={item[0]} href={item[2]}>{item[1]}</a>)}<a href="/contact/">Contact</a></nav></header><main className="legal-page-wrap"><div className="public-breadcrumb"><a href="/">Home</a><span>/</span><b>{data.title}</b></div><section className="legal-page-hero"><p className="eyebrow">PHARMA GRID · INFORMATION</p><h1>{data.title}</h1><p>{data.intro}</p><small>Last updated: 14 December 2026</small></section>{data.sections.map((section)=><section className="legal-page-section" key={section.heading}><h2>{section.heading}</h2>{section.body.map((paragraph,i)=><p key={i}>{paragraph}</p>)}</section>)}<p className="legal-draft-note">This page contains operator-specific placeholders and must be completed and reviewed before being treated as final legal notice.</p></main><PublicFooter/></div>;
}
function parseLegalPage(path:string):LegalPageKey|null{
 const clean=path.split("?")[0].replace(/\/+$/,"").toLowerCase();
 const map:Record<string,LegalPageKey>={"/contact":"contact","/privacy-policy":"privacy","/terms":"terms","/disclaimer":"disclaimer","/listing-policy":"listing-policy","/grievance":"grievance"};
 return map[clean]||null;
}

function PublicApp(){
  const [search,setSearch]=useState("");
  const [searchType,setSearchType]=useState("All");
  const [route,setRoute]=useState<PublicRoute|null>(()=>{const value=new URLSearchParams(window.location.search).get("route");return parsePublicRoute(value||window.location.pathname);});
  const [directory,setDirectory]=useState<ReturnType<typeof parseDirectoryPath>>(()=>{const value=new URLSearchParams(window.location.search).get("route");return parseDirectoryPath(value||window.location.pathname);});
  const [legalPage,setLegalPage]=useState<LegalPageKey|null>(()=>parseLegalPage(window.location.pathname));
  useEffect(()=>{
    const params=new URLSearchParams(window.location.search);
    const value=params.get("route");
    if(value){const path=value.startsWith("/")?value:"/"+value;const nextRoute=parsePublicRoute(path);const nextDirectory=parseDirectoryPath(path);window.history.replaceState({pharmaGrid:true,workspace:"retailer"},"",path);setRoute(nextRoute);setDirectory(nextDirectory);setLegalPage(parseLegalPage(path));}
    else if(params.get("home")==="1"){window.history.replaceState({pharmaGrid:true,workspace:"retailer"},"","/");setRoute(null);setDirectory(null);setLegalPage(null);}
    const onPop=()=>{setRoute(parsePublicRoute(window.location.pathname));setDirectory(parseDirectoryPath(window.location.pathname));setLegalPage(parseLegalPage(window.location.pathname));};
    window.addEventListener("popstate",onPop);
    return ()=>window.removeEventListener("popstate",onPop);
  },[]);
  const switchWorkspace=(workspace:Workspace)=>{window.location.href=workspace==="admin"?"/admin/":workspace==="distributor"?"/distributor/":"/";};
  if(legalPage)return <LegalPage page={legalPage}/>;
  if(route)return <PublicRecordPage route={route}/>;
  if(directory)return <PublicDirectoryPage kind={directory[0]} title={directory[1]}/>;
  return <PublicWorkspace search={search} setSearch={setSearch} searchType={searchType} setSearchType={setSearchType} onSwitch={switchWorkspace}/>;
}
export default PublicApp;
