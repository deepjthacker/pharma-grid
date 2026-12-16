import { useEffect, useState } from "react";
import { Search, Phone, MapPin, MessageCircle, Mail, Globe, Share2, Copy, Download } from "lucide-react";
import { fetchPublicDirectoryRecord, fetchPublicProductSubstitutes, fetchPublicProductDistributors, fetchPublicLocationOptions, searchPublicDirectory, fetchPublicCompanyDistributors, fetchPublicEntityProducts, fetchPublicDirectoryStats, fetchPublicCityDistributors } from "./supabase";

type Workspace = "retailer" | "distributor" | "admin";
type PublicRoute={kind:"product"|"company"|"division"|"brand"|"distributor"|"composition"|"city";slug:string};
type DirectoryKind="company"|"division"|"brand"|"product"|"distributor";
const DIRECTORY_ITEMS:[DirectoryKind,string,string][]=[["company","Companies","/companies/"],["division","Divisions","/divisions/"],["brand","Brands","/brands/"],["product","Products","/products/"],["distributor","Distributors","/distributors/"]];
function PublicFooter(){
 return <footer className="public-footer">
  <div className="footer-main">
   <div className="footer-brand-block">
    <a className="footer-brand" href="/"><img src="/favicon.png" alt="" aria-hidden="true"/><span><b>Pharma Grid</b><small>Pharmaceutical Directory &amp; Distribution Network</small></span></a>
    <p>Connecting retailers, pharmaceutical companies and distributors through a structured business directory.</p>
    <small className="footer-copyright">© {new Date().getFullYear()} Pharma Grid. All rights reserved.</small>
   </div>
   <div className="footer-column"><h2>Explore directory</h2><a href="/products/">Products</a><a href="/distributors/">Distributors</a><a href="/companies/">Companies</a><a href="/divisions/">Divisions</a><a href="/brands/">Brands</a></div>
   <div className="footer-column footer-contact"><h2>Contact &amp; support</h2><a href="tel:+918980043357">+91 89800 43357</a><a href="mailto:deepthacker9666@gmail.com">deepthacker9666@gmail.com</a><p>Shop No. 2, K.R. Mansions,<br/>Near Bus Station, Baroi Road,<br/>Mundra, Kutch, Gujarat – 370421</p><p><b>Working hours</b><br/>10:00 AM – 6:00 PM</p></div>
   <div className="footer-column"><h2>Policies &amp; information</h2><a href="/contact/">Contact Us</a><a href="/privacy-policy/">Privacy Policy</a><a href="/terms/">Terms of Use</a><a href="/disclaimer/">Disclaimer</a><a href="/listing-policy/">Listing Policy</a><a href="/grievance/">Grievance Redressal</a></div>
  </div>
 </footer>;
}

function parseDirectoryPath(path:string){const key=path.split("/").filter(Boolean).join("/").toLowerCase();return DIRECTORY_ITEMS.find((item)=>item[2].split("/").filter(Boolean).join("/")===key)||null;}
function parsePublicRoute(path:string):PublicRoute|null{
  const match=path.match(/^\/(product|company|division|brand|distributor|composition|city)\/([^/]+)\/?$/i);
  return match?{kind:match[1].toLowerCase() as PublicRoute["kind"],slug:decodeURIComponent(match[2])}:null;
}
function publicSlug(value:string){return value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");}
function MarketingShareTools({title,kind,details,url}:{title:string;kind:string;details:string[];url:string}){
 const [busy,setBusy]=useState(false);const [message,setMessage]=useState("");
 const copyLink=async()=>{try{await navigator.clipboard.writeText(url);setMessage("Profile link copied.");}catch{setMessage("Copy this profile link: "+url);}};
 const makeImage=async()=>{
  setBusy(true);setMessage("");
  try{
   const canvas=document.createElement("canvas");canvas.width=1200;canvas.height=1500;
   const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Image canvas is unavailable.");
   const bg=ctx.createLinearGradient(0,0,1200,1500);bg.addColorStop(0,"#f4f9fb");bg.addColorStop(1,"#eaf4f4");ctx.fillStyle=bg;ctx.fillRect(0,0,1200,1500);
   const header=ctx.createLinearGradient(0,0,1200,500);header.addColorStop(0,"#0f294a");header.addColorStop(1,"#25969e");ctx.fillStyle=header;ctx.fillRect(0,0,1200,500);
   ctx.fillStyle="#ffffff";ctx.font="700 34px Arial";ctx.fillText("PHARMA GRID",76,92);
   ctx.fillStyle="#cce9e9";ctx.font="500 22px Arial";ctx.fillText("PHARMACEUTICAL DIRECTORY & DISTRIBUTION NETWORK",76,132);
   ctx.beginPath();ctx.arc(1030,125,78,0,Math.PI*2);ctx.strokeStyle="#bfe7e5";ctx.lineWidth=9;ctx.stroke();ctx.fillStyle="#ffffff";ctx.font="700 72px Arial";ctx.textAlign="center";ctx.fillText("PG",1030,150);ctx.textAlign="left";
   ctx.fillStyle="#bfe7e5";ctx.font="700 22px Arial";ctx.fillText(kind.toUpperCase()+" PROFILE",76,250);
   ctx.fillStyle="#ffffff";ctx.font="700 58px Arial";
   const words=title.split(" ");let line="",y=330;for(const word of words){const next=line?line+" "+word:word;if(ctx.measureText(next).width>1000){ctx.fillText(line,76,y);line=word;y+=72;}else line=next;}if(line)ctx.fillText(line,76,y);
   const cardY=555;ctx.fillStyle="#ffffff";ctx.shadowColor="#153b5118";ctx.shadowBlur=28;ctx.fillRect(60,cardY,1080,500);ctx.shadowBlur=0;
   ctx.fillStyle="#173c55";ctx.font="700 30px Arial";ctx.fillText("DIRECTORY DETAILS",100,cardY+65);
   ctx.fillStyle="#4f6878";ctx.font="500 27px Arial";let dy=cardY+125;
   for(const detail of details.filter(Boolean).slice(0,7)){const text=detail.length>64?detail.slice(0,61)+"…":detail;ctx.fillText("• "+text,105,dy);dy+=54;}
   ctx.fillStyle="#0f294a";ctx.font="700 24px Arial";ctx.fillText("OPEN PROFILE",100,cardY+445);
   ctx.fillStyle="#168b91";ctx.font="500 20px Arial";ctx.fillText(url,100,cardY+478);
   ctx.fillStyle="#eaf4f4";ctx.font="600 22px Arial";ctx.fillText("Visit the profile link above",760,cardY+365);
   const footerY=1120;ctx.fillStyle="#0f294a";ctx.fillRect(0,footerY,1200,380);
   ctx.fillStyle="#bfe7e5";ctx.font="700 22px Arial";ctx.fillText("DISTRIBUTOR LISTING & ONBOARDING",76,footerY+68);
   ctx.fillStyle="#ffffff";ctx.font="700 42px Arial";ctx.fillText("Deep Thacker",76,footerY+135);
   ctx.font="600 32px Arial";ctx.fillText("+91 89800 43357",76,footerY+190);
   ctx.fillStyle="#cce9e9";ctx.font="500 23px Arial";ctx.fillText("Contact for distributor listing and profile support",76,footerY+250);
   ctx.fillText("pharmagrid.online",76,footerY+315);
   return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("Could not create the marketing image.")),"image/png"));
  }finally{setBusy(false);}
 };
 const download=async()=>{try{const blob=await makeImage();const objectUrl=URL.createObjectURL(blob);const a=document.createElement("a");a.href=objectUrl;a.download="pharmagrid-"+kind+"-"+publicSlug(title)+".png";a.click();URL.revokeObjectURL(objectUrl);setMessage("Marketing image downloaded.");}catch(e){setMessage(e instanceof Error?e.message:"Image generation failed.");}};
 const share=async()=>{try{if(navigator.share){await navigator.share({title:title+" | Pharma Grid",text:"View this "+kind+" profile on Pharma Grid.",url});setMessage("Profile shared.");}else{await copyLink();}}catch(e){if(e instanceof Error&&e.name==="AbortError")return;setMessage(e instanceof Error?e.message:"Sharing failed.");}};
 return <section className="public-detail-card marketing-share-tools"><div className="marketing-share-copy"><span className="marketing-share-kicker">SHARE THIS PROFILE</span><h2>Share this {kind} profile</h2><p>Send the profile link or create a branded Pharma Grid image for sharing.</p></div><div className="marketing-share-actions"><button className="share-primary" type="button" onClick={()=>void share()}><Share2 size={16} aria-hidden="true"/>Share Profile</button><button type="button" onClick={()=>void copyLink()}><Copy size={16} aria-hidden="true"/>Copy Link</button><button type="button" onClick={()=>void download()} disabled={busy}><Download size={16} aria-hidden="true"/>{busy?"Preparing Image…":"Download Image"}</button></div>{message&&<small className="marketing-share-message" role="status">{message}</small>}</section>;
}

function phoneDigits(value:unknown){return String(value||"").replace(/\D/g,"");}
function whatsappDigits(value:unknown){const digits=phoneDigits(value);return digits.length===10?"91"+digits:digits;}
function mapSearchUrl(value:unknown){const address=String(value||"").trim();return address?"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(address):"";}

function PublicRecordPage({route}:{route:PublicRoute}){
  const [record,setRecord]=useState<any|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [substitutes,setSubstitutes]=useState<any[]>([]);
  const [substituteLoading,setSubstituteLoading]=useState(false);
  const [compositionProducts,setCompositionProducts]=useState<any[]>([]);
  const [compositionProductsLoading,setCompositionProductsLoading]=useState(false);
  const [relatedDistributors,setRelatedDistributors]=useState<any[]>([]);
  const [cityDistributors,setCityDistributors]=useState<any[]>([]);
  const [cityDistributorLoading,setCityDistributorLoading]=useState(false);
  const [relatedDistributorSource,setRelatedDistributorSource]=useState<"product_listing"|"company_relationship">("product_listing");
  const [relatedDistributorsLoading,setRelatedDistributorsLoading]=useState(false);
  const [catalogueQuery,setCatalogueQuery]=useState("");
  const [catalogueProducts,setCatalogueProducts]=useState<any[]>([]);
  const [catalogueLoading,setCatalogueLoading]=useState(false);
  const [catalogueLoaded,setCatalogueLoaded]=useState(false);
  const [expandedCompany,setExpandedCompany]=useState<string[]>([]);
  const [companyCatalogues,setCompanyCatalogues]=useState<Record<string,any[]>>({});
  const [companyCatalogueQueries,setCompanyCatalogueQueries]=useState<Record<string,string>>({});
  const [companyCatalogueLoading,setCompanyCatalogueLoading]=useState<Record<string,boolean>>({});

  useEffect(()=>{
    let active=true;setLoading(true);setError("");
    fetchPublicDirectoryRecord(route.kind,route.slug).then(async(value:any)=>{if(active){setRecord(value);if(!value)setError("This directory record could not be found or is not publicly available.");if(route.kind==="product"&&value?.id){setSubstituteLoading(true);try{const matches=await fetchPublicProductSubstitutes(String(value.id));if(active)setSubstitutes(Array.isArray(matches)?matches:[]);}catch{}finally{if(active)setSubstituteLoading(false);}}if(route.kind==="composition"&&value?.name){setCompositionProductsLoading(true);try{const matches=await searchPublicDirectory("Product",String(value.name));if(active)setCompositionProducts(Array.isArray(matches)?matches:[]);}catch{}finally{if(active)setCompositionProductsLoading(false);}}if(route.kind==="city"&&value?.name){setCityDistributorLoading(true);try{const matches=await fetchPublicCityDistributors(String(value.name));if(active)setCityDistributors(Array.isArray(matches)?matches:[]);}catch{}finally{if(active)setCityDistributorLoading(false);}}}})
      .catch((e:any)=>{if(active)setError(e instanceof Error?e.message:"This record is temporarily unavailable.");})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[route.kind,route.slug]);
  useEffect(()=>{
    let active=true;
    if((route.kind==="company"&&record?.name)||((route.kind==="brand"||route.kind==="division")&&record?.company_name)){
      setRelatedDistributorsLoading(true);
      fetchPublicCompanyDistributors(String(record.name||record.company_name),String(route.kind==="company"?record.id:record.company_id||"")).then(rows=>{if(active)setRelatedDistributors(rows);}).catch(()=>{}).finally(()=>{if(active)setRelatedDistributorsLoading(false);});
    }else if(route.kind==="product"&&record?.id){
      setRelatedDistributorsLoading(true);setRelatedDistributorSource("product_listing");
      fetchPublicProductDistributors([String(record.id)]).then(async rows=>{
        if(!active)return;
        if(Array.isArray(rows)&&rows.length){setRelatedDistributors(rows);setRelatedDistributorSource("product_listing");}
        else if(record.company_name){const companyRows=await fetchPublicCompanyDistributors(String(record.company_name),String(record.company_id||""));if(active){setRelatedDistributors(companyRows);if(companyRows.length)setRelatedDistributorSource("company_relationship");}}
        else setRelatedDistributors([]);
      }).catch(()=>{}).finally(()=>{if(active)setRelatedDistributorsLoading(false);});
    }
    return ()=>{active=false;};
  },[route.kind,record?.id,record?.name,record?.company_name]);
  const loadEntityCatalogue=async(term=catalogueQuery)=>{
    if(!record||!(route.kind==="company"||route.kind==="brand"||route.kind==="division"))return;
    setCatalogueLoading(true);
    try{const rows=await fetchPublicEntityProducts(route.kind,record,term);setCatalogueProducts(Array.isArray(rows)?rows:[]);setCatalogueLoaded(true);}
    catch{setCatalogueProducts([]);setCatalogueLoaded(true);}
    finally{setCatalogueLoading(false);}
  };
  const loadDistributorCompanyCatalogue=async(company:any)=>{
    const key=String(company.id||company.company_name||"");
    setExpandedCompany(prev=>prev.includes(key)?prev.filter(item=>item!==key):[...prev,key]);
    if(companyCatalogues[key])return;
    setCompanyCatalogueLoading(prev=>({...prev,[key]:true}));
    try{
      const rows=await fetchPublicEntityProducts("company",{id:company.company_id||null,name:company.company_name||""},companyCatalogueQueries[key]||"");
      setCompanyCatalogues(prev=>({...prev,[key]:Array.isArray(rows)?rows:[]}));
    }catch{setCompanyCatalogues(prev=>({...prev,[key]:[]}));}
    finally{setCompanyCatalogueLoading(prev=>({...prev,[key]:false}));}
  };
  const searchDistributorCompanyCatalogue=async(company:any,key:string)=>{
    setCompanyCatalogueLoading(prev=>({...prev,[key]:true}));
    try{const rows=await fetchPublicEntityProducts("company",{id:null,name:company.company_name||""},companyCatalogueQueries[key]||"");setCompanyCatalogues(prev=>({...prev,[key]:Array.isArray(rows)?rows:[]}));}
    catch{setCompanyCatalogues(prev=>({...prev,[key]:[]}));}
    finally{setCompanyCatalogueLoading(prev=>({...prev,[key]:false}));}
  };
  useEffect(()=>{
    if(route.kind!=="distributor"||!Array.isArray(record?.companies)||!record.companies.length)return;
    const companies=record.companies;
    const keys:string[]=companies.map((company:any,index:number)=>String(company.id||company.company_name||index));
    setExpandedCompany(keys);
    setCompanyCatalogueLoading(Object.fromEntries(keys.map(key=>[key,true])));
    let active=true;
    Promise.all(companies.map(async(company:any,index:number)=>{
      const key=keys[index];
      try{
        const rows=await fetchPublicEntityProducts("company",{id:company.company_id||company.id||null,name:company.company_name||""},"");
        if(active)setCompanyCatalogues(prev=>({...prev,[key]:Array.isArray(rows)?rows:[]}));
      }catch{if(active)setCompanyCatalogues(prev=>({...prev,[key]:[]}));}
      finally{if(active)setCompanyCatalogueLoading(prev=>({...prev,[key]:false}));}
    }));
    return()=>{active=false;};
  },[route.kind,record?.companies]);
  const linked=record?.distributor_accounts||record||{};
  const title=record?.name||record?.legal_business_name||linked?.legal_business_name||route.slug.replace(/-/g," ").replace(/\b\w/g,(c:string)=>c.toUpperCase());
  useEffect(()=>{
    document.title=title+" | Pharma Grid";
    let meta=document.querySelector('meta[name="description"]') as HTMLMetaElement|null;
    if(!meta){meta=document.createElement("meta");meta.name="description";document.head.appendChild(meta);}
    meta.content=route.kind==="city"?"Explore active, verified pharmaceutical distributor relationships in "+title+", Kutch, Gujarat on Pharma Grid.":route.kind==="company"?"Explore the "+title+" company profile, published catalogue and active verified distributor relationships on Pharma Grid.":"Directory profile for "+title+" on Pharma Grid.";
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
  ]:route.kind==="brand"||route.kind==="division"?[
    ["Parent company",record?.company_name||record?.companies?.name]
  ]:[
    ["Location",record?.district_name||record?.state_name],
    ["Verification",record?.verification_status]
  ];
  const relatedLinks=route.kind==="product"?[
    record?.company_name?{kind:"company",name:record.company_name}:null,
    record?.division_name?{kind:"division",name:record.division_name}:null,
    record?.brand_name?{kind:"brand",name:record.brand_name}:null
  ].filter(Boolean) as {kind:string;name:string}[]:[];
  return <div className="public-shell"><header className="public-header"><a className="public-brand" href="/"><img src="/favicon.png" alt="" aria-hidden="true"/><b>Pharma Grid</b></a><nav className="public-links"><a className={window.location.pathname==="/"?"is-current":""} href="/">Search</a>{DIRECTORY_ITEMS.map(item=><a className={window.location.pathname===item[2]?"is-current":""} key={item[0]} href={item[2]}>{item[1]}</a>)}<a className={window.location.pathname.startsWith("/distributor")?"is-current":""} href="/distributor/">Distributor portal</a><a className={"nav-admin-link "+(window.location.pathname.startsWith("/admin")?"is-current":"")} href="/admin/">Admin</a></nav></header><main className="public-detail-wrap"><div className="public-breadcrumb"><a href="/">Home</a><span>/</span><span>{route.kind}</span><span>/</span><b>{title}</b></div>{loading?<div className="public-detail-card"><p>Loading directory record…</p></div>:error?<div className="public-detail-card"><p className="eyebrow">DIRECTORY RECORD</p><h1>{title}</h1><p>{error}</p><a className="primary-button" href="/">Back to search</a></div>:<><section className="public-detail-hero"><p className="eyebrow">PHARMA GRID DIRECTORY · {route.kind.toUpperCase()}</p><h1>{title}</h1><p>Directory information and verified relationships, where available.</p><span className={(record?.verification_status==="verified"||record?.verification_label==="Account approved")?"public-verified-label":"public-unverified-label"}>{record?.verification_status==="verified"?"Verified":record?.verification_label||("Verification status: "+(record?.verification_status||"Not stated"))}</span></section>{route.kind==="city"&&<section className="public-detail-card city-seo-panel"><p className="eyebrow">LOCAL DISTRIBUTOR DIRECTORY</p><h2>Verified distributor relationships in {title}</h2><p>Browse distributor businesses with active, verified distributorship records associated with {title}, {record?.district_name||"Kutch"}, Gujarat. A directory verification label reflects Pharma Grid's recorded review status; it is not a government authorisation or a guarantee of stock, supply or service.</p>{cityDistributorLoading?<p>Loading verified city listings…</p>:cityDistributors.length===0?<p>No active verified distributor relationships are currently published for this city.</p>:<><div className="city-seo-summary"><b>{cityDistributors.length.toLocaleString("en-IN")} distributor businesses</b><span>·</span><span>{cityDistributors.reduce((n:any,d:any)=>n+d.companies.length,0).toLocaleString("en-IN")} company relationships</span></div><div className="public-directory-list">{cityDistributors.map((d:any)=><a className="public-directory-row" key={d.name} href={"/distributor/"+publicSlug(d.name)+"/"}><b>{d.name}</b><small>{[d.city,d.district].filter(Boolean).join(", ")}</small><span>{d.companies.slice(0,5).join(" · ")}{d.companies.length>5?" · +"+(d.companies.length-5)+" more":""}</span>{d.territories.length>0&&<em>{d.territories.slice(0,3).join(" · ")}</em>}</a>)}</div></>}</section>}{route.kind==="city"&&<section className="public-detail-card city-seo-links"><h2>Explore pharmaceutical companies</h2><p>Browse company profiles to see their published information and distributor relationships.</p><div className="public-related-links">{["Sun Pharmaceutical Industries Limited","Cipla Ltd.","Mankind Pharma Limited","Alkem Laboratories Limited"].map(name=><a key={name} href={"/company/"+publicSlug(name)+"/"}><small>Company directory</small><b>{name}</b><span>View company profile →</span></a>)}</div></section>}<MarketingShareTools title={title} kind={route.kind} url={window.location.origin+"/"+route.kind+"/"+route.slug+"/"} details={route.kind==="product"?[record?.company_name,record?.composition,record?.strength,record?.dosage_form,record?.brand_name].filter(Boolean).map(String):route.kind==="distributor"?[[record?.business_city_name,record?.business_district_name,record?.business_state_name].filter(Boolean).join(", "),record?.public_address||record?.business_address,record?.public_phone,record?.public_whatsapp,record?.public_email].filter(Boolean).map(String):[record?.company_description||record?.description,record?.official_website_url].filter(Boolean).map(String)}/>{(route.kind==="company"&&record?.company_description||route.kind==="product"&&record?.product_description||route.kind==="distributor"&&record?.business_description)&&<section className="public-detail-card public-about-card"><h2>About {title}</h2><p>{record?.company_description||record?.division_description||record?.brand_description||record?.product_description||record?.business_description}</p></section>}<section className="public-detail-card"><h2>Overview</h2><div className="public-detail-grid">{fields.filter(([,value])=>value!==undefined&&value!==null&&value!=="").map(([label,value])=><div className="public-detail-field" key={String(label)}><small>{label}</small><p>{route.kind==="product"&&label==="Company"?<a className="public-detail-value-link" href={"/company/"+publicSlug(String(value))+"/"}>{String(value)}</a>:route.kind==="company"&&label==="Website"?<a className="public-detail-value-link" href={String(value).startsWith("http")?String(value):"https://"+String(value)} target="_blank" rel="noreferrer">{String(value)}</a>:route.kind==="product"&&label==="Composition"?<a className="public-detail-value-link" href={"/composition/"+publicSlug(String(value))+"/"}>{String(value)}</a>:String(value)}</p></div>)}</div></section>{route.kind==="composition"&&<section className="public-detail-card"><h2>Products with this composition</h2>{compositionProductsLoading?<p>Loading matching products…</p>:compositionProducts.length===0?<p>No public products found for this composition.</p>:<div className="public-directory-list">{compositionProducts.map((item:any)=>{const name=item.name||item.product_name||"Product";return <a className="public-directory-row" key={item.id||name} href={"/product/"+publicSlug(name)+"/"}><b>{name}</b><small>{item.company_name||""}</small></a>;})}</div>}</section>}{route.kind==="company"&&<><section className="public-detail-card"><div className="public-section-heading"><div><h2>Distributors handling {title}</h2><p className="muted">Active, verified distributorship records for this company.</p></div><span>{relatedDistributors.length} listed</span></div>{relatedDistributorsLoading?<p>Loading company distributors…</p>:relatedDistributors.length===0?<p>No active, verified distributor relationships are published for this company yet.</p>:<div className="public-directory-list">{relatedDistributors.map((d:any)=><a className="public-directory-row" key={d.account_id||d.name} href={"/distributor/"+publicSlug(d.name)+"/"}><b>{d.name}</b><small>{(d.locations||[]).join(" · ")||"Territory not specified"}</small><span>{(d.relationships||[]).map((x:any)=>[x.division_name,x.category,x.territory].filter(Boolean).join(" · ")).filter(Boolean).join(" / ")}</span><div className="product-distributor-actions">{d.public_phone&&<a className="contact-icon-action" href={"tel:"+phoneDigits(d.public_phone)}><Phone size={17}/><span>Call</span></a>}{d.public_whatsapp&&<a className="contact-icon-action" href={"https://wa.me/"+whatsappDigits(d.public_whatsapp)+"?text="+encodeURIComponent("Hello, I am looking for products from "+title+". Please share your current catalogue and ordering details.")} target="_blank" rel="noreferrer"><MessageCircle size={17}/><span>Enquire</span></a>}{d.public_email&&<a className="contact-icon-action" href={"mailto:"+d.public_email}><Mail size={17}/><span>Email</span></a>}</div><em>Verified distributorship</em></a>)}</div>}</section><section className="public-detail-card"><h2>Product catalogue</h2><div className="directory-search-bar"><input value={catalogueQuery} onChange={e=>setCatalogueQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")void loadEntityCatalogue(catalogueQuery);}} placeholder={"Search "+title+" products…"}/><button onClick={()=>void loadEntityCatalogue(catalogueQuery)}>Search catalogue</button></div>{catalogueLoading?<p>Loading company catalogue…</p>:catalogueLoaded&&catalogueProducts.length===0?<p>No matching published products found in this company catalogue.</p>:catalogueProducts.length>0?<div className="public-directory-list">{catalogueProducts.map((p:any)=><a className="public-directory-row" key={p.id} href={"/product/"+publicSlug(p.name||p.product_name||"product")+"/"}><b>{p.name||p.product_name}</b><small>{[p.brand_name,p.division_name].filter(Boolean).join(" · ")}</small><span>{p.composition||p.generic_name||"Product details"}</span></a>)}</div>:<p>Search this company’s published product catalogue.</p>}</section></>}{(route.kind==="brand"||route.kind==="division")&&<section className="public-detail-card"><h2>Company and distributors</h2><p>{record?.company_name||"Parent company information is not available."}</p>{record?.company_name&&<a className="public-detail-value-link" href={"/company/"+publicSlug(record.company_name)+"/"}>View company profile</a>}{relatedDistributorsLoading?<p>Loading company distributors…</p>:relatedDistributors.length===0?<p className="muted">No active, verified distributors are published for this company.</p>:<div className="public-directory-list">{relatedDistributors.map((d:any)=><a className="public-directory-row" key={d.account_id||d.name} href={"/distributor/"+publicSlug(d.name)+"/"}><b>{d.name}</b><small>{(d.locations||[]).join(" · ")}</small></a>)}</div>}</section>}{(route.kind==="brand"||route.kind==="division")&&<section className="public-detail-card"><h2>Product catalogue</h2><div className="directory-search-bar"><input value={catalogueQuery} onChange={e=>setCatalogueQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")void loadEntityCatalogue(catalogueQuery);}} placeholder={"Search "+title+" products…"}/><button onClick={()=>void loadEntityCatalogue(catalogueQuery)}>Search catalogue</button></div>{catalogueLoading?<p>Loading products…</p>:catalogueLoaded&&catalogueProducts.length===0?<p>No matching published products found.</p>:catalogueProducts.length>0?<div className="public-directory-list">{catalogueProducts.map((p:any)=><a className="public-directory-row" key={p.id} href={"/product/"+publicSlug(p.name||p.product_name||"product")+"/"}><b>{p.name||p.product_name}</b><small>{p.company_name||""}</small><span>{p.composition||p.generic_name||"Product details"}</span></a>)}</div>:<p>Search products in this catalogue.</p>}</section>}{route.kind==="distributor"&&Array.isArray(record?.companies)&&record.companies.length>0&&<section className="public-detail-card"><h2>Companies represented</h2><p className="muted">{record.companies.length.toLocaleString("en-IN")} verified company relationships. Expand a company to browse its catalogue.</p><div className="public-directory-list">{record.companies.map((company:any,index:number)=>{const key=String(company.id||company.company_name||index);const expanded=expandedCompany.includes(key);const query=companyCatalogueQueries[key]||"";return <div className="public-company-accordion" key={key}><button className="public-company-accordion-trigger" onClick={()=>void loadDistributorCompanyCatalogue(company)} aria-expanded={expanded}><span><b>{company.company_name||"Company"}</b><small>{[company.division_names?.length?"Divisions: "+company.division_names.join(", "):"",company.categories?.join(", "),company.territories?.join(", ")].filter(Boolean).join(" · ")}</small></span><span className="public-company-accordion-meta"><em>Verified</em><b>{expanded?"−":"+"}</b></span></button>{expanded&&<div className="public-company-accordion-body"><a href={"/company/"+publicSlug(company.company_name||"")+"/"}>Open company profile</a><div className="directory-search-bar"><input value={query} placeholder="Search this company catalogue…" onChange={e=>setCompanyCatalogueQueries(prev=>({...prev,[key]:e.target.value}))} onKeyDown={e=>{if(e.key==="Enter"){setCompanyCatalogues(prev=>({...prev,[key]:[]}));void searchDistributorCompanyCatalogue(company,key);}}}/><button onClick={()=>{setCompanyCatalogues(prev=>({...prev,[key]:[]}));void searchDistributorCompanyCatalogue(company,key);}}>Search</button></div>{companyCatalogueLoading[key]?<p>Loading products…</p>:companyCatalogues[key]?.length?<div className="public-directory-list">{companyCatalogues[key].map((p:any)=><a className="public-directory-row" key={p.id} href={"/product/"+publicSlug(p.name||p.product_name||"product")+"/"}><b>{p.name||p.product_name}</b><small>{p.brand_name||p.division_name||""}</small><span>{p.composition||p.generic_name||"Product details"}</span></a>)}</div>:<p>No matching published products found for this company.</p>}</div>}</div>})}</div></section>}{route.kind==="distributor"&&<section className="public-detail-card"><h2>Contact this distributor</h2><div className="public-profile-actions icon-contact-actions">{(record?.public_phone||record?.contact_mobile)&&<a className="contact-icon-action" href={"tel:"+phoneDigits(record.public_phone||record.contact_mobile)}><Phone size={17} strokeWidth={2.2} aria-hidden="true"/><span>Call</span></a>}{(record?.public_whatsapp||record?.public_phone||record?.contact_mobile)&&<a className="contact-icon-action" href={"https://wa.me/"+whatsappDigits(record.public_whatsapp||record.public_phone||record.contact_mobile)} target="_blank" rel="noreferrer"><MessageCircle size={17} strokeWidth={2.2} aria-hidden="true"/><span>WhatsApp</span></a>}{record?.public_email&&<a className="contact-icon-action" href={"mailto:"+record.public_email}><Mail size={17} strokeWidth={2.2} aria-hidden="true"/><span>Email</span></a>}{(record?.business_address||record?.public_address||record?.business_city_name)&&<a className="contact-icon-action" href={mapSearchUrl([record?.public_address||record?.business_address,record?.business_city_name,record?.business_district_name,record?.business_state_name].filter(Boolean).join(", "))} target="_blank" rel="noreferrer"><MapPin size={17} strokeWidth={2.2} aria-hidden="true"/><span>Location</span></a>}{(record?.website_url||record?.website)&&<a className="contact-icon-action" href={record.website_url||record.website} target="_blank" rel="noreferrer"><Globe size={17} strokeWidth={2.2} aria-hidden="true"/><span>Website</span></a>}</div><p className="public-profile-note">Only contact details explicitly shared for public display are shown here.</p></section>}{route.kind==="product"&&<section className="public-detail-card"><h2>Distributors handling this product</h2>{relatedDistributorSource==="company_relationship"&&relatedDistributors.length>0&&<p className="muted">These distributors are linked to the product’s company through active, verified distributorship records. Product-specific stock and availability are not confirmed.</p>}{relatedDistributorsLoading?<p>Loading product distributors…</p>:relatedDistributors.length===0?<p>No public distributor listing is currently available for this product.</p>:<div className="public-directory-list">{relatedDistributors.map((d:any,index:number)=>{const name=d.display_name||d.legal_business_name||d.name||d.distributor_name||"Distributor";return <div className="public-directory-row" key={d.account_id||d.id||index}><a href={"/distributor/"+publicSlug(name)+"/"}><b>{name}</b></a><small>{[d.business_city_name,d.business_district_name,d.business_state_name].filter(Boolean).join(", ")||(d.locations||[]).join(" · ")||"Location not listed"}</small><div className="product-distributor-actions">{(d.public_phone||d.contact_mobile)&&<a className="contact-icon-action" href={"tel:"+phoneDigits(d.public_phone||d.contact_mobile)}><Phone size={17} strokeWidth={2.2} aria-hidden="true"/><span>Call</span></a>}{(d.public_whatsapp||d.public_phone||d.contact_mobile)&&<a className="contact-icon-action" href={"https://wa.me/"+whatsappDigits(d.public_whatsapp||d.public_phone||d.contact_mobile)+"?text="+encodeURIComponent("Hello, I am interested in "+title+". Please share current availability, pricing and ordering details.")} target="_blank" rel="noreferrer"><MessageCircle size={17} strokeWidth={2.2} aria-hidden="true"/><span>Enquire</span></a>}{d.public_email&&<a className="contact-icon-action" href={"mailto:"+d.public_email}><Mail size={17} strokeWidth={2.2} aria-hidden="true"/><span>Email</span></a>}{(d.business_address||d.address||d.business_city_name||d.locations?.length)&&<a className="contact-icon-action" href={mapSearchUrl([d.business_address||d.address,d.business_city_name,d.business_district_name,d.business_state_name,(d.locations||[]).join(", ")].filter(Boolean).join(", "))} target="_blank" rel="noreferrer"><MapPin size={17} strokeWidth={2.2} aria-hidden="true"/><span>Location</span></a>}</div></div>})}</div>}</section>}{route.kind==="product"&&<section className="public-detail-card public-substitutes-card"><h2>Substitutes</h2><p className="public-substitutes-count">{substituteLoading?"Checking…":<><b>{substitutes.length}</b> Available</>}</p>{!substituteLoading&&substitutes.length>0&&<div className="public-directory-list">{substitutes.map((item:any)=><a className="public-directory-row" key={item.product_id} href={"/product/"+publicSlug(item.product_name)+"/"}><b className="public-substitute-name">{[item.product_name,item.company_name].filter(Boolean).join(" · ")}</b>{item.composition&&<span>{item.composition}</span>}</a>)}</div>}</section>}{relatedLinks.length>0&&<section className="public-detail-card"><h2>Related directory records</h2><div className="public-related-links">{relatedLinks.map(link=><a key={link.kind} href={"/"+link.kind+"/"+publicSlug(link.name)+"/"}><small>{link.kind}</small><b>{link.name}</b><span>View profile →</span></a>)}</div></section>}</>}</main><PublicFooter/></div>;
}

function PublicDirectoryPage({kind,title}:{kind:DirectoryKind;title:string}){
  const [query,setQuery]=useState("");const [rows,setRows]=useState<any[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [offset,setOffset]=useState(0);
  const load=async(term=query,nextOffset=0)=>{setLoading(true);setError("");try{const found=await searchPublicDirectory(kind==="product"?"Product":kind==="distributor"?"Distributor":kind==="company"?"Company":kind==="division"?"Division":"Brand",term,nextOffset);setRows(Array.isArray(found)?found:[]);setOffset(nextOffset);}catch(e){setError(e instanceof Error?e.message:"Directory could not be loaded.");}finally{setLoading(false);}};
  useEffect(()=>{void load("");},[kind]);
  return <div className="public-shell"><header className="public-header"><a className="public-brand" href="/"><img src="/favicon.png" alt="" aria-hidden="true"/><b>Pharma Grid</b></a><nav className="public-links"><a className={window.location.pathname==="/"?"is-current":""} href="/">Search</a>{DIRECTORY_ITEMS.map(item=><a className={window.location.pathname===item[2]?"is-current":""} key={item[0]} href={item[2]}>{item[1]}</a>)}</nav></header><main className="public-detail-wrap"><div className="public-breadcrumb"><a href="/">Home</a><span>/</span><b>{title}</b></div><section className="public-detail-hero"><p className="eyebrow">PHARMA GRID DIRECTORY</p><h1>{title}</h1><p>Explore published directory records. Verification status is displayed separately and does not hide unverified records.</p></section><section className="public-detail-card"><div className="directory-search-bar"><input value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")void load(query,0);}} placeholder={"Search "+title.toLowerCase()+"…"} /><button onClick={()=>void load(query,0)}>Search</button></div>{loading?<p>Loading {title.toLowerCase()}…</p>:error?<p>{error}</p>:rows.length===0?<p>No records found. Try another search term.</p>:<div className="public-directory-list">{rows.map((row:any)=>{const name=row.name||row.display_name||row.legal_business_name||"Directory record";const slug=publicSlug(name);const meta=kind==="distributor"?(row.companies?.length?row.companies.length+" companies represented":[row.business_city_name,row.business_district_name,row.business_state_name].filter(Boolean).join(", ")):[row.company_name,row.headquarters_city,row.dosage_form].filter(Boolean).join(" · ");const href="/"+kind+"/"+slug+"/";const status=row.verification_status==="verified"||row.verification_status==="account_approved"||row.verification_label==="Account approved"?"Verified / approved":"Unverified";return <a className="public-directory-row" href={href} key={row.id||row.account_id||slug}><b>{name}</b><small>{meta||title.slice(0,-1)}</small><span>{kind==="product"?(row.composition||row.generic_name||"Product profile"):kind==="distributor"?(row.companies?.length?"Open profile to view the represented companies.":row.business_description||"Distributor profile"):row.company_description||row.description||"Open profile for details"}</span><em>{status}</em></a>;})}</div>}{!loading&&!error&&kind!=="distributor"&&(offset>0||rows.length===100)&&<div className="directory-pagination"><button className="outline-button" disabled={offset===0} onClick={()=>void load(query,Math.max(0,offset-100))}>Previous</button><span>Showing {offset+1}–{offset+rows.length}</span><button className="outline-button" disabled={rows.length<100} onClick={()=>void load(query,offset+100)}>Next</button></div>}</section></main><PublicFooter/></div>;
}

function PublicWorkspace({search,setSearch,searchType,setSearchType,onSwitch}:{search:string;setSearch:(v:string)=>void;searchType:string;setSearchType:(v:string)=>void;onSwitch:(w:Workspace)=>void}) {
  const [submitted,setSubmitted]=useState(false);
  const [results,setResults]=useState<any[]>([]);
  const [loading,setLoading]=useState(false);
  const [searchError,setSearchError]=useState("");
  const [distributorRows,setDistributorRows]=useState<any[]>([]);
  const [substituteCounts,setSubstituteCounts]=useState<Record<string,number>>({});
  const [substituteCountsLoading,setSubstituteCountsLoading]=useState(false);
  const [locationStates,setLocationStates]=useState<any[]>([]);
  const [locationDistricts,setLocationDistricts]=useState<any[]>([]);
  const [locationCities,setLocationCities]=useState<any[]>([]);
  const [locationLoading,setLocationLoading]=useState(false);
  const [locationLoaded,setLocationLoaded]=useState(false);
  const [locationLoadError,setLocationLoadError]=useState("");
  const [networkStats,setNetworkStats]=useState<any|null>(null);
  const [networkStatsError,setNetworkStatsError]=useState("");
  const [selectedStateId,setSelectedStateId]=useState("");
  const [selectedDistrictId,setSelectedDistrictId]=useState("");
  const [selectedCityId,setSelectedCityId]=useState("");
  const loadLocationOptions=async()=>{
    if(locationLoaded||locationLoading)return;
    setLocationLoading(true);setLocationLoadError("");
    try{
      const options=await fetchPublicLocationOptions();
      setLocationStates(options.states);setLocationDistricts(options.districts);setLocationCities(options.cities);
      setLocationLoaded(true);
    }catch(error:any){
      setLocationLoadError(error instanceof Error?error.message:"Location options could not be loaded.");
    }finally{setLocationLoading(false);}
  };
  const selectedState=locationStates.find((item:any)=>item.id===selectedStateId);
  const selectedDistrict=locationDistricts.find((item:any)=>item.id===selectedDistrictId);
  const selectedCity=locationCities.find((item:any)=>item.id===selectedCityId);
  const normalizeLocation=(value:any)=>String(value||"").toLocaleLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"").replace(/district$/,"");
  const locationQuery=[selectedCity?.name,selectedDistrict?.name,selectedState?.name].filter(Boolean).join(", ");
  const isInSelectedLocation=(distributor:any)=>{
    if(selectedCity)return normalizeLocation(distributor.business_city_name)===normalizeLocation(selectedCity.name);
    if(selectedDistrict)return normalizeLocation(distributor.business_district_name)===normalizeLocation(selectedDistrict.name);
    if(selectedState)return normalizeLocation(distributor.business_state_name)===normalizeLocation(selectedState.name);
    return true;
  };
  useEffect(()=>{let active=true;fetchPublicDirectoryStats().then(value=>{if(active)setNetworkStats(value);}).catch((error:any)=>{if(active)setNetworkStatsError(error instanceof Error?error.message:"Network statistics are unavailable.");});return()=>{active=false;};},[]);
  const runSearch=async()=>{
    if(!search.trim()){setSearchError(searchType==="Product"?"Enter a product, brand or composition.":"Enter a distributor, company or territory.");setResults([]);return;}
    setLoading(true);setSearchError("");setSubmitted(true);setDistributorRows([]);setSubstituteCounts({});
    try{
      const found=await searchPublicDirectory(searchType,search.trim());
      const rows=Array.isArray(found)?found:[];setResults(rows);
      const productIds=rows.filter((row:any)=>(row.record_type||"product")==="product").map((row:any)=>String(row.id)).filter(Boolean);
      if(productIds.length){const [listings]=await Promise.all([fetchPublicProductDistributors(productIds)]);
        let allListings=Array.isArray(listings)?listings:[];
        const companyProducts=rows.filter((row:any)=>(row.record_type||"product")==="product"&&row.company_name);
        const represented=await Promise.all(companyProducts.map(async product=>({productId:String(product.id),distributors:await fetchPublicCompanyDistributors(String(product.company_name),String(product.company_id||"")).catch(()=>[])})));
        const fallbackListings=companyProducts.flatMap((product:any)=>represented.filter(group=>group.productId===String(product.id)).flatMap(group=>group.distributors.map((d:any)=>({product_id:product.id,account_id:d.account_id,display_name:d.name,business_city_name:(d.locations||[])[0]||"",business_district_name:"",business_state_name:"",company_relationship:true}))));
        const listingKeys=new Set(allListings.map((d:any)=>String(d.product_id)+"|"+String(d.account_id||d.display_name||d.legal_business_name)));
        allListings=[...allListings,...fallbackListings.filter((d:any)=>{const key=String(d.product_id)+"|"+String(d.account_id||d.display_name||d.legal_business_name);if(listingKeys.has(key))return false;listingKeys.add(key);return true;})];
        setDistributorRows(allListings);setSubstituteCountsLoading(true);const counts=await Promise.all(productIds.map(async(id:string)=>{try{const matches=await fetchPublicProductSubstitutes(id);return [id,Array.isArray(matches)?matches.length:0] as const;}catch{return [id,0] as const;}}));setSubstituteCounts(Object.fromEntries(counts));setSubstituteCountsLoading(false);}
    }catch(e){setSearchError(e instanceof Error?e.message:"Product search is temporarily unavailable.");setResults([]);setDistributorRows([]);}
    finally{setLoading(false);}
  };
  useEffect(()=>{if(search.trim())void runSearch();},[]);
  return <div className="public-shell"><header className="public-header"><a className="public-brand" href="../"><img src="/favicon.png" alt="" aria-hidden="true"/><b>Pharma Grid</b></a><div className="public-links">{DIRECTORY_ITEMS.map(item=><a className={window.location.pathname===item[2]?"is-current":""} key={item[0]} href={item[2]}>{item[1]}</a>)}<button className={window.location.pathname.startsWith("/distributor")?"is-current":""} onClick={()=>onSwitch("distributor")}>Distributor portal</button><button className={"nav-admin-link "+(window.location.pathname.startsWith("/admin")?"is-current":"")} onClick={()=>onSwitch("admin")}>Admin</button></div></header><main className="public-content"><p className="eyebrow">PHARMACEUTICAL DISTRIBUTION DIRECTORY</p><h1>Find products and distributors.<br/><em>Make better sourcing connections.</em></h1><p className="public-lead">Search pharmaceutical products by name, brand, company or composition. Discover distributors handling those companies, explore product catalogues and contact listed businesses directly.</p><div className="public-search"><div className="primary-search-modes" role="group" aria-label="Choose directory search"><button type="button" className={searchType==="Product"?"active":""} onClick={()=>{setSearchType("Product");setSearch("");}}> <span>Find Products</span><small>Medicines, brands and compositions</small></button><button type="button" className={searchType==="Distributor"?"active":""} onClick={()=>{setSearchType("Distributor");setSearch("");}}> <span>Find Distributors</span><small>Suppliers, companies and locations</small></button></div><div className="search-entry"><Search/><input className="product-search-input" value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")runSearch();}} placeholder="Search Company, Medicine, Division or Distributor"/><button onClick={runSearch} disabled={loading}>{loading?"Searching…":"Search"}</button></div><div className="location-select-group" aria-label="Filter distributors by business location">
  <select className="location-search-input" aria-label="Select state" value={selectedStateId} onFocus={()=>void loadLocationOptions()} disabled={locationLoading} onChange={e=>{setSelectedStateId(e.target.value);setSelectedDistrictId("");setSelectedCityId("");}}>
    <option value="">{locationLoading?"Loading states…":locationLoaded?"All states":"Choose state (load locations)"}</option>
    {locationStates.map((item:any)=><option key={item.id} value={item.id}>{item.name}</option>)}
  </select>
  <select className="location-search-input" aria-label="Select district" value={selectedDistrictId} disabled={!selectedStateId||locationLoading} onChange={e=>{setSelectedDistrictId(e.target.value);setSelectedCityId("");}}>
    <option value="">{!selectedStateId?"Select state first":"All districts"}</option>
    {locationDistricts.filter((item:any)=>item.state_id===selectedStateId).map((item:any)=><option key={item.id} value={item.id}>{item.name}</option>)}
  </select>
  <select className="location-search-input" aria-label="Select city or town" value={selectedCityId} disabled={!selectedDistrictId||locationLoading} onChange={e=>setSelectedCityId(e.target.value)}>
    <option value="">{!selectedDistrictId?"Select district first":"All cities / towns"}</option>
    {locationCities.filter((item:any)=>item.district_id===selectedDistrictId).map((item:any)=><option key={item.id} value={item.id}>{item.name}</option>)}
  </select>
</div>{locationLoadError&&<div className="search-feedback">Location dropdowns are unavailable: {locationLoadError}</div>}{searchError&&<div className="search-feedback">{searchError}</div>}</div>
    <section className="network-stats-section" aria-label="Pharma Grid directory statistics"><div className="network-stats-heading"><div><p className="eyebrow">THE PHARMA GRID NETWORK</p><h2>Explore a growing pharmaceutical directory</h2><p>Live figures from published directory records. Unverified records are included in totals and identified separately.</p></div></div>{networkStats?<><div className="network-stats-grid"><article><b>{networkStats.companies.toLocaleString("en-IN")}</b><span>Published companies</span><small>{networkStats.verifiedCompanies.toLocaleString("en-IN")} verified</small></article><article><b>{networkStats.products.toLocaleString("en-IN")}</b><span>Published products</span><small>{networkStats.verifiedProducts.toLocaleString("en-IN")} verified</small></article><article><b>{networkStats.distributors.toLocaleString("en-IN")}</b><span>Distributor businesses</span><small>Active verified distributorship records</small></article><article><b>{networkStats.cities.length.toLocaleString("en-IN")}</b><span>Verified coverage cities</span><small>{networkStats.cities.map((city:any)=>city.name).join(" · ")}</small></article></div><div className="network-discovery-links"><div><b>Browse distributor coverage</b><div>{networkStats.cities.map((city:any)=><a key={city.name} href={"/city/"+publicSlug(city.name)+"/"}>{city.name}, {city.district}</a>)}</div></div><div><b>Company distributor networks</b><div>{["Sun Pharmaceutical Industries Limited","Cipla Ltd.","Mankind Pharma Limited","Alkem Laboratories Limited"].filter((name:string)=>networkStats.companyNetworks.some((item:any)=>item.name.toLowerCase()===name.toLowerCase())).map((name:string)=><a key={name} href={"/company/"+publicSlug(name)+"/"}>{name}</a>)}</div></div></div></>:<p className="network-stats-status">{networkStatsError||"Loading live directory statistics…"}</p>}</section>
    <section className="distributor-acquisition-section"><div className="distributor-acquisition-copy"><p className="eyebrow">FOR PHARMACEUTICAL DISTRIBUTORS</p><h2>Make your distributorship easier to discover.</h2><p>Claim your company profile, maintain territory coverage, update contact information, and increase visibility among pharmacies searching for your products.</p><ul><li>Manage your business and public contact details.</li><li>Submit company, division, brand and product relationships for review.</li><li>Maintain service areas and track verification status.</li></ul><small>Account approval and distributorship claim verification are separate review steps. Only approved, eligible information is published as such.</small></div><div className="distributor-acquisition-action"><span>Build your directory presence</span><a href="/distributor/" className="primary-button">Apply for verification <span aria-hidden="true">→</span></a><small>Registration is free to submit. All claims are subject to review.</small></div></section>
    <section className="homepage-company-links"><div><p className="eyebrow">DIRECTORY SHORTCUTS</p><h2>Explore pharmaceutical companies</h2><p>Open company profiles to review published catalogue information and verified distributorship records.</p></div><div className="homepage-company-grid">{["Sun Pharmaceutical Industries Limited","Cipla Ltd.","Mankind Pharma Limited","Alkem Laboratories Limited"].map(name=><a href={"/company/"+publicSlug(name)+"/"} key={name}><b>{name}</b><span>View company network →</span></a>)}</div></section>
    {submitted&&<section className="public-product-results"><h2>Directory results</h2>{loading?<p>Searching the public directory…</p>:results.length===0?<p>No public directory record found for this search.</p>:(searchType==="Distributor"?results.filter(isInSelectedLocation):results).map((p:any)=>{const kind=p.record_type||"product";const name=p.name||p.legal_business_name||"Directory record";if(kind==="product"){const matches=distributorRows.filter((d:any)=>String(d.product_id)===String(p.id));const eligible=matches.filter(isInSelectedLocation);const verified=p.verification_status==="verified";return <article className="public-product-card public-product-card-compact" key={p.id||kind+"-"+name}><div className="compact-product-main"><a className="public-product-title-link" href={"/product/"+publicSlug(name)+"/"}>{name}</a>{(Array.isArray(p.structured_composition)&&p.structured_composition.length>0)||p.composition||p.generic_name?<small className="compact-product-composition">{Array.isArray(p.structured_composition)&&p.structured_composition.length>0?p.structured_composition.map((x:any)=>[x.ingredient_name,x.strength_value,x.strength_unit,x.salt_form].filter(Boolean).join(" ")).join(" + "):p.composition||p.generic_name}</small>:null}<small className="compact-product-company">{[p.brand_name,p.division_name,p.company_name].filter(Boolean).join(" · ")}</small></div><div className="compact-product-status"><span className={verified?"public-verified-label":"public-unverified-label"}>{verified?"Verified":"Unverified"}</span><div className="compact-product-availability"><div className="compact-availability-item"><span className="compact-availability-label">Substitutes</span><span className="compact-availability-value"><b>{substituteCountsLoading&&!Object.prototype.hasOwnProperty.call(substituteCounts,String(p.id))?"…":(substituteCounts[String(p.id)]||0)}</b> Available</span></div><div className="compact-availability-item"><span className="compact-availability-label">Distributors</span><span className="compact-availability-value"><b>{eligible.length}</b> Available</span></div></div></div></article>;}const meta=kind==="distributor"?[p.business_city_name,p.business_district_name,p.business_state_name].filter(Boolean).join(", "):[p.headquarters_city,p.headquarters_country,p.company_name].filter(Boolean).join(" · ");return <article className="public-product-card" key={p.id||kind+"-"+name}><div><a className="public-product-title-link" href={"/"+kind+"/"+publicSlug(name)+"/"}>{name}</a><small>{kind==="distributor"&&p.companies?.length?p.companies.length+" companies represented":meta||kind.charAt(0).toUpperCase()+kind.slice(1)}</small></div>{p.verification_status&&<span className={p.verification_status==="verified"||p.verification_status==="account_approved"?"public-verified-label":"public-unverified-label"}>{p.verification_status==="verified"?"Verified":p.verification_status==="account_approved"?"Account approved":"Unverified"}</span>}</article>;})}</section>}
    {submitted&&!loading&&results.some((row:any)=>(row.record_type||"product")==="product")&&<section className="public-product-results public-distributor-results">
      <h2>{locationQuery?"Distributors for "+locationQuery:"Available distributors"}</h2>
      {distributorRows.length===0?<p>No distributor listings are currently published for these search results.</p>:<>
        {locationQuery&&<><h3 className="distributor-location-group-title">In your selected location</h3>{distributorRows.filter(isInSelectedLocation).length===0?<p>No matching distributor is listed in this exact location yet.</p>:<div className="public-directory-list">{distributorRows.filter(isInSelectedLocation).map((d:any,index:number)=>{const product=results.find((p:any)=>String(p.id)===String(d.product_id));const name=d.display_name||d.legal_business_name||d.name||"Distributor";const loc=[d.business_city_name,d.business_district_name,d.business_state_name].filter(Boolean).join(", ");return <article className="public-directory-row public-distributor-result-row" key={(d.account_id||name)+"-"+(d.product_id||index)}><a href={"/distributor/"+publicSlug(name)+"/"}><b>{name}</b></a><small>{loc||"Business location not listed"}{product?" · "+(product.name||product.product_name||"Product"):""}</small><div className="product-distributor-actions">{(d.public_phone||d.contact_mobile)&&<a className="contact-icon-action" href={"tel:"+phoneDigits(d.public_phone||d.contact_mobile)}><Phone size={17} strokeWidth={2.2} aria-hidden="true"/><span>Call</span></a>}{(d.public_whatsapp||d.public_phone||d.contact_mobile)&&<a className="contact-icon-action" href={"https://wa.me/"+whatsappDigits(d.public_whatsapp||d.public_phone||d.contact_mobile)} target="_blank" rel="noreferrer"><MessageCircle size={17} strokeWidth={2.2} aria-hidden="true"/><span>WhatsApp</span></a>}</div></article>;})}</div>}</>}
        <h3 className="distributor-location-group-title">{locationQuery?"Other locations":"Distributor locations"}</h3>
        {locationQuery&&distributorRows.filter((d:any)=>!isInSelectedLocation(d)).length===0?<p>No additional distributor locations are listed for these products.</p>:<div className="public-directory-list">{distributorRows.filter((d:any)=>!locationQuery||!isInSelectedLocation(d)).map((d:any,index:number)=>{const product=results.find((p:any)=>String(p.id)===String(d.product_id));const name=d.display_name||d.legal_business_name||"Distributor";const loc=[d.business_city_name,d.business_district_name,d.business_state_name].filter(Boolean).join(", ");return <article className="public-directory-row public-distributor-result-row" key={(d.account_id||name)+"-"+(d.product_id||index)}><a href={"/distributor/"+publicSlug(name)+"/"}><b>{name}</b></a><small>{loc||"Business location not listed"}{product?" · "+(product.name||product.product_name||"Product"):""}</small><div className="product-distributor-actions">{(d.public_phone||d.contact_mobile)&&<a href={"tel:"+(d.public_phone||d.contact_mobile)}>Call</a>}{(d.public_whatsapp||d.public_phone||d.contact_mobile)&&<a href={"https://wa.me/"+String(d.public_whatsapp||d.public_phone||d.contact_mobile).replace(/\D/g,"")} target="_blank" rel="noreferrer">WhatsApp</a>}</div></article>;})}</div>}
      </>}
    </section>}
    </main><PublicFooter/></div>;
}


type LegalPageKey = "contact"|"privacy"|"terms"|"disclaimer"|"listing-policy"|"grievance";
const LEGAL_PAGES:Record<LegalPageKey,{title:string;intro:string;sections:{heading:string;body:string[]}[]}> = {
 contact:{title:"Contact Us",intro:"Contact the Pharma Grid team for platform support, directory corrections, business enquiries, privacy requests or grievance escalation.",sections:[
 {heading:"General and platform enquiries",body:["Email: deepthacker9666@gmail.com","Business address: Shop No. 2, K.R. Mansions, Near Bus Station, Baroi Road, Mundra, Kutch, Gujarat – 370421","Phone: +91 89800 43357","Support hours: 10:00 AM to 6:00 PM"]},
 {heading:"Directory corrections and listing requests",body:["If you notice an incorrect company, division, brand, product or distributor listing, contact us with the page URL, the correct information and supporting public or official source material.","For urgent safety, impersonation, ownership or unlawful-content concerns, use the grievance contact details that will be published here once provided."]},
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
 return <div className="public-shell"><header className="public-header"><a className="public-brand" href="/"><img src="/favicon.png" alt="" aria-hidden="true"/><b>Pharma Grid</b></a><nav className="public-links"><a href="/">Search</a>{DIRECTORY_ITEMS.map(item=><a key={item[0]} href={item[2]}>{item[1]}</a>)}<a href="/contact/">Contact</a></nav></header><main className="legal-page-wrap"><div className="public-breadcrumb"><a href="/">Home</a><span>/</span><b>{data.title}</b></div><section className="legal-page-hero"><p className="eyebrow">PHARMA GRID · INFORMATION</p><h1>{data.title}</h1><p>{data.intro}</p><small>Last updated: 14 December 2026</small></section>{data.sections.map((section)=><section className="legal-page-section" key={section.heading}><h2>{section.heading}</h2>{section.body.map((paragraph,i)=><p key={i}>{paragraph}</p>)}</section>)}<p className="legal-draft-note">This page contains operator-specific placeholders and must be completed and reviewed before being treated as final legal notice.</p></main><PublicFooter/></div>;
}
function parseLegalPage(path:string):LegalPageKey|null{
 const clean=path.split("?")[0].replace(/\/+$/,"").toLowerCase();
 const map:Record<string,LegalPageKey>={"/contact":"contact","/privacy-policy":"privacy","/terms":"terms","/disclaimer":"disclaimer","/listing-policy":"listing-policy","/grievance":"grievance"};
 return map[clean]||null;
}

function PublicApp(){
  const [search,setSearch]=useState(()=>new URLSearchParams(window.location.search).get("q")||"");
  const [searchType,setSearchType]=useState("Product");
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

/* Homepage live directory statistics are rendered in PublicWorkspace. */
