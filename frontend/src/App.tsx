import { useEffect, useMemo, useRef, useState } from "react";
import { strFromU8, unzipSync } from "fflate";
import type { CatalogueCsvRecord } from "./catalogueCsvParser";
import { lookupPostalPincode, inviteAdminDistributor, updateAccountPassword, acceptDistributorInvitation, addAdminProductAlias, createCatalogueImportBatch, createAdminDirectoryOption, createAdminIngredient, createAdminIngredients, createAdminIngredientStrengths, fetchIngredientStrengths, fetchIngredientMaster, fetchProductIngredients, saveAdminProductIngredients, updateAdminIngredient, fetchAdminProductPage, bulkUpdateAdminProducts, fetchAdminProducts, fetchAdminQueue, fetchPublicDirectoryStats, fetchCatalogueImportBatches, fetchCatalogueImportRowCounts, fetchProductEditorDetails, fetchProductSubstitutes, fetchProductEditorOptions, searchPublicDirectory, fetchPublicProductSubstitutes, fetchProductMatchingData, finishCatalogueImportStaging, findCatalogueProductMatches, loadAuthSession, processCatalogueImportChunk, reviewAdminItem, linkAdminDistributorshipClaim, reviewProductMatch, saveAdminPackVariant, saveAdminProduct, saveProductIdentityNotes, deleteAdminProduct, fetchAdminDistributors, fetchAdminDistributorImportRows, updateAdminDistributorImportRow, fetchAdminDistributor360, fetchAdminDistributorCatalogue, matchAdminDistributorCatalogueRows, searchAdminCatalogueCompanies, submitAdminDistributorCatalogueProposals, importAdminDistributorCatalogue, fetchAdminDistributorLocations, fetchAdminDistributorshipDirectory, updateAdminDistributorshipDirectory, uploadAdminDistributorDocument, createAdminDistributorDocumentUrl, reviewAdminDistributorDocument, createAdminDistributor, updateAdminDistributor, deleteAdminDistributor, fetchAdminDirectoryBackupData, fetchAdminDirectoryEntities, saveAdminDirectoryEntity, fetchAdminServiceAreas, updateAdminServiceArea, verifyAndSaveAdminPincode, addAdminDistributorServiceDistrict, fetchVerifiedServiceAreaDistricts, addMyDistributorServiceDistrict, saveProductMatchReviews, fetchPublicDirectoryRecord, sendPasswordRecoveryEmail, signInWithEmail, signOut, signUpWithEmail, stageCatalogueImportRows, submitDistributorRegistration, fetchMyDistributorWorkspace, setMyDistributorProductAvailability, fetchMyDistributorDocuments, uploadMyDistributorDocument, deleteMyPendingDistributorDocument, createMyDistributorDocumentUrl, saveMyDistributorProfile, uploadDistributorLogo, searchDistributorDirectory, searchDistributorDirectoryBatch, submitMyDistributorClaim, submitDirectoryEntryProposal, fetchMyDirectoryEntryProposals, fetchAdminDirectoryProposals, reviewAdminDirectoryProposal, withdrawMyDistributorClaim, removeMyDistributorServiceArea, fetchPublicProductDistributors, trackDistributorEvent, notifyPharmaGridEmail, getMyAdminRole, fetchDirectoryDisputes, reviewDirectoryDispute, fetchSearchDemandSummary, fetchAdminRoles, assignAdminRole, removeAdminRole, recordSearchDemand, submitDirectoryDispute, fetchAdminSponsorships, setDistributorSponsorship, fetchAdminDistributorSupportRequests, fetchAdminDashboardSummary, fetchMyDistributorSupportRequests, submitMyDistributorSupportRequest, reviewAdminDistributorSupportRequest, } from "./supabase";
import { findProductMatches, parseProductIdentity, normalizeProductText } from "./productMatching.mjs";
import { UniversalImportCentre } from "./UniversalImportCentre";
import { buildDirectoryCsvBackup, buildDirectoryExcelXml, buildDirectoryJsonBackup } from "./directoryBackup.mjs";
import type { AuthSession, CatalogueImportRow } from "./supabase";
import {
  Activity, ArrowRight, Building2, CheckCircle2, ChevronRight, ChevronDown, ClipboardList,
  FileSpreadsheet, LayoutDashboard, MapPin, PackageSearch, Search, ShieldCheck, Package, Plus, Save, RefreshCw, Pencil, Trash2,
  Users, UploadCloud, CircleHelp, Menu, X, Database, Send, Eye, EyeOff, Clock3, Layers
} from "lucide-react";

type Workspace = "retailer" | "distributor" | "admin";
type AdminPage = "home" | "reports" | "demand" | "admin-roles" | "support" | "applications" | "all-distributors" | "changes" | "matches" | "directory" | "directory-companies" | "directory-subsidiaries" | "directory-divisions" | "directory-brands" | "products" | "composition" | "imports" | "territories" | "analytics" | "directory-proposals" | "distributorship-directory" | "universal-import";
type DistributorshipClaim = { id:string; level:"Company"|"Division"|"Brand"|"Product"; company:string; division:string; brand:string; product:string; linkedCompanyId?:string; linkedDivisionId?:string; linkedBrandId?:string; linkedProductId?:string };
type CsvImportRow = { id:string; parentCompany:string; subsidiaryCompany:string; division:string; brand:string; product:string; duplicate:boolean; duplicateOf?:number; directoryMatch?:string; matchStatus?:string; matchedProduct?:boolean; matchedProductId?:string; matchedCompanyId?:string; matchedDivisionId?:string; matchedBrandId?:string; matchedCompanyName?:string; matchedDivisionName?:string; matchedBrandName?:string; matchedParentCompanyId?:string; matchedSubsidiaryCompanyId?:string; matchedScope?:"company"|"division"|"brand"|""; productCandidates?:any[]; selectedProductId?:string; selectedProductName?:string; productMatchDecision?:"linked"|"new"|""; };

const normaliseDirectoryText = (value:string) => value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/g,"");
const directorySimilarity = (left:string,right:string) => {
  const a=normaliseDirectoryText(left), b=normaliseDirectoryText(right);
  if(!a||!b)return 0;
  if(a===b)return 1;
  if(a.includes(b)||b.includes(a))return Math.min(a.length,b.length)/Math.max(a.length,b.length)*0.96;
  const at=new Set(left.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const bt=new Set(right.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const intersection=[...at].filter(token=>bt.has(token)).length;
  return intersection/Math.max(1,new Set([...at,...bt]).size);
};
const exactDirectoryMatch = (rows:any[],value:string) => {const matches=rows.filter(item=>normaliseDirectoryText(String(item.name||""))===normaliseDirectoryText(value));return matches.length===1?matches[0]:undefined;};
const adminNav: { id: AdminPage; label: string; icon: typeof LayoutDashboard; count?: string }[] = [
  { id: "home", label: "Home", icon: LayoutDashboard },
  { id: "reports", label: "Data dispute reports", icon: ClipboardList },
  { id: "demand", label: "Search demand", icon: Activity },
  { id: "admin-roles", label: "Admin role management", icon: ShieldCheck },
  { id: "support", label: "Distributor support", icon: CircleHelp },
  { id: "applications", label: "Distributor registrations", icon: Users, count: "Needs review" },
  { id: "directory-proposals", label: "New directory proposals", icon: ClipboardList, count: "Review first" },
  { id: "all-distributors", label: "All distributors", icon: Building2 },
  { id: "changes", label: "Distributorship reviews", icon: ClipboardList, count: "Review first" },
  { id: "distributorship-directory", label: "Distributorship directory", icon: Building2 },
  { id: "matches", label: "Product matching & duplicates", icon: PackageSearch },
  { id: "directory", label: "Directory data", icon: Building2 },
  { id: "directory-companies", label: "Companies", icon: Building2 },
  { id: "directory-subsidiaries", label: "Subsidiaries", icon:Building2 },
  { id: "directory-divisions", label: "Divisions", icon:Layers },
  { id: "directory-brands", label: "Brands", icon:Layers },
  { id: "products", label: "All products", icon: Package },
  { id: "composition", label: "Composition masters", icon: FileSpreadsheet },
  { id: "universal-import", label: "Universal Import Centre", icon: UploadCloud },
  { id: "imports", label: "Legacy product master import", icon: FileSpreadsheet },
  { id: "territories", label: "Delivery Areas", icon: MapPin },
  { id: "analytics", label: "Platform analytics", icon: Activity }
];

const adminNavGroups: { number:string; title:string; items:AdminPage[] }[] = [
  { number:"01", title:"Dashboard", items:["home"] },
  { number:"02", title:"Review Centre", items:["applications","changes","directory-proposals","matches","reports","support"] },
  { number:"03", title:"Directory Management", items:["directory","directory-companies","directory-subsidiaries","directory-divisions","directory-brands","products","composition"] },
  { number:"04", title:"Distributor Management", items:["all-distributors","distributorship-directory","territories"] },
  { number:"05", title:"Data & Import Centre", items:["universal-import","imports"] },
  { number:"06", title:"Analytics & Reports", items:["demand","analytics"] },
  { number:"07", title:"Platform Settings", items:["admin-roles"] }
];

function parseDistributorCsv(source:string):CsvImportRow[] {
  const rows:string[][]=[]; let row:string[]=[]; let cell=""; let quoted=false;
  for(let i=0;i<source.length;i++){
    const ch=source[i];
    if(ch==='"' && quoted && source[i+1]==='"'){cell+='"';i++;}
    else if(ch==='"'){quoted=!quoted;}
    else if(ch===","&&!quoted){row.push(cell.trim());cell="";}
    else if((ch==="\n"||ch==="\r")&&!quoted){if(ch==="\r"&&source[i+1]==="\n")i++;row.push(cell.trim());if(row.some(v=>v))rows.push(row);row=[];cell="";}
    else cell+=ch;
  }
  row.push(cell.trim());if(row.some(v=>v))rows.push(row);
  const first=(rows[0]||[]).map(v=>v.toLowerCase().replace(/[^a-z]/g,""));
  const header=first.some(v=>["parentcompany","subsidiarycompany","division","brand","productname"].includes(v));
  return (header?rows.slice(1):rows).map((v,i)=>({id:"csv-"+i+"-"+Date.now(),parentCompany:v[0]||"",subsidiaryCompany:v[1]||"",division:v[2]||"",brand:v[3]||"",product:v[4]||"",duplicate:false}));
}



function normaliseCatalogueMatch(value:string){return String(value||"").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/g,"");}
function parseDistributorCatalogueCsv(source:string):any[]{
 const input=source.replace(/^\uFEFF/,"");const matrix:string[][]=[];let row:string[]=[];let cell="";let quoted=false;
 for(let i=0;i<input.length;i++){const ch=input[i];if(ch==='"'&&quoted&&input[i+1]==='"'){cell+='"';i++;}else if(ch==='"'){quoted=!quoted;}else if(ch===","&&!quoted){row.push(cell.trim());cell="";}else if((ch==="\n"||ch==="\r")&&!quoted){if(ch==="\r"&&input[i+1]==="\n")i++;row.push(cell.trim());if(row.some(v=>v!==""))matrix.push(row);row=[];cell="";}else cell+=ch;}
 row.push(cell.trim());if(row.some(v=>v!==""))matrix.push(row);if(matrix.length<2)throw new Error("CSV must include a header row and at least one product.");
 const headers=matrix[0].map(v=>v.toLowerCase().replace(/[^a-z0-9]/g,""));const col=(...names:string[])=>headers.findIndex(h=>names.includes(h));
 const productIndex=col("productname","product");const companyIndex=col("companyname","company");
 const strengthIndex=col("strength","strengthtext");const formIndex=col("dosageform","form");
 const releaseIndex=col("releasetype","release","releaseform");const compositionIndex=col("composition","ingredients","activeingredients");
 const variantIndex=col("productvariant","variant");const packIndex=col("packsize","pack");
 const mrpIndex=col("mrp");const priceIndex=col("distributorprice","ptr","price");const stockIndex=col("stockstatus","stock");const schemeIndex=col("scheme","offerscheme");
 if(productIndex<0)throw new Error("Required CSV column: product_name. company_name is optional; the selected master product supplies the canonical company.");
 const parsed=matrix.slice(1).map((cells,i)=>({
  row_number:i+2,product_name:(cells[productIndex]||"").trim(),company_name:(companyIndex<0?"":(cells[companyIndex]||"")).trim(),
  strength:strengthIndex<0?"":(cells[strengthIndex]||"").trim(),dosage_form:formIndex<0?"":(cells[formIndex]||"").trim(),
  release_type:releaseIndex<0?"":(cells[releaseIndex]||"").trim(),composition:compositionIndex<0?"":(cells[compositionIndex]||"").trim(),
  product_variant:variantIndex<0?"":(cells[variantIndex]||"").trim(),pack_size:packIndex<0?"":(cells[packIndex]||"").trim(),
  mrp:mrpIndex<0?"":(cells[mrpIndex]||"").trim(),distributor_price:priceIndex<0?"":(cells[priceIndex]||"").trim(),
  stock_status:stockIndex<0?"in_stock":(cells[stockIndex]||"in_stock").trim().toLowerCase().replace(/[ -]+/g,"_"),
  scheme:schemeIndex<0?"":(cells[schemeIndex]||"").trim()
 })).filter(r=>r.product_name||r.company_name||r.strength||r.pack_size);
 if(parsed.length>10000)throw new Error("Maximum 10,000 rows per upload.");
 const missing=parsed.find(r=>!r.product_name);
 if(missing)throw new Error("CSV row "+missing.row_number+": product_name is required.");
 return parsed;
}

function distributorCatalogueIdentityConflicts(row:any,candidate:any):string[]{
 const source=parseProductIdentity([row.edited_product_name||row.product_name,row.pack_size].filter(Boolean).join(" "),{
  strengths:row.strength?[row.strength]:[],dosageForm:row.dosage_form||undefined,releaseType:row.release_type||undefined,
  composition:row.composition||undefined,productVariant:row.product_variant||undefined
 });
 const target=parseProductIdentity(candidate.product_name||"",{
  strengths:candidate.strength_text?[candidate.strength_text]:(candidate.strength_value!==null&&candidate.strength_value!==undefined&&candidate.strength_unit?[String(candidate.strength_value)+" "+candidate.strength_unit]:[]),
  dosageForm:candidate.dosage_form||undefined,releaseType:candidate.release_type||undefined,
  composition:candidate.composition||undefined,productVariant:candidate.product_variant||undefined
 });
 const conflicts:string[]=[];
 if(source.strengths.length&&target.strengths.length&&source.strengths.join("|")!==target.strengths.join("|"))conflicts.push("Different strength");
 if(source.dosageForm&&target.dosageForm&&source.dosageForm!==target.dosageForm)conflicts.push("Different dosage form");
 if(source.releaseType&&target.releaseType&&source.releaseType!==target.releaseType)conflicts.push("Different release type");
 if(source.composition&&target.composition&&source.composition!==target.composition)conflicts.push("Different composition");
 if(source.productVariant&&target.productVariant&&source.productVariant!==target.productVariant)conflicts.push("Different product variant");
 if(source.pack&&Array.isArray(candidate.pack_variants)&&candidate.pack_variants.length&&!candidate.pack_variants.some((pack:string)=>normalizeProductText(pack)===normalizeProductText(row.pack_size||"")))conflicts.push("Pack size is not registered for this master product");
 return conflicts;
}

function parseVardhmanStockWorkbook(buffer:ArrayBuffer):any[]{
 const files=unzipSync(new Uint8Array(buffer));
 const xml=(path:string)=>files[path]?strFromU8(files[path]):"";
 const workbook=new DOMParser().parseFromString(xml("xl/workbook.xml"),"application/xml");
 const firstSheet=workbook.getElementsByTagName("sheet")[0];
 if(!firstSheet)throw new Error("The Excel workbook has no visible worksheet.");
 const relsDoc=new DOMParser().parseFromString(xml("xl/_rels/workbook.xml.rels"),"application/xml");
 const relId=firstSheet.getAttribute("r:id")||firstSheet.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id");
 const rel=Array.from(relsDoc.getElementsByTagName("Relationship")).find(x=>x.getAttribute("Id")===relId);
 if(!rel)throw new Error("Could not locate the first worksheet in this Excel file.");
 let sheetPath=rel.getAttribute("Target")||"";
 sheetPath=sheetPath.startsWith("/")?sheetPath.slice(1):sheetPath.startsWith("xl/")?sheetPath:"xl/"+sheetPath.replace(/^\.\//,"");
 const sharedDoc=new DOMParser().parseFromString(xml("xl/sharedStrings.xml"),"application/xml");
 const shared=Array.from(sharedDoc.getElementsByTagName("si")).map(si=>Array.from(si.getElementsByTagName("t")).map(t=>t.textContent||"").join(""));
 const sheet=new DOMParser().parseFromString(xml(sheetPath),"application/xml");
 if(sheet.getElementsByTagName("parsererror").length)throw new Error("The first worksheet could not be read. Save it as .xlsx and try again.");
 const colIndex=(ref:string)=>{const letters=(ref.match(/^[A-Z]+/i)||["A"])[0].toUpperCase();let n=0;for(const ch of letters)n=n*26+ch.charCodeAt(0)-64;return n-1;};
 const cellValue=(cell:Element)=>{const type=cell.getAttribute("t");const value=cell.getElementsByTagName("v")[0]?.textContent||"";if(type==="s")return shared[Number(value)]||"";if(type==="inlineStr")return Array.from(cell.getElementsByTagName("t")).map(t=>t.textContent||"").join("");return value;};
 let sourceCompany="";let sourceCompanyHeading="";const parsed:any[]=[];
 for(const row of Array.from(sheet.getElementsByTagName("row"))){
  const excelRow=Number(row.getAttribute("r")||0);const values=new Map<number,string>();
  for(const cell of Array.from(row.getElementsByTagName("c")))values.set(colIndex(cell.getAttribute("r")||"A1"),cellValue(cell).trim());
  const name=values.get(0)||"",stock=values.get(1)||"";if(!name)continue;
  if(!stock){const heading=name.trim();if(/^(name|stock|total|grand total|page\s+\d+)$/i.test(heading))continue;sourceCompanyHeading=heading;sourceCompany=heading.replace(/\s*\([A-Z0-9-]+\)\s*$/i,"").trim();continue;}
  if(/^(name|stock)$/i.test(name))continue;const quantity=Number(stock.replace(/,/g,""));if(!Number.isFinite(quantity)||!sourceCompany)continue;
  parsed.push({row_number:excelRow,product_name:name,company_name:sourceCompany,source_company_heading:sourceCompanyHeading,stock_quantity:quantity,stock_status:quantity>0?"in_stock":"out_of_stock",selected:false,search_all_companies:false,candidates:[],selected_product_id:"",selected_product_name:"",selected_company_name:"",match_state:"not_searched"});
 }
 if(!parsed.length)throw new Error("No product rows were found. Expected company headings in column A and product/stock values in columns A/B.");
 return parsed;
}

type CompositionMasterCsvRow={ingredient_master_entry:string;strength:string;row_number:number};
function parseCompositionMasterCsv(source:string):CompositionMasterCsvRow[]{
  const input=source.replace(/^\uFEFF/,"");const matrix:string[][]=[];let row:string[]=[];let cell="";let quoted=false;
  for(let i=0;i<input.length;i++){const ch=input[i];if(ch==='"'&&quoted&&input[i+1]==='"'){cell+='"';i++;}else if(ch==='"'){quoted=!quoted;}else if(ch===","&&!quoted){row.push(cell.trim());cell="";}else if((ch==="\n"||ch==="\r")&&!quoted){if(ch==="\r"&&input[i+1]==="\n")i++;row.push(cell.trim());if(row.some(v=>v!==""))matrix.push(row);row=[];cell="";}else cell+=ch;}
  row.push(cell.trim());if(row.some(v=>v!==""))matrix.push(row);if(matrix.length<2)throw new Error("The CSV must contain a header row and at least one ingredient.");
  const headers=matrix[0].map(v=>v.toLowerCase().replace(/[^a-z0-9]/g,""));
  const nameIndex=headers.findIndex(h=>["ingredientmasterentry","ingredientmaster","ingredientname"].includes(h));
  const strengthIndex=headers.findIndex(h=>h==="strength");
  if(nameIndex<0)throw new Error("Required column: ingredient_master_entry. The strength column is optional.");
  const parsed=matrix.slice(1).map((cells,i)=>({ingredient_master_entry:(cells[nameIndex]||"").trim(),strength:strengthIndex<0?"":(cells[strengthIndex]||"").trim(),row_number:i+2})).filter(r=>r.ingredient_master_entry||r.strength);
  for(const r of parsed){
    if(!r.ingredient_master_entry)throw new Error("Row "+r.row_number+": ingredient_master_entry is blank.");
  }
  return parsed;
}


type PublicRoute={kind:"product"|"company"|"division"|"brand"|"distributor"|"composition"|"city";slug:string};
function parsePublicRoute(path:string):PublicRoute|null{
  const match=path.match(/^\/(product|company|division|brand|distributor|composition|city)\/([^/]+)\/?$/i);
  return match?{kind:match[1].toLowerCase() as PublicRoute["kind"],slug:decodeURIComponent(match[2])}:null;
}
function publicSlug(value:string){return value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");}
function PublicRecordPage({route}:{route:PublicRoute}){
  const [record,setRecord]=useState<any|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [reportOpen,setReportOpen]=useState(false);const [reportReason,setReportReason]=useState("not_authorised");const [reportExplanation,setReportExplanation]=useState("");const [reportMessage,setReportMessage]=useState("");const [reportBusy,setReportBusy]=useState(false);
  useEffect(()=>{
    let active=true;setLoading(true);setError("");
    fetchPublicDirectoryRecord(route.kind,route.slug).then((value:any)=>{if(active){setRecord(value);if(!value)setError("This directory record could not be found or is not publicly available.");}})
      .catch((e:any)=>{if(active)setError(e instanceof Error?e.message:"This record is temporarily unavailable.");})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[route.kind,route.slug]);
  const linked=record?.distributor_accounts||{};
  useEffect(()=>{if(route.kind==="distributor"&&record?.account_id)void trackDistributorEvent(record.account_id,"profile_view").catch(()=>{});},[route.kind,record?.account_id]);
  const title=record?.name||record?.legal_business_name||linked?.legal_business_name||route.slug.replace(/-/g," ").replace(/\\b\\w/g,(c:string)=>c.toUpperCase());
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
    ["Business address",linked.business_address],
    ["Public phone",record?.public_phone],
    ["WhatsApp",record?.public_whatsapp],
    ["Public email",record?.public_email],
    ["Website",record?.website]
  ]:route.kind==="company"?[
    ["Headquarters",[record?.headquarters_city,record?.headquarters_country].filter(Boolean).join(", ")],
    ["Website",record?.official_website_url],
    ["Description",record?.description],
    ["Verification",record?.verification_status]
  ]:route.kind==="product"?[
    ["Company",record?.company_name],
    ["Division",record?.division_name],
    ["Brand",record?.brand_name],
    ["Strength",[record?.strength_value,record?.strength_unit].filter(Boolean).join(" ")||record?.strength_text],
    ["Dosage form",record?.dosage_form],
    ["Release type",record?.release_type],
    ["Generic name",record?.generic_name],
    ["Product variant",record?.product_variant],
    ["Composition",Array.isArray(record?.structured_composition)&&record.structured_composition.length?record.structured_composition.map((x:any)=>[x.ingredient_name,x.strength_value,x.strength_unit,x.salt_form].filter(Boolean).join(" ")).join(" + "):record?.composition||"Composition not yet supplied"],
    ["Verification",record?.verification_status]
  ]:[
    ["Parent company",record?.company_name||record?.companies?.name],
    ["Description",record?.description],
    ["Location",record?.district_name||record?.state_name],
    ["Verification",record?.verification_status]
  ];
  const relatedLinks=route.kind==="product"?[
    record?.company_name?{kind:"company",name:record.company_name}:null,
    record?.division_name?{kind:"division",name:record.division_name}:null,
    record?.brand_name?{kind:"brand",name:record.brand_name}:null
  ].filter(Boolean) as {kind:string;name:string}[]:[];
  return <div className="public-shell"><header className="public-header"><a className="public-brand" href="/"><img src="/Pharma%20Grid.png" alt="Pharma Grid"/><b>Pharma Grid</b></a><nav className="public-links"><a href="/">Product search</a><a href="/distributor/">Distributor portal</a><a className="outline-button" href="/admin/">Admin</a></nav></header><main className="public-detail-wrap"><div className="public-breadcrumb"><a href="/">Home</a><span>/</span><span>{route.kind}</span><span>/</span><b>{title}</b></div>{loading?<div className="public-detail-card"><p>Loading directory record…</p></div>:error?<div className="public-detail-card"><p className="eyebrow">DIRECTORY RECORD</p><h1>{title}</h1><p>{error}</p><a className="primary-button" href="/">Back to search</a></div>:<><section className="public-detail-hero"><p className="eyebrow">PHARMA GRID DIRECTORY · {route.kind.toUpperCase()}</p><h1>{title}</h1><p>Directory information and verified relationships, where available.</p><span className={record?.verification_status==="verified"?"public-verified-label":"public-unverified-label"}>{record?.verification_status==="verified"?"Verified":"Verification status: "+(record?.verification_status||"Not stated")}</span></section><section className="public-detail-card"><h2>Overview</h2><div className="public-detail-grid">{fields.filter(([,value])=>value!==undefined&&value!==null&&value!=="").map(([label,value])=><div className="public-detail-field" key={String(label)}><small>{label}</small><p>{String(value)}</p></div>)}</div></section>{route.kind==="distributor"&&Array.isArray(record?.companies)&&record.companies.length>0&&<section className="public-detail-card"><h2>Companies represented</h2><p className="muted">{record.companies.length.toLocaleString("en-IN")} verified distributorship relationships listed for this distributor.</p><div className="public-related-links">{record.companies.map((company:any,index:number)=><div key={company.id||index}><small>{company.division_name?"Division: "+company.division_name:company.category||"Company"}</small><b>{company.company_name}</b><span>{[company.territory,company.location_city,company.location_district].filter(Boolean).join(" · ")}</span></div>)}</div></section>}{["distributor","product","company","brand"].includes(route.kind)&&<section className="public-detail-card"><h2>Report incorrect information</h2><p className="muted">Help keep Pharma Grid accurate. Reports are reviewed before any directory relationship is changed.</p>{!reportOpen?<button className="outline-button" onClick={()=>{setReportOpen(true);setReportMessage("");}}>Report this record</button>:<div className="decision-area"><label>Reason for report</label><select value={reportReason} onChange={e=>setReportReason(e.target.value)}><option value="not_authorised">Distributor is not authorised for this company/product</option><option value="wrong_company">Wrong company relationship</option><option value="wrong_product">Wrong product information</option><option value="outdated_information">Information is outdated</option><option value="duplicate_listing">Duplicate listing</option><option value="other">Other issue</option></select><label style={{marginTop:10}}>Additional details (optional)</label><textarea value={reportExplanation} onChange={e=>setReportExplanation(e.target.value)} maxLength={2000} placeholder="Explain what appears incorrect…"/><div className="decision-actions"><button className="outline-button" onClick={()=>setReportOpen(false)}>Cancel</button><button className="primary-button" disabled={reportBusy} onClick={async()=>{setReportBusy(true);setReportMessage("");try{await submitDirectoryDispute(null,{entity_type:route.kind==="distributor"?"distributor":route.kind==="product"?"product":route.kind==="company"?"company":route.kind==="brand"?"brand":"product",reason:reportReason,explanation:reportExplanation,account_id:route.kind==="distributor"?(record?.account_id||record?.id):undefined,product_id:route.kind==="product"?record?.id:undefined,company_id:route.kind==="company"?record?.id:undefined,brand_id:route.kind==="brand"?record?.id:undefined});setReportMessage("Report submitted for review. No automatic changes were made.");setReportOpen(false);setReportExplanation("");}catch(e){setReportMessage(e instanceof Error?e.message:"Could not submit your report.");}finally{setReportBusy(false);}}}>{reportBusy?"Submitting…":"Submit report"}</button></div></div>}{reportMessage&&<p className="search-feedback">{reportMessage}</p>}</section>}{relatedLinks.length>0&&<section className="public-detail-card"><h2>Related directory records</h2><div className="public-related-links">{relatedLinks.map(link=><a key={link.kind} href={"/"+link.kind+"/"+publicSlug(link.name)+"/"}><small>{link.kind}</small><b>{link.name}</b><span>View profile →</span></a>)}</div></section>}</>}</main><footer className="public-footer">Pharma Grid · Pharmaceutical directory and distribution network</footer></div>;
}

function App() {
  const workspaceFromLocation = ():Workspace => {
    const path=window.location.pathname.replace(/\/+$/,"");
    if(path.endsWith("/distributor")) return "distributor";
    if(path.endsWith("/admin") || new URLSearchParams(window.location.hash.slice(1)).get("type")==="recovery") return "admin";
    const requested=new URLSearchParams(window.location.search).get("workspace");
    return requested==="admin"?"admin":requested==="distributor"?"distributor":"retailer";
  };
  const [workspace, setWorkspace] = useState<Workspace>(workspaceFromLocation);
  const [page, setPageState] = useState<AdminPage>(() => (window.history.state?.page as AdminPage) || "home");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [searchType, setSearchType] = useState("Everything");
  const [distributorStep, setDistributorStep] = useState(1);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [inviteCallbackError, setInviteCallbackError] = useState("");
  const [adminRole, setAdminRole] = useState(false);
  const [adminRoleName,setAdminRoleName]=useState<string|null>(null);
  const [passwordRecovery,setPasswordRecovery] = useState(()=>new URLSearchParams(window.location.hash.slice(1)).get("type")==="recovery");
  const [publicRoute,setPublicRoute]=useState<PublicRoute|null>(()=>{const routeParam=new URLSearchParams(window.location.search).get("route");return parsePublicRoute(routeParam||window.location.pathname);});

  useEffect(() => {
    const params=new URLSearchParams(window.location.search);
    const routeParam=params.get("route");
    if(routeParam){const routePath=routeParam.startsWith("/")?routeParam:"/"+routeParam;window.history.replaceState({pharmaGrid:true,workspace:"retailer",page:"home"},"",routePath);setPublicRoute(parsePublicRoute(routePath));}
    else if(params.get("home")==="1"){window.history.replaceState({pharmaGrid:true,workspace:"retailer",page:"home"},"","/");setPublicRoute(null);}
    if(!window.history.state?.pharmaGrid) window.history.replaceState({pharmaGrid:true,workspace:workspaceFromLocation(),page:"home"},"",window.location.href);
    const handlePopState=(event:PopStateEvent)=>{
      setPublicRoute(parsePublicRoute(window.location.pathname));
      setWorkspace(workspaceFromLocation());
      setPageState((event.state?.page as AdminPage)||"home");
      setMobileOpen(false);
      setNotice("");
    };
    window.addEventListener("popstate",handlePopState);
    return ()=>window.removeEventListener("popstate",handlePopState);
  }, []);
  const setPage=(next:AdminPage)=>{
    window.history.pushState({pharmaGrid:true,workspace:"admin",page:next},"","/admin/");
    setPageState(next);
    setMobileOpen(false);
  };
  useEffect(() => { loadAuthSession().then(setSession).catch((error) => { if (new URLSearchParams(window.location.search).get("invite") === "1") setInviteCallbackError(error instanceof Error ? error.message : "The invitation link could not be verified."); }).finally(() => setAuthReady(true)); }, []);
  useEffect(() => {
    if (!session) { setAdminRole(false); setAdminRoleName(null); return; }
    getMyAdminRole(session).then(role=>{setAdminRoleName(role);setAdminRole(Boolean(role));}).catch(() => {setAdminRole(false);setAdminRoleName(null);});
  }, [session]);
  const title = useMemo(() => adminNav.find(x => x.id === page)?.label ?? (page==="directory-companies"?"Companies":page==="directory-subsidiaries"?"Subsidiary companies":page==="directory-divisions"?"Divisions":page==="directory-brands"?"Brands":"Home"), [page]);
  const showNotice = (message: string) => setNotice(message);
  const changeWorkspace = (next: Workspace) => {
    const path=next==="admin"?"/admin/":next==="distributor"?"/distributor/":"/app/";
    window.history.pushState({pharmaGrid:true,workspace:next,page:"home"},"",path);
    setWorkspace(next); setPageState("home"); setMobileOpen(false); setNotice("");
  };

  if (workspace === "retailer" && publicRoute) return <PublicRecordPage route={publicRoute}/>;
  if (workspace === "admin" && !authReady) return <div className="auth-loading">Connecting securely to Pharma Grid…</div>;
  if (passwordRecovery && session) return <PasswordRecoveryScreen session={session} destination={workspace} onComplete={()=>{const next=workspace==="distributor"?"distributor":"admin";setPasswordRecovery(false);window.history.replaceState({pharmaGrid:true,workspace:next,page:"home"},"",next==="distributor"?"/distributor/":"/admin/");setWorkspace(next);setPageState("home");}} />;
  if (passwordRecovery && authReady && !session) return <div className="portal-shell"><main className="portal-content"><h1>Reset link could not be verified</h1><p className="public-lead">This recovery link may have expired or already been used. Request a new password reset email and open the newest link.</p><a className="primary-button" href={workspace==="distributor"?"/distributor/":"/admin/"}>Return to sign in</a></main></div>;
  if (workspace === "admin" && !session) return <AuthScreen onAuthenticated={setSession} onGoDistributor={() => changeWorkspace("distributor")} />;
  if (workspace === "admin" && !adminRole) return <AdminAccessPending session={session!} onSignOut={async()=>{await signOut(session);setSession(null);}} />;

  return (
    <div key={workspace} className={workspace === "admin" ? "app-shell admin-theme" : "app-shell light-theme"}>
      {workspace === "admin" ? (
        <>
          <aside className={mobileOpen ? "sidebar open" : "sidebar"}>
            <a className="brand" href="/app/"><img src="/Pharma%20Grid.png" alt="Pharma Grid" /><span>Pharma Grid<small>ADMIN WORKSPACE</small></span></a>
            <div className="side-caption">YOUR WORKSPACE</div>
            <div className="workspace-switch">
              <button onClick={() => changeWorkspace("retailer")}>Retailer</button>
              <button onClick={() => changeWorkspace("distributor")}>Distributor</button>
              <button className="selected">Admin</button>
            </div>
            <div className="side-caption nav-caption">MANAGE PHARMA GRID</div>
            <nav className="side-nav admin-group-nav">
              {adminNavGroups.map(group=>{
                const items=adminNav.filter(item=>group.items.includes(item.id)&&(
                  adminRoleName==="admin" ||
                  item.id==="home" ||
                  (item.id==="reports"&&["review_manager","data_manager","distributor_manager"].includes(adminRoleName||"")) ||
                  (item.id==="demand"&&adminRoleName==="analytics_viewer") ||
                  (item.id==="support"&&["review_manager","distributor_manager"].includes(adminRoleName||""))
                ));
                if(!items.length)return null;
                return <div className="admin-nav-group" key={group.number}>
                  <div className="admin-nav-group-title">{group.number} · {group.title}</div>
                  {items.map(item=>{
                    const Icon=item.icon;
                    const label=item.id==="home"&&adminRoleName!=="admin"?"My admin workspace":item.label;
                    return <button key={item.id} className={page===item.id?"active":""} onClick={()=>{setPage(item.id);setMobileOpen(false);}}>
                      <Icon size={17}/><span>{label}</span>
                    </button>;
                  })}
                </div>;
              })}
            </nav>
            <div className="sidebar-help"><CircleHelp size={17}/><span><b>Need help?</b><small>Each section includes simple steps. You do not need to know coding.</small></span></div>
            <div className="sidebar-foot"><span className="live-dot"/> Live database · Admin access</div>
          </aside>
          {mobileOpen && <button className="scrim" aria-label="Close menu" onClick={() => setMobileOpen(false)} />}
          <main className="main-area">
            <header className="topbar">
              <button className="menu-button" onClick={() => setMobileOpen(!mobileOpen)} aria-label="Toggle menu">{mobileOpen ? <X/> : <Menu/>}</button>
              <div><div className="crumb">PHARMA GRID / {adminRoleName==="admin"?"SUPER ADMIN":String(adminRoleName||"ADMIN").replaceAll("_"," ").toUpperCase()}</div><h1>{title}</h1></div>
              <div className="top-right"><span className="preview-pill live-pill">LIVE DATABASE</span><div className="avatar">A</div><button className="text-button" onClick={async()=>{await signOut(session);setSession(null);}}>Sign out</button></div>
            </header>
            <section className="content">
              {page === "home" && (adminRoleName==="admin" ? <AdminHome session={session!} onNavigate={setPage}/> : <div className="page-intro"><p className="eyebrow">LIMITED ADMIN ACCESS</p><h2>{String(adminRoleName||"Administrator").replaceAll("_"," ")}</h2><p className="muted">Your access is limited to the tools assigned to this role. Super Admin retains control of administrator assignments, master database deletion, global settings and sponsored placements.</p></div>)}
              {page === "reports" && <DirectoryDisputesPage session={session!} onNotice={showNotice}/>}
              {page === "demand" && <SearchDemandPage session={session!}/>}
              {page === "support" && <DistributorSupportAdminPage session={session!} onNotice={showNotice}/>}
              {page === "admin-roles" && adminRoleName==="admin" && <AdminRoleManagementPage session={session!} onNotice={showNotice}/ >}
              {page === "applications" && <ReviewPage kind="applications" session={session!} onNotice={showNotice}/>}
              {page === "all-distributors" && <AllDistributorsPage session={session!} onNotice={showNotice}/>}
              {page === "changes" && <ReviewPage kind="claims" session={session!} onNotice={showNotice}/>}
              {page === "distributorship-directory" && <DistributorshipDirectoryPage session={session!} onNotice={showNotice}/>}
              {page === "matches" && <ProductMatchingPage session={session!} onNotice={showNotice}/>}
              {page === "directory" && <DirectoryPage session={session!} onNotice={showNotice} onNavigate={setPage}/>}
              {page === "directory-proposals" && <DirectoryProposalsPage session={session!} onNotice={showNotice}/>}
              {page === "directory-companies" && <DirectoryEntityPage session={session!} kind="companies" onNotice={showNotice} onBack={()=>setPage("directory")} onOpenSubsidiaries={()=>setPage("directory-subsidiaries")}/>}
              {page === "directory-subsidiaries" && <DirectoryEntityPage session={session!} kind="subsidiary_companies" onNotice={showNotice} onBack={()=>setPage("directory")}/>}
              {page === "directory-divisions" && <DirectoryEntityPage session={session!} kind="divisions" onNotice={showNotice} onBack={()=>setPage("directory")}/>}
              {page === "directory-brands" && <DirectoryEntityPage session={session!} kind="brands" onNotice={showNotice} onBack={()=>setPage("directory")}/>}

              {page === "products" && <ProductManagementPage session={session!} onNotice={showNotice}/>}
              {page === "composition" && <CompositionImportPage session={session!} onNotice={showNotice}/>}
              {page === "universal-import" && <UniversalImportCentre session={session!} onNotice={showNotice}/>}
              {page === "imports" && <ImportPage session={session!} onNotice={showNotice}/>}
              {page === "territories" && <TerritoryPage session={session!} onNotice={showNotice}/>}
              {page === "analytics" && <AnalyticsPage session={session!}/ >}
              {notice && <div className="inline-notice"><CheckCircle2 size={17}/>{notice}</div>}
            </section>
          </main>
        </>
      ) : workspace === "retailer" ? (
        <PublicWorkspace search={search} setSearch={setSearch} searchType={searchType} setSearchType={setSearchType} onSwitch={changeWorkspace}/>
      ) : (
        <DistributorWorkspace step={distributorStep} setStep={setDistributorStep} onSwitch={changeWorkspace} onNotice={showNotice} notice={notice} session={session} onSessionChange={setSession} inviteCallbackError={inviteCallbackError}/>
      )}
    </div>
  );
}

function AuthScreen({onAuthenticated,onGoDistributor}:{onAuthenticated:(session:AuthSession)=>void;onGoDistributor:()=>void}) {
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const submit=async()=>{
    setBusy(true);setError("");setMessage("");
    try { onAuthenticated(await signInWithEmail(email,password)); }
    catch(e){setError(e instanceof Error?e.message:"Could not sign in. Check your details and try again.");}
    finally{setBusy(false);}
  };
  const recover=async()=>{
    setBusy(true);setError("");setMessage("");
    try{await sendPasswordRecoveryEmail(email);setMessage("Password reset email sent. Open the newest email and follow its link to set a new password.");}
    catch(e){setError(e instanceof Error?e.message:"Could not send the password reset email.");}
    finally{setBusy(false);}
  };
  return <div className="portal-shell"><header className="public-header"><a className="public-brand" href="/"><img src="/Pharma%20Grid.png" alt="Pharma Grid"/><b>Pharma Grid</b></a><div className="public-links"><button onClick={onGoDistributor}>Distributor portal</button></div></header><main className="portal-content"><p className="eyebrow">SECURE ADMIN ACCESS</p><h1>Administrator sign in</h1><p className="public-lead">Sign in with the administrator account assigned to Pharma Grid.</p><div className="portal-card auth-card"><label>Administrator email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="username" placeholder="Enter admin email"/></label><label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" placeholder="Enter password"/></label>{error&&<div className="auth-error">{error}</div>}{message&&<div className="auth-success">{message}</div>}<button className="primary-button login-submit" disabled={busy||!email.trim()||!password} onClick={submit}>{busy?"Signing in…":"Sign in securely"} <ArrowRight size={16}/></button><button className="text-button" disabled={busy||!email.trim()} onClick={recover}>Forgot password? Send reset email</button><p className="login-footnote">Administrator access is restricted to accounts explicitly assigned the admin role.</p></div></main></div>;
}

function PasswordRecoveryScreen({session,destination,onComplete}:{session:AuthSession;destination:Workspace;onComplete:()=>void}) {
  const [password,setPassword]=useState("");
  const [confirm,setConfirm]=useState("");
  const [showPassword,setShowPassword]=useState(false);
  const [showConfirm,setShowConfirm]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const submit=async()=>{
    setBusy(true);setError("");setMessage("");
    try{await updateAccountPassword(session,password);setMessage("Your password has been updated. Opening the administrator sign-in…");setTimeout(onComplete,900);}
    catch(e){setError(e instanceof Error?e.message:"Could not update your password.");}
    finally{setBusy(false);}
  };
  return <div className="portal-shell"><header className="public-header"><a className="public-brand" href="/"><img src="/Pharma%20Grid.png" alt="Pharma Grid"/><b>Pharma Grid</b></a></header><main className="portal-content"><p className="eyebrow">ACCOUNT RECOVERY</p><h1>Set a new password</h1><p className="public-lead">Create a new password for {session.user.email||(destination==="distributor"?"your distributor account":"your administrator account")}.</p><div className="portal-card auth-card"><label>New password<div className="password-input-wrap"><input type={showPassword?"text":"password"} value={password} onChange={e=>setPassword(e.target.value)} autoComplete="new-password" placeholder="At least 8 characters"/><button type="button" className="password-toggle" onClick={()=>setShowPassword(v=>!v)} aria-label="Show or hide password">{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label><label>Confirm new password<div className="password-input-wrap"><input type={showConfirm?"text":"password"} value={confirm} onChange={e=>setConfirm(e.target.value)} autoComplete="new-password" placeholder="Enter the password again"/><button type="button" className="password-toggle" onClick={()=>setShowConfirm(v=>!v)} aria-label="Show or hide confirmation">{showConfirm?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label>{error&&<div className="auth-error">{error}</div>}{message&&<div className="auth-success">{message}</div>}<button className="primary-button login-submit" disabled={busy||password.length<8||password!==confirm} onClick={submit}>{busy?"Updating password…":"Update password"} <ArrowRight size={16}/></button></div></main></div>;
}

function AdminAccessPending({session,onSignOut}:{session:AuthSession;onSignOut:()=>void}) {
  return <div className="portal-shell"><header className="public-header"><a className="public-brand" href="../"><img src="/Pharma%20Grid.png" alt="Pharma Grid"/><b>Pharma Grid</b></a></header><main className="portal-content"><p className="eyebrow">ADMIN ACCESS CONTROL</p><h1>Administrator role not assigned</h1><p className="public-lead">You are signed in as {session.user.email||"this account"}, but this account has not been granted the Pharma Grid administrator role.</p><div className="portal-card auth-card"><p>For security, distributor accounts cannot access administrator controls. The project owner must explicitly assign the admin role in the Pharma Grid database.</p><button className="outline-button" onClick={onSignOut}>Sign out</button></div></main></div>;
}


function DirectoryDisputesPage({session,onNotice}:{session:AuthSession;onNotice:(s:string)=>void}) {
  const [rows,setRows]=useState<any[]>([]);
  const [selected,setSelected]=useState<any|null>(null);const [note,setNote]=useState("");const [busy,setBusy]=useState(true);const [saving,setSaving]=useState(false);const [error,setError]=useState("");
  const load=async()=>{setBusy(true);setError("");try{const data=await fetchDirectoryDisputes(session,null);setRows(Array.isArray(data)?data:[]);setSelected((old:any)=>old?(data||[]).find((x:any)=>x.id===old.id)||null:null);}catch(e){setError(e instanceof Error?e.message:"Could not load data reports.");}finally{setBusy(false);}};
  useEffect(()=>{void load();},[session.user.id]);
  const decide=async(status:"investigating"|"corrected"|"dismissed")=>{if(!selected)return;if(status!=="investigating"&&!note.trim()){setError("Add a note before closing a report.");return;}setSaving(true);setError("");try{await reviewDirectoryDispute(session,selected.id,status,note);onNotice("Report updated: "+status+".");setNote("");await load();}catch(e){setError(e instanceof Error?e.message:"Could not update this report.");}finally{setSaving(false);}};
  return <div><div className="page-intro"><p className="eyebrow">DIRECTORY QUALITY CONTROL</p><h2>Reported incorrect information</h2><p className="muted">Review retailer and public reports about incorrect distributor authorisations or directory relationships. A report never removes a distributor automatically.</p></div>
    {error&&<div className="auth-error">{error}</div>}<div className="review-workspace"><section className="review-list-panel"><div className="list-panel-heading"><b>Reports</b><span>{rows.length} total</span></div>{busy?<div className="empty-list">Loading reports…</div>:rows.length===0?<div className="empty-list">No reports have been submitted.</div>:rows.map(row=><button key={row.id} className={"review-select-card "+(selected?.id===row.id?"chosen":"")} onClick={()=>{setSelected(row);setNote(row.admin_note||"");}}><span className="review-select-main"><b>{row.entity_type.replaceAll("_"," ")}</b><small>{row.reason.replaceAll("_"," ")} · {new Date(row.created_at).toLocaleString()}</small><small>{row.status}</small></span></button>)}</section>
    <section className="review-detail-panel">{!selected?<div className="empty-list">Select a report to review.</div>:<><div className="detail-header"><div><p className="eyebrow">REPORT DETAILS</p><h3>{selected.entity_type.replaceAll("_"," ")}</h3><p className="detail-subtitle">{selected.reason.replaceAll("_"," ")} · {selected.status}</p></div><span className="status-tag">{selected.status}</span></div><div className="detail-section"><h4>Reporter explanation</h4><p className="muted">{selected.explanation||"No additional explanation supplied."}</p><p className="muted">Record IDs: {selected.product_id||selected.account_id||selected.company_id||selected.brand_id||"Not available"}</p></div><div className="decision-area"><label>Administrator note</label><textarea value={note} onChange={e=>setNote(e.target.value)} placeholder="Record what you checked or corrected…"/><div className="decision-actions"><button className="outline-button" disabled={saving||selected.status!=="pending"} onClick={()=>void decide("investigating")}>Investigate</button><button className="primary-button" disabled={saving} onClick={()=>void decide("corrected")}>Mark corrected</button><button className="outline-button" disabled={saving} onClick={()=>void decide("dismissed")}>Dismiss</button></div></div></>}</section></div><button className="outline-button" style={{marginTop:12}} onClick={()=>void load()}>Refresh reports</button>
  </div>;
}


function DistributorSupportPanel({session,accountId}:{session:AuthSession;accountId:string}){
 const [rows,setRows]=useState<any[]>([]);const [subject,setSubject]=useState("");const [category,setCategory]=useState("account");const [message,setMessage]=useState("");const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [notice,setNotice]=useState("");const [error,setError]=useState("");
 const load=async()=>{setLoading(true);setError("");try{setRows(await fetchMyDistributorSupportRequests(session,accountId));}catch(e){setError(e instanceof Error?e.message:"Could not load support requests.");}finally{setLoading(false);}};
 useEffect(()=>{void load();},[session.user.id,accountId]);
 const submit=async()=>{setBusy(true);setNotice("");setError("");try{await submitMyDistributorSupportRequest(session,accountId,subject.trim(),category,message.trim());setSubject("");setMessage("");setNotice("Support request submitted successfully.");await load();}catch(e){setError(e instanceof Error?e.message:"Could not submit your request.");}finally{setBusy(false);}};
 const label=(v:string)=>String(v||"").replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase());
 return <div className="dashboard-panel distributor-support-panel"><div className="dashboard-panel-heading"><div><p className="eyebrow">PHARMA GRID ASSISTANCE</p><h2>Help & support</h2><p>Raise an account or portal issue. Your request stays linked to this distributor business.</p></div><span className="dashboard-status">Private support</span></div>
 <div className="support-request-form"><div className="dashboard-form-grid"><label>Issue category<select value={category} onChange={e=>setCategory(e.target.value)}><option value="account">Account access</option><option value="business_profile">Business profile</option><option value="documents">GST & licences</option><option value="distributorships">Distributorships</option><option value="product_catalogue">Product catalogue</option><option value="service_areas">Service areas</option><option value="technical">Technical issue</option><option value="other">Other</option></select></label><label>Subject<input value={subject} onChange={e=>setSubject(e.target.value)} maxLength={160} placeholder="Briefly describe the issue"/></label><label className="dashboard-form-wide">Details<textarea value={message} onChange={e=>setMessage(e.target.value)} rows={5} maxLength={5000} placeholder="Explain what happened, which page or record is affected, and what you expected to happen."/></label></div><div className="support-form-footer"><small>{message.length}/5000 characters · Do not include passwords or OTPs.</small><button className="primary-button" disabled={busy||subject.trim().length<4||message.trim().length<10} onClick={()=>void submit()}>{busy?"Submitting…":"Submit support request"}</button></div></div>
 {notice&&<p className="auth-message">{notice}</p>}{error&&<p className="auth-error">{error}</p>}
 <div className="document-list-heading"><h3>Your support requests</h3><button className="outline-button" onClick={()=>void load()}>Refresh</button></div>
 {loading?<p className="muted">Loading your requests…</p>:rows.length?<div className="support-request-list">{rows.map(row=><article key={row.id}><div><b>{row.subject}</b><small>{label(row.category)} · {new Date(row.created_at).toLocaleString("en-IN")}</small><p>{row.message}</p>{row.admin_note&&<div className="support-admin-note"><b>Administrator response</b><span>{row.admin_note}</span></div>}</div><span className={"claim-status status-"+row.status}>{label(row.status)}</span></article>)}</div>:<div className="dashboard-empty">No support requests submitted yet.</div>}
 </div>;
}
function DistributorSupportAdminPage({session,onNotice}:{session:AuthSession;onNotice:(message:string)=>void}){
 const [rows,setRows]=useState<any[]>([]);const [status,setStatus]=useState("pending");const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [saving,setSaving]=useState<string|null>(null);const [notes,setNotes]=useState<Record<string,string>>({});
 const load=async()=>{setLoading(true);setError("");try{setRows(await fetchAdminDistributorSupportRequests(session,status==="all"?null:status));}catch(e){setError(e instanceof Error?e.message:"Could not load support requests.");}finally{setLoading(false);}};
 useEffect(()=>{void load();},[session.user.id,status]);
 const label=(v:string)=>String(v||"").replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase());
 const update=async(row:any,next:string)=>{setSaving(row.id);setError("");try{await reviewAdminDistributorSupportRequest(session,row.id,next,notes[row.id]??row.admin_note??"");onNotice("Support request updated.");await load();}catch(e){setError(e instanceof Error?e.message:"Could not update support request.");}finally{setSaving(null);}};
 return <div><div className="page-intro"><p className="eyebrow">DISTRIBUTOR OPERATIONS</p><h2>Distributor support requests</h2><p className="muted">Review private support requests linked to distributor accounts. Responses are visible only to the requesting distributor and authorised administrators.</p></div><div className="section-heading"><h3>Request queue</h3><select value={status} onChange={e=>setStatus(e.target.value)}><option value="pending">Pending</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option><option value="closed">Closed</option><option value="all">All statuses</option></select></div>{error&&<div className="auth-error">{error}</div>}{loading?<p className="muted">Loading support queue…</p>:rows.length?<div className="support-admin-list">{rows.map(row=><article key={row.id}><div className="support-admin-head"><div><b>{row.subject}</b><small>{label(row.category)} · {new Date(row.created_at).toLocaleString("en-IN")} · Account {row.account_id.slice(0,8)}</small></div><span className={"claim-status status-"+row.status}>{label(row.status)}</span></div><p>{row.message}</p><label>Response / review note<textarea rows={3} value={notes[row.id]??row.admin_note??""} onChange={e=>setNotes(v=>({...v,[row.id]:e.target.value}))} placeholder="Write the response visible to the distributor"/></label><div className="portal-actions"><button className="outline-button" disabled={saving===row.id} onClick={()=>void update(row,"in_progress")}>Mark in progress</button><button className="primary-button" disabled={saving===row.id} onClick={()=>void update(row,"resolved")}>{saving===row.id?"Saving…":"Resolve & send response"}</button><button className="text-button" disabled={saving===row.id} onClick={()=>void update(row,"closed")}>Close</button></div></article>)}</div>:<div className="queue-card"><div className="empty-list">No support requests in this view.</div></div>}</div>;
}

function SearchDemandPage({session}:{session:AuthSession}) {
  const [data,setData]=useState<any|null>(null);const [error,setError]=useState("");const [busy,setBusy]=useState(true);
  const load=async()=>{setBusy(true);setError("");try{setData(await fetchSearchDemandSummary(session));}catch(e){setError(e instanceof Error?e.message:"Could not load search demand analytics.");}finally{setBusy(false);}};
  useEffect(()=>{void load();},[session.user.id]);
  const topMissing=Array.isArray(data?.top_missing)?data.top_missing:[];
  return <div><div className="page-intro"><p className="eyebrow">SEARCH INTELLIGENCE · LAST 30 DAYS</p><h2>Search demand and catalogue gaps</h2><p className="muted">Identify missing products, companies and distributor coverage from real search activity. Search terms are stored without personal account identifiers.</p></div>{error&&<div className="auth-error">{error}</div>}{busy?<p className="muted">Loading search insights…</p>:<><div className="metric-grid"><div className="metric-card"><div className="metric-top">Total searches</div><strong>{data?.total_searches??0}</strong></div><div className="metric-card"><div className="metric-top">Zero-result searches</div><strong>{data?.zero_result_searches??0}</strong></div><div className="metric-card"><div className="metric-top">Results without distributor</div><strong>{data?.no_distributor_searches??0}</strong></div></div><div className="section-heading"><div><h3>Most requested missing entries</h3><p className="muted">Searches that returned no directory results.</p></div><button className="outline-button" onClick={()=>void load()}>Refresh</button></div><div className="queue-card">{topMissing.length===0?<div className="empty-list">No zero-result searches recorded yet.</div>:topMissing.map((row:any,i:number)=><div className="queue-item" key={row.search_type+"-"+row.search_term}><span className="queue-number">{i+1}</span><span className="queue-main"><b>{row.search_term}</b><small>{row.search_type}</small></span><span className="status-tag">{row.searches} searches</span></div>)}</div></>}</div>;
}

function AdminRoleManagementPage({session,onNotice}:{session:AuthSession;onNotice:(s:string)=>void}) {
  const [rows,setRows]=useState<any[]>([]);const [email,setEmail]=useState("");const [role,setRole]=useState("review_manager");const [busy,setBusy]=useState(true);const [saving,setSaving]=useState(false);const [error,setError]=useState("");
  const load=async()=>{setBusy(true);setError("");try{const result=await fetchAdminRoles(session);setRows(Array.isArray(result)?result:[]);}catch(e){setError(e instanceof Error?e.message:"Could not load administrator roles.");}finally{setBusy(false);}};
  useEffect(()=>{void load();},[session.user.id]);
  const add=async()=>{setSaving(true);setError("");try{await assignAdminRole(session,email,role);setEmail("");onNotice("Administrator role assigned.");await load();}catch(e){setError(e instanceof Error?e.message:"Could not assign this role.");}finally{setSaving(false);}};
  const remove=async(userId:string)=>{if(!window.confirm("Remove this delegated administrator role?"))return;setSaving(true);try{await removeAdminRole(session,userId);onNotice("Administrator role removed.");await load();}catch(e){setError(e instanceof Error?e.message:"Could not remove this role.");}finally{setSaving(false);}};
  return <div><div className="page-intro"><p className="eyebrow">SUPER ADMIN ONLY</p><h2>Administrator roles</h2><p className="muted">You remain the only Super Admin. Review Manager can review all reports; Data Manager can review company, brand and product reports; Distributor Manager can review distributor and distributor-product reports; Analytics Viewer can view search-demand metrics. Delegated roles cannot assign administrators, delete master records, change global settings or manage sponsored placements. The invited person must already have a Pharma Grid account. Existing master-data editing and distributor account management remain Super Admin-only until their permissions are separately enabled.</p></div>{error&&<div className="auth-error">{error}</div>}<div className="portal-card"><div className="form-grid"><label>Registered account email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="person@example.com"/></label><label>Role<select value={role} onChange={e=>setRole(e.target.value)}><option value="review_manager">Review Manager</option><option value="data_manager">Data Manager</option><option value="distributor_manager">Distributor Manager</option><option value="analytics_viewer">Analytics Viewer</option></select></label></div><div className="portal-actions"><button className="primary-button" disabled={saving||!email.trim()} onClick={()=>void add()}>{saving?"Saving…":"Assign role"}</button></div></div><div className="section-heading"><h3>Current administrator assignments</h3><button className="outline-button" onClick={()=>void load()}>Refresh</button></div><div className="queue-card">{busy?<div className="empty-list">Loading roles…</div>:rows.map((row:any)=><div className="queue-item" key={row.user_id}><span className="queue-main"><b>{row.email||row.user_id}</b><small>{row.role==="admin"?"Super Admin":row.role.replaceAll("_"," ")}</small></span>{row.role!=="admin"&&<button className="outline-button" disabled={saving} onClick={()=>void remove(row.user_id)}>Remove role</button>}</div>)}</div></div>;
}

function DirectoryProposalsPage({session,onNotice}:{session:AuthSession;onNotice:(s:string)=>void}) {
  const [rows,setRows]=useState<any[]>([]);
  const [busy,setBusy]=useState(true);
  const [selected,setSelected]=useState("");
  const [note,setNote]=useState("");
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  const load=async()=>{setBusy(true);setError("");try{const data=await fetchAdminDirectoryProposals(session);setRows(Array.isArray(data)?data:[]);if(selected&&!data.some((r:any)=>r.id===selected))setSelected("");}catch(e){setError(e instanceof Error?e.message:"Could not load new directory proposals.");}finally{setBusy(false);}};
  useEffect(()=>{void load();},[session.user.id]);
  const active=rows.find(r=>r.id===selected);
  const decide=async(decision:"approved"|"rejected"|"correction_requested")=>{if(!active)return;setSaving(true);try{await reviewAdminDirectoryProposal(session,active.id,decision,note);onNotice("Proposal marked "+decision.replace("_"," ")+". Approval does not automatically publish a master directory record; add and verify the record in Directory Data.");setNote("");await load();}catch(e){setError(e instanceof Error?e.message:"Could not update this proposal.");}finally{setSaving(false);}};
  return <div className="workspace-grid"><section className="workspace-main"><div className="section-heading"><div><h2>New directory entry proposals</h2><p className="muted">Review distributor-submitted companies, divisions, brands and products. Approval here records acceptance of the suggestion; the master record must still be created and verified separately.</p></div><button className="outline-button" onClick={()=>void load()}>Refresh</button></div>{error&&<div className="auth-error">{error}</div>}{busy?<p>Loading proposals…</p>:rows.length===0?<div className="empty-state">No new directory proposals are waiting for review.</div>:<div className="review-list">{rows.map((row:any)=><button key={row.id} className={selected===row.id?"review-row selected":"review-row"} onClick={()=>setSelected(row.id)}><span className="review-row-main"><b>{row.name}</b><small>{row.entity_type.toUpperCase()} · {row.parent_name||"No parent specified"} · {row.distributor_accounts?.legal_business_name||"Distributor"}</small></span><span className="claim-status status-pending">{row.status}</span></button>)}</div>}</section><aside className="workspace-side"><div className="detail-card"><h3>Selected proposal</h3>{!active?<p className="muted">Select a proposal to review its details.</p>:<><p className="eyebrow">{active.entity_type.toUpperCase()}</p><h2>{active.name}</h2><p><b>Parent:</b> {active.parent_name||"Not supplied"}</p><p><b>Submitted by:</b> {active.distributor_accounts?.legal_business_name||"Distributor"}</p><p><b>Location:</b> {[active.distributor_accounts?.business_city_name,active.distributor_accounts?.business_district_name,active.distributor_accounts?.business_state_name].filter(Boolean).join(", ")||"Not available"}</p><p><b>Details:</b> {active.details?.description||"No additional details"}</p><p><b>Submitted:</b> {new Date(active.submitted_at).toLocaleString()}</p><label>Administrator note<textarea rows={4} value={note} onChange={e=>setNote(e.target.value)} placeholder="Explain decision or requested corrections"/></label><div className="portfolio-actions"><button className="primary-button" disabled={saving} onClick={()=>void decide("approved")}>Accept suggestion</button><button className="outline-button" disabled={saving} onClick={()=>void decide("correction_requested")}>Request correction</button><button className="outline-button" disabled={saving} onClick={()=>void decide("rejected")}>Reject</button></div><p className="dashboard-note">Accepting a proposal does not publish it automatically. Verify the company/product details and create the master record in Directory Data or Products.</p></>}</div></aside></div>;
}

function AdminHome({session,onNavigate}:{session:AuthSession;onNavigate:(p:AdminPage)=>void}) {
  const [applications,setApplications]=useState<number|null>(null);
  const [claims,setClaims]=useState<number|null>(null);
  const [directoryStats,setDirectoryStats]=useState<Record<string,number>|null>(null);
  const [summary,setSummary]=useState<any>(null);
  const [directoryStatsLoading,setDirectoryStatsLoading]=useState(true);
  const [dashboardError,setDashboardError]=useState("");
  useEffect(()=>{
    let active=true;
    Promise.all([fetchAdminQueue(session,"applications"),fetchAdminQueue(session,"claims"),fetchPublicDirectoryStats(),fetchAdminDashboardSummary(session)])
      .then(([a,c,stats,metrics])=>{if(!active)return;setApplications(a.length);setClaims(c.length);setDirectoryStats(stats);setSummary(metrics);})
      .catch(error=>{if(!active)return;setDashboardError(error instanceof Error?error.message:"Some dashboard metrics could not be loaded.");setApplications(null);setClaims(null);setSummary(null);})
      .finally(()=>{if(active)setDirectoryStatsLoading(false);});
    return ()=>{active=false;};
  },[session]);
  const metricValue=(value:any)=>summary===null?"—":Number(value||0).toLocaleString("en-IN");
  return <>
    <div className="welcome-row"><div><p className="eyebrow">YOUR DAILY CONTROL CENTRE</p><h2>Administrator dashboard</h2><p className="muted">Live approvals, directory quality, import review and distributor activity.</p></div><button className="primary-button" onClick={() => onNavigate("applications")}>Review pending work <ArrowRight size={16}/></button></div>
    <section className="admin-directory-overview" aria-label="Directory records overview">
      <div className="admin-directory-overview-heading"><div><p>PHARMA GRID NETWORK</p><h3>Directory at a glance</h3><span>Live totals across the public directory</span></div><Database size={25}/></div>
      <div className="admin-directory-overview-grid">{[{label:"Companies",key:"companies"},{label:"Brands",key:"brands"},{label:"Divisions",key:"divisions"},{label:"Products",key:"products"},{label:"Verified distributor records",key:"distributors"}].map(item=><div className="admin-directory-stat" key={item.key}><strong>{directoryStatsLoading?"—":Number(directoryStats?.[item.key]||0).toLocaleString("en-IN")}</strong><span>{item.label}</span></div>)}</div>
    </section>
    {dashboardError&&<div className="auth-error" role="status">{dashboardError}</div>}
    <div className="metric-grid">
      <Metric title="Distributor accounts pending" value={applications===null?"—":String(applications).padStart(2,"0")} note="Account access approval" icon={<Users/>}/>
      <Metric title="Distributorship claims pending" value={claims===null?"—":String(claims).padStart(2,"0")} note="Reviewed independently" icon={<ClipboardList/>}/>
      <Metric title="Approved distributor accounts" value={metricValue(summary?.approvedAccounts)} note="Accounts cleared by an administrator" icon={<Building2/>}/>
      <Metric title="Public distributor listings" value={metricValue(summary?.publicListings)} note="Approved accounts opted into public listing" icon={<Eye/>}/>
      <Metric title="Directory proposals pending" value={metricValue(summary?.pendingProposals)} note="New company, division, brand or product suggestions" icon={<Layers/>}/>
      <Metric title="Correction reports pending" value={metricValue(summary?.pendingDisputes)} note="Retailer and public directory reports" icon={<Search/>}/>
      <Metric title="Source duplicate rows" value={metricValue(summary?.sourceDuplicates)} note="Duplicate source rows held out of product import" icon={<FileSpreadsheet/>}/>
      <Metric title="Distributor activity · 30 days" value={metricValue(summary?.activity30d)} note="Recorded public profile and catalogue events" icon={<Activity/>}/>
    </div>
    <div className="section-heading"><div><h3>Approval workflow</h3><p className="muted">Account access and distributorship publication are separate decisions.</p></div></div>
    <div className="task-grid">
      <TaskCard number="01" title="Approve distributor accounts" text="Verify business identity and contact information before granting distributor portal access." action="Open registrations" onClick={() => onNavigate("applications")} icon={<Users/>}/>
      <TaskCard number="02" title="Approve distributorship claims" text="Review each company, division, brand or product claim separately after account approval." action="Review claims" onClick={() => onNavigate("changes")} icon={<ClipboardList/>}/>
      <TaskCard number="03" title="Review directory proposals" text="Check proposed companies, divisions, brands and products before adding them to the master directory." action="Open proposals" onClick={() => onNavigate("directory-proposals")} icon={<Layers/>}/>
      <TaskCard number="04" title="Review correction reports" text="Investigate reports about incorrect or outdated directory relationships." action="Open reports" onClick={() => onNavigate("reports")} icon={<Search/>}/>
      <TaskCard number="05" title="Manage directory records" text="Maintain company, subsidiary, division, brand, composition and product records." action="Manage directory" onClick={() => onNavigate("directory")} icon={<Building2/>}/>
      <TaskCard number="06" title="Universal Import Centre" text="Import product, company, distributor, coverage and correction data through one controlled workflow." action="Open universal imports" onClick={() => onNavigate("universal-import")} icon={<UploadCloud/>}/>
      <TaskCard number="07" title="Match distributor products" text="Compare submitted product claims with master records before approving distributorships." action="Open product matching" onClick={() => onNavigate("matches")} icon={<PackageSearch/>}/>
      <TaskCard number="08" title="Distributor support" text="Review account and portal support requests from distributor businesses." action="Open support queue" onClick={() => onNavigate("support")} icon={<CircleHelp/>}/>
    </div>
    <div className="section-heading"><div><h3>Recent administrator actions</h3><p className="muted">Latest recorded changes from the audit log.</p></div></div>
    <div className="queue-card">
      {(summary?.recentActions||[]).length?summary.recentActions.map((event:any,index:number)=><div className="queue-item" key={event.id}><span className="queue-number">{String(index+1).padStart(2,"0")}</span><div className="queue-main"><b>{String(event.action||"Action recorded").replaceAll("_"," ")}</b><small>{String(event.entity_type||"Platform").replaceAll("_"," ")} · {new Date(event.created_at).toLocaleString("en-IN")}</small></div><span className="queue-type">Audit log</span><span className="status-tag">Recorded</span><span/></div>):<div className="empty-list">No administrator actions are available in the audit log yet.</div>}
    </div>
    <div className="principle-strip"><ShieldCheck size={20}/><div><b>Account approval is not distributorship approval.</b><p>Every distributorship claim has its own pending, approved, rejected or correction-requested status.</p></div></div>
  </>;
}

function Metric({title,value,note,icon}:{title:string;value:string;note:string;icon:React.ReactNode}) {
  return <article className="metric-card"><div className="metric-top"><span>{title}</span><span className="metric-icon">{icon}</span></div><strong>{value}</strong><small>{note}</small></article>;
}
function TaskCard({number,title,text,action,onClick,icon}:{number:string;title:string;text:string;action:string;onClick:()=>void;icon:React.ReactNode}) {
  return <article className="task-card"><div className="task-top"><span>{number}</span><i>{icon}</i></div><h3>{title}</h3><p>{text}</p><button onClick={onClick}>{action}<ArrowRight size={15}/></button></article>;
}

function ReviewPage({kind,session,onNotice}:{kind:"applications"|"claims";session:AuthSession;onNotice:(s:string)=>void}) {
  const isApps=kind==="applications";
  const [records,setRecords]=useState<any[]>([]);
  const [selectedId,setSelectedId]=useState("");
  const [query,setQuery]=useState("");
  const [note,setNote]=useState("");
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [accountDetails,setAccountDetails]=useState<any>(null);
  const [detailsLoading,setDetailsLoading]=useState(false);
  const [documentBusy,setDocumentBusy]=useState("");
  const [independentVerification,setIndependentVerification]=useState(false);
  const [linkQuery,setLinkQuery]=useState("");
  const [linkResults,setLinkResults]=useState<any[]>([]);
  const [linkBusy,setLinkBusy]=useState(false);
  const [linkError,setLinkError]=useState("");
  const load=async()=>{
    setLoading(true);setError("");
    try { const rows=await fetchAdminQueue(session,kind);setRecords(rows);setSelectedId(current=>rows.some((r:any)=>r.id===current)?current:(rows[0]?.id||"")); }
    catch(e){setError(e instanceof Error?e.message:"Could not load the approval queue.");}
    finally{setLoading(false);}
  };
  useEffect(()=>{load();},[session,kind]);
  const filtered=records.filter(row=>{
    const a=row.distributor_accounts||{};
    return [a.legal_business_name,a.business_city_name,a.business_district_name,row.location_cities?.name,row.requested_name,row.scope].filter(Boolean).join(" ").toLowerCase().includes(query.toLowerCase());
  });
  const selected=records.find(row=>row.id===selectedId)||filtered[0];
  const business=selected?.distributor_accounts||{};
  const verifiedDocument=(type:string)=>((accountDetails?.documents||[]).some((doc:any)=>doc.document_type===type&&doc.verification_status==="verified"&&(!doc.expires_on||new Date(doc.expires_on+"T23:59:59")>=new Date())));
  const missingVerificationDocuments=isApps?[...(!verifiedDocument("gst_certificate")?["GST certificate"]:[]),...(!verifiedDocument("drug_licence")?["drug licence"]:[])]:[];
  useEffect(()=>{
    setLinkQuery(selected?.requested_name||"");setLinkResults([]);setLinkError("");setIndependentVerification(false);
  },[selectedId]);
  useEffect(()=>{
    if(!isApps||!selected?.account_id){setAccountDetails(null);return;}
    let active=true;setDetailsLoading(true);
    fetchAdminDistributor360(session,selected.account_id).then(data=>{if(active)setAccountDetails(data);})
      .catch(e=>{if(active)setError(e instanceof Error?e.message:"Could not load business verification documents.");})
      .finally(()=>{if(active)setDetailsLoading(false);});
    return ()=>{active=false;};
  },[session,isApps,selected?.account_id]);
  const searchClaimMaster=async()=>{
    if(!selected||isApps)return;
    const scope=selected.scope as "company"|"division"|"brand"|"product";
    const term=linkQuery.trim()||selected.requested_name||"";
    if(term.length<2){setLinkError("Enter at least two characters to search.");return;}
    setLinkBusy(true);setLinkError("");setLinkResults([]);
    try{const rows=await searchDistributorDirectory(session,scope,term);setLinkResults(Array.isArray(rows)?rows:[]);if(!rows?.length)setLinkError("No published master records matched. Add or correct the directory record first, then return to link this claim.");}
    catch(e){setLinkError(e instanceof Error?e.message:"Master directory search failed.");}
    finally{setLinkBusy(false);}
  };
  const linkClaimMaster=async(match:any)=>{
    if(!selected)return;
    setLinkBusy(true);setLinkError("");
    try{await linkAdminDistributorshipClaim(session,selected.id,String(match.id));onNotice("Claim linked to "+match.name+" and returned to pending review.");setLinkResults([]);await load();}
    catch(e){setLinkError(e instanceof Error?e.message:"Could not link the claim to the selected master record.");}
    finally{setLinkBusy(false);}
  };
  const openReviewDocument=async(doc:any)=>{
    setDocumentBusy(doc.id);setError("");
    try{const url=await createAdminDistributorDocumentUrl(session,doc.id);window.open(url,"_blank","noopener,noreferrer");}
    catch(e){setError(e instanceof Error?e.message:"Could not open the private verification document.");}
    finally{setDocumentBusy("");}
  };
  const decide=async(decision:"approved"|"rejected"|"correction_requested")=>{
    if(!selected)return;
    if((decision==="rejected"||decision==="correction_requested")&&!note.trim()){onNotice("Add a review note before rejecting or requesting a correction.");return;}
    if(isApps&&decision==="approved"&&missingVerificationDocuments.length>0){
      if(!independentVerification){setError("Verify both documents or explicitly confirm independent verification before approval.");return;}
      if(!note.trim()){setError("A review note is required when approving without verified GST and drug-licence documents.");return;}
    }
    setBusy(true);setError("");
    try {
      await reviewAdminItem(session,kind,isApps?selected.account_id:selected.id,decision,note.trim(),isApps&&decision==="approved"&&missingVerificationDocuments.length>0&&independentVerification);
      let emailNotice = "";
      try {
        await notifyPharmaGridEmail(session,isApps
          ? {event:"account_review",account_id:selected.account_id,decision,note:note.trim()}
          : {event:"claim_review",claim_id:selected.id,decision,note:note.trim()});
        emailNotice = " Notification email accepted by Resend.";
      } catch {
        emailNotice = " Review was saved, but the notification email could not be sent.";
      }
      onNotice((isApps&&decision==="approved"&&missingVerificationDocuments.length>0&&independentVerification?"Conditional account approval saved. The distributor can access the portal; GST certificate and drug licence remain pending with a 2-working-day upload deadline.":isApps?"Distributor account review saved.":"Distributorship claim review saved.")+emailNotice);
      setNote("");await load();
    } catch(e){setError(e instanceof Error?e.message:"The review could not be saved.");}
    finally{setBusy(false);}
  };
  return <>
    <div className="page-intro"><p className="eyebrow">{isApps?"ACCOUNT ACCESS":"DISTRIBUTORSHIP APPROVAL"}</p><h2>{isApps?"Distributor registrations":"Individual distributorship claims"}</h2><p className="muted">{isApps?"Approve the distributor account separately from every distributorship claim.":"Only claims belonging to approved distributor accounts appear here. Each claim is decided independently."}</p></div>
    <div className="how-card"><b>{isApps?"Approving an account does not approve any distributorship":"A claim can be approved only after its distributor account is approved"}</b><p>{isApps?"This grants access to the distributor portal. Company, division, brand and product claims remain pending until separately reviewed.":"Approving a company claim does not approve its divisions, brands or products. Only the exact submitted scope is approved."}</p></div>
    <div className="review-toolbar"><div className="search-field"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search distributor, company or city"/></div><span className="result-count">{loading?"Loading…":filtered.length+" pending"}</span></div>
    {error&&<div className="auth-error">{error}</div>}
    <div className="review-workspace">
      <div className="review-list-panel"><div className="list-panel-heading"><b>Pending review</b><span>{records.length}</span></div>
        {filtered.map(row=>{const a=row.distributor_accounts||{};return <button className={"review-select-card "+(selected?.id===row.id?"chosen":"")} key={row.id} onClick={()=>{setSelectedId(row.id);setNote("");}}>
          <span className="review-avatar">{(a.legal_business_name||row.requested_name||"?").slice(0,1)}</span><span className="review-select-main"><b>{a.legal_business_name||"Distributor"}</b><small>{isApps?"Account registration":row.scope+" claim · "+row.requested_name}</small><small>{[a.business_city_name,a.business_district_name,a.business_state_name].filter(Boolean).join(", ")||"Location not provided"}</small>{!isApps&&<small>Coverage city: {row.location_cities?.name||"Not specified"}</small>}</span><span className="status-tag">Pending</span>
        </button>;})}
        {!loading&&filtered.length===0&&<div className="empty-list">No pending {isApps?"distributor registrations":"claims"} found.</div>}
      </div>
      <div className="review-detail-panel">
        {!selected?<div className="empty-list">Select a pending item to review its details.</div>:<>
          <div className="detail-header"><div><p className="eyebrow">SELECTED SUBMISSION</p><h3>{isApps?business.legal_business_name:rowName(selected)}</h3><span className="detail-subtitle">{isApps?"Distributor account application":"Individual "+selected.scope+" claim"} · {new Date(selected.submitted_at).toLocaleString("en-IN")}</span></div><span className="status-tag">Pending review</span></div>
          {isApps?<><div className="detail-section"><h4>Business and contact information</h4><div className="detail-grid">
            <div><small>Contact person</small><b>{business.contact_person||"—"}</b></div><div><small>Mobile number</small><b>{business.contact_mobile||"—"}</b></div>
            <div><small>Login email</small><b>{business.login_email||"—"}</b></div><div><small>Business PIN</small><b>{business.business_pincode||"—"}</b></div>
            <div><small>City / town</small><b>{business.business_city_name||"—"}</b></div><div><small>District / state</small><b>{[business.business_district_name,business.business_state_name].filter(Boolean).join(", ")||"—"}</b></div>
            <div><small>GSTIN</small><b>{business.gstin||accountDetails?.account?.gstin||"Not provided"}</b></div><div><small>Drug licence number</small><b>{business.drug_license_number||accountDetails?.account?.drug_license_number||"Not provided"}</b></div>
            <div className="wide"><small>Business address</small><b>{business.business_address||"—"}</b></div>
          </div></div>
          <div className="detail-section"><h4>Verification documents</h4>{!detailsLoading&&missingVerificationDocuments.length>0&&<div className="verification-override-card"><b>Approval evidence is incomplete</b><p>Not verified or missing: {missingVerificationDocuments.join(", ")}. Upload and verify both documents, or record an independent verification decision below.</p><label><input type="checkbox" checked={independentVerification} onChange={e=>{const checked=e.target.checked;setIndependentVerification(checked);if(checked&&!note.trim())setNote("Your distributor account is approved on the basis of the business details submitted and independent online verification of your GST and drug-licence details. The GST certificate and drug licence documents are still pending upload and verification. Please upload both documents within 2 working days of this approval. Until the documents are received and verified, they will remain marked as pending.");}}/> Approve account conditionally; allow portal access while both documents remain pending.</label><small>This records your independent verification decision, not document verification. A 2-working-day upload deadline will be saved and shown to the distributor. Saturday and Sunday are excluded; public holidays are not automatically excluded.</small></div>}{detailsLoading?<p className="muted">Loading uploaded documents…</p>:!(accountDetails?.documents||[]).length?<p className="muted">No GST or drug-licence proof has been uploaded. The registration contains applicant-entered details only.</p>:<div className="review-document-list">{accountDetails.documents.map((doc:any)=><article key={doc.id}><div><b>{doc.document_label||doc.document_type}</b><small>{[doc.document_number,doc.original_filename,doc.expires_on?"Expires "+doc.expires_on:""].filter(Boolean).join(" · ")}</small><small>Uploaded {doc.uploaded_at?new Date(doc.uploaded_at).toLocaleString("en-IN"):"—"} · {String(doc.verification_status||"pending").replace(/_/g," ")}</small>{doc.review_note&&<small>Review note: {doc.review_note}</small>}</div><button type="button" className="outline-button" disabled={documentBusy===doc.id} onClick={()=>void openReviewDocument(doc)}>{documentBusy===doc.id?"Opening…":"View document"}</button></article>)}</div>}</div></>:<><div className="detail-section"><h4>Claim details</h4><div className="detail-grid"><div><small>Claim scope</small><b>{selected.scope}</b></div><div><small>Requested record</small><b>{selected.requested_name}</b></div><div><small>Coverage city</small><b>{selected.location_cities?.name||"Not specified"}</b></div><div className="wide"><small>Parent company / hierarchy supplied</small><b>{selected.requested_parent_name||"Not supplied"}</b></div><div className="wide"><small>Distributor</small><b>{business.legal_business_name||"—"}</b></div></div></div>
            {selected.canonical_name&&<div className="detail-section"><h4>Canonical master directory record</h4><div className="detail-grid"><div><small>Master record</small><b>{selected.canonical_name}</b></div><div><small>Master company</small><b>{selected.canonical_company_name||"Not linked"}</b></div>{selected.canonical_subsidiary_company_name&&<div><small>Subsidiary</small><b>{selected.canonical_subsidiary_company_name}</b></div>}{selected.canonical_division_name&&<div><small>Master division</small><b>{selected.canonical_division_name}</b></div>}{selected.canonical_brand_name&&<div><small>Master brand</small><b>{selected.canonical_brand_name}</b></div>}{selected.scope==="product"&&selected.canonical_strength_text&&<div><small>Strength</small><b>{selected.canonical_strength_text}</b></div>}{selected.scope==="product"&&selected.canonical_dosage_form&&<div><small>Dosage form</small><b>{selected.canonical_dosage_form}</b></div>}{selected.scope==="product"&&selected.canonical_release_type&&<div><small>Release type</small><b>{selected.canonical_release_type}</b></div>}{selected.scope==="product"&&selected.canonical_composition&&<div className="wide"><small>Composition</small><b>{selected.canonical_composition}</b></div>}<div><small>Master verification</small><b>{selected.canonical_verification_status||"—"}</b></div></div>
              {selected.scope==="product"&&selected.requested_parent_name&&selected.canonical_company_name&&normaliseDirectoryText(String(selected.requested_parent_name).split("·")[0].trim())!==normaliseDirectoryText(selected.canonical_company_name)&&normaliseDirectoryText(String(selected.requested_parent_name).split("·")[0].trim())!==normaliseDirectoryText(selected.canonical_subsidiary_company_name||"")&&<div className="match-empty-state"><Building2 size={20}/><div><b>Submitted company differs from the canonical master company</b><p>Keep the company and hierarchy from the selected master product. Preserve the submitted company text as claim evidence; do not overwrite the master company to match the distributor's entry.</p></div></div>}
              {selected.scope==="product"&&selected.canonical_verification_status&&selected.canonical_verification_status!=="verified"&&<p className="muted">This master product is published but currently unverified. Product verification and distributorship approval are separate decisions.</p>}
            </div>}
            {!selected[selected.scope+"_id"]&&<div className="detail-section"><h4>Link to a master directory record</h4><p className="muted">This claim is not linked to a published master record. Search across the directory and select the exact company, division, brand or product before approval.</p><div className="search-field"><Search size={16}/><input value={linkQuery} onChange={e=>setLinkQuery(e.target.value)} placeholder={"Search "+selected.scope+" name"}/><button type="button" className="outline-button" disabled={linkBusy} onClick={()=>void searchClaimMaster()}>{linkBusy?"Searching…":"Search"}</button></div>{linkError&&<p className="auth-error">{linkError}</p>}{linkResults.map((match:any)=><div className="review-link-result" key={match.id}><div><b>{match.name}</b><small>{[match.companies?.name||match.company_name,match.divisions?.name,match.brands?.name,match.strength_text,match.dosage_form,match.verification_status].filter(Boolean).join(" · ")}</small></div><button type="button" className="primary-button small" disabled={linkBusy} onClick={()=>void linkClaimMaster(match)}>Link record</button></div>)}</div>}
          </>}
          <div className="detail-section"><h4>Administrator decision</h4><label className="review-note-label">{isApps&&missingVerificationDocuments.length>0?"Review note / message to distributor":"Review note"} <span>{isApps&&missingVerificationDocuments.length>0?"(required for conditional approval; also sent by email)":"(required for correction or rejection)"}</span><textarea value={note} onChange={e=>setNote(e.target.value)} placeholder="Record what you checked. For conditional approval, explain the independent verification and the 2-working-day document deadline…"/>{isApps&&missingVerificationDocuments.length>0&&<small>This message is saved in the audit log and included in the distributor's approval email. You can edit the suggested wording before approving.</small>}</label>{isApps&&missingVerificationDocuments.length>0&&!detailsLoading&&<p className="decision-footnote">You can approve now on a conditional basis after independently checking the submitted GST and drug-licence details. The distributor will receive portal access, but both documents remain pending and must be uploaded within 2 working days. A clear message is required and will be sent to the distributor.</p>}<div className="decision-actions"><button type="button" className="outline-button" disabled={busy} onClick={()=>decide("rejected")}>Reject</button><button type="button" className="outline-button" disabled={busy} onClick={()=>decide("correction_requested")}>Request correction</button><button type="button" className="primary-button small" disabled={busy||(isApps&&detailsLoading)} onClick={()=>decide("approved")}>{busy?"Saving…":isApps?"Approve account":"Approve this claim"}</button></div><p className="decision-footnote">This decision is saved in the database and recorded in the audit log.</p></div>
        </>}
      </div>
    </div>
  </>;
}
function rowName(row:any){return row.requested_name||"Distributorship claim";}


function ProductMatchingPage({session,onNotice}:{session:AuthSession;onNotice:(s:string)=>void}) {
  const [data,setData]=useState<any>({claims:[],companies:[],products:[],aliases:[],reviews:[],candidates:[]});
  const [selectedId,setSelectedId]=useState("");
  const [query,setQuery]=useState("");
  const [note,setNote]=useState("");
  const [addAlias,setAddAlias]=useState(false);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const load=async()=>{
    setLoading(true);setError("");
    try {
      const raw=await fetchProductMatchingData(session);
      const candidates=(raw.products||[]).map((p:any)=>({
        id:p.id,name:p.name,companyId:p.company_id,subsidiaryCompanyId:p.subsidiary_company_id,
        companyName:p.company_name||"",subsidiaryCompanyName:p.subsidiary_company_name||"",
        divisionId:p.division_id,brandId:p.brand_id,verificationStatus:p.verification_status,
        attributes:{
          strengths:p.strength_text?[p.strength_text]:(p.strength_value!==null&&p.strength_value!==undefined?[String(p.strength_value)+" "+(p.strength_unit||"")]:[]),
          dosageForm:p.dosage_form||undefined,releaseType:p.release_type||undefined,
          composition:p.composition||undefined,productVariant:p.product_variant||undefined,
          packSizes:Array.isArray(p.pack_variants)?p.pack_variants:[]
        }
      }));
      const aliases=(raw.aliases||[]).map((a:any)=>({productId:a.product_id,name:a.alias_name,companyId:a.company_id}));
      const companyFor=(claim:any)=>(raw.companies||[]).find((c:any)=>normaliseDirectoryText(c.name)===normaliseDirectoryText(String(claim.requested_parent_name||"").split("·")[0].trim()));
      const candidateMap=new Map(candidates.map((p:any)=>[p.id,p]));
      const generated:any[]=[];
      for(const claim of raw.claims||[]){
        if(claim.product_id)continue;
        const company=companyFor(claim);
        const candidateIds=(raw.candidateIdsByClaim||{})[claim.id]||[];
        const claimCandidates=candidateIds.map((id:string)=>candidateMap.get(id)).filter(Boolean);
        const matches=findProductMatches({name:claim.requested_name,companyId:company?.id||null},claimCandidates,aliases,5,{allowCompanyMismatch:true});
        for(const match of matches){
          generated.push({
            claim_id:claim.id,candidate_product_id:match.candidate.id,submitted_product_name:claim.requested_name,
            match_level:match.result.level,confidence:match.result.confidence,match_reason:match.result.reason,status:"pending_review"
          });
        }
      }
      const unique=new Map<string,any>();
      for(const item of generated)unique.set([item.claim_id,item.candidate_product_id,item.match_level].join(":"),item);
      const inserted=unique.size?await saveProductMatchReviews(session,[...unique.values()]):[];
      const reviews=[...(raw.reviews||[]),...(Array.isArray(inserted)?inserted:[])];
      setData({...raw,candidates,reviews});
      setSelectedId(current=>(raw.claims||[]).some((c:any)=>c.id===current)?current:((raw.claims||[])[0]?.id||""));
    } catch(e){setError(e instanceof Error?e.message:"Could not load the product matching queue.");}
    finally{setLoading(false);}
  };
  useEffect(()=>{load();},[session]);
  const filtered=(data.claims||[]).filter((claim:any)=>{
    const text=[claim.requested_name,claim.requested_parent_name,claim.distributor_accounts?.legal_business_name].filter(Boolean).join(" ").toLowerCase();
    return text.includes(query.toLowerCase());
  });
  const selected=(data.claims||[]).find((c:any)=>c.id===selectedId)||filtered[0];
  const companyName=selected?String(selected.requested_parent_name||"").split("·")[0].trim():"";
  const company=selected?(data.companies||[]).find((c:any)=>normaliseDirectoryText(c.name)===normaliseDirectoryText(companyName)):null;
  const productMap=new Map((data.candidates||[]).map((p:any)=>[p.id,p]));
  const selectedReviews=(data.reviews||[]).filter((r:any)=>selected&&r.claim_id===selected.id);
  const pendingReviews=(data.reviews||[]).filter((r:any)=>r.status==="pending_review").length;
  const linkedClaims=(data.claims||[]).filter((c:any)=>!!c.product_id).length;
  const decide=async(review:any,decision:"approved_match"|"marked_separate"|"correction_requested")=>{
    if(decision==="correction_requested"&&!note.trim()){onNotice("Add a note before requesting a correction.");return;}
    setBusy(review.id);setError("");
    try {
      await reviewProductMatch(session,review.id,decision,note.trim(),decision==="approved_match"&&addAlias);
      onNotice(decision==="approved_match"?"Product link saved. The distributorship claim remains pending its separate approval.":decision==="marked_separate"?"Candidate marked as a separate product.":"Correction requested for this product match.");
      setNote("");setAddAlias(false);await load();
    } catch(e){setError(e instanceof Error?e.message:"The product match decision could not be saved.");}
    finally{setBusy("");}
  };
  const claimStatus=(claim:any)=>{
    if(claim.product_id)return "Matched · claim pending";
    const open=(data.reviews||[]).some((r:any)=>r.claim_id===claim.id&&r.status==="pending_review");
    if(open)return "Candidates found";
    const c=companyForName(claim,data.companies||[]);
    return c?"New / no safe match":"Company not in directory · cross-company search";
  };
  return <>
    <div className="page-intro"><p className="eyebrow">PRODUCT IDENTITY CONTROL</p><h2>Product matching & duplicate prevention</h2><p className="muted">Search pending product claims across distributor accounts, including accounts awaiting approval. Match product identity across all manufacturers before checking the submitted company. A company mismatch is a review warning, not a search blocker. Linking preserves the canonical company and hierarchy from the master product; it does not approve the distributor account or the distributorship claim.</p></div>
    <div className="metric-grid match-metric-grid">
      <Metric title="Pending product claims" value={String((data.claims||[]).length)} note="Individual product claims" icon={<ClipboardList/>}/>
      <Metric title="Published candidates" value={String((data.candidates||[]).length)} note="Unverified records remain visibly labelled" icon={<PackageSearch/>}/>
      <Metric title="Candidate reviews pending" value={String(pendingReviews)} note="Administrator confirmation required" icon={<Search/>}/>
      <Metric title="Already linked" value={String(linkedClaims)} note="Claim approval remains separate" icon={<CheckCircle2/>}/>
    </div>
    <div className="how-card"><b>Product-first matching safety rules</b><p>Search all manufacturers first. Company mismatch is a warning, not a blocker; any linked record keeps its master company, division and brand. Strength, dosage form, release type, composition and product variant conflicts prevent linking. Pack-size differences remain separate configurations. Published unverified products are shown with their status; no records are automatically merged.</p></div>
    {error&&<div className="auth-error">{error}</div>}
    <div className="review-toolbar"><div className="search-field"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search product, company or distributor"/></div><span className="result-count">{loading?"Loading…":filtered.length+" claims"}</span><button className="outline-button" disabled={loading||!!busy} onClick={load}>Refresh matching</button></div>
    <div className="review-workspace product-match-workspace">
      <div className="review-list-panel"><div className="list-panel-heading"><b>Pending product claims</b><span>{filtered.length}</span></div>
        {filtered.map((claim:any)=><button className={"review-select-card "+(selected?.id===claim.id?"chosen":"")} key={claim.id} onClick={()=>{setSelectedId(claim.id);setNote("");setAddAlias(false);}}>
          <span className="review-avatar">{(claim.requested_name||"?").slice(0,1)}</span><span className="review-select-main"><b>{claim.requested_name}</b><small>{String(claim.requested_parent_name||"Company not supplied").replace(" · "," / ")}</small><small>{claim.distributor_accounts?.legal_business_name||"Distributor"}</small></span><span className="status-tag">{claimStatus(claim)}</span>
        </button>)}
        {!loading&&filtered.length===0&&<div className="empty-list">No pending product claims found.</div>}
      </div>
      <div className="review-detail-panel">
        {!selected?<div className="empty-list">Select a product claim to inspect matching candidates.</div>:<>
          <div className="detail-header"><div><p className="eyebrow">PRODUCT SUBMISSION</p><h3>{selected.requested_name}</h3><span className="detail-subtitle">{selected.requested_parent_name||"Company context not supplied"}</span></div><span className="status-tag">{claimStatus(selected)}</span></div>
          <div className="detail-section"><h4>Submitted claim context</h4><div className="detail-grid">
            <div><small>Manufacturer / company supplied</small><b>{companyName||"—"}</b></div>
            <div><small>Company directory status</small><b>{company?"Found":"Not found — cross-company search still active"}</b></div>
            <div><small>Division context</small><b>{String(selected.requested_parent_name||"").split("·")[1]?.trim()||"Not supplied"}</b></div>
            <div><small>Distributor</small><b>{selected.distributor_accounts?.legal_business_name||"—"}</b></div>
            <div><small>Submitted</small><b>{selected.submitted_at?new Date(selected.submitted_at).toLocaleDateString("en-IN"):"—"}</b></div>
          </div></div>
          {selected.product_id&&<div className="match-empty-state match-linked-state"><CheckCircle2 size={18}/><div><b>Product record already linked</b><p>This product claim is still pending its separate distributorship approval.</p></div></div>}
          {!selected.product_id&&!company&&<div className="match-empty-state"><Building2 size={20}/><div><b>Submitted company not found in the master directory</b><p>Product matching still searches across all manufacturers. If you link a candidate, its canonical company remains the one stored in the master product. Verify the submitted company separately.</p></div></div>}
          {!selected.product_id&&selectedReviews.length===0&&<div className="match-empty-state"><Search size={20}/><div><b>No safe candidate found across published master products</b><p>Do not create a duplicate automatically. Confirm the product name, strength, dosage form, release, composition and pack details, or request correction from the distributor.</p></div></div>}
          {selectedReviews.map((review:any)=>{
            const candidate:any=productMap.get(review.candidate_product_id);
            if(!candidate)return null;
            const identity=parseProductIdentity(candidate.name,candidate.attributes);
            const detail=[identity.strengths.join(" + "),identity.dosageForm,identity.releaseType,identity.composition,...(candidate.attributes.packSizes||[])].filter(Boolean).join(" · ");
            const isDistinct=review.match_level==="distinct_product";
            const isInsufficient=review.match_level==="insufficient_data";
            const isNotLinkable=isDistinct||isInsufficient;
            const candidateCompanyMatches=!!company&&[candidate.companyId,candidate.subsidiaryCompanyId].filter(Boolean).includes(company.id);
            const masterStatus=candidate.verificationStatus==="verified"?"Verified master product":"Published · "+(candidate.verificationStatus||"unverified")+" master product";
            return <article className="match-result-card" key={review.id}>
              <div className="match-result-top"><div><span className={"match-level "+review.match_level}>{review.match_level.replace(/_/g," ")}</span>{company&&!candidateCompanyMatches&&<span className="match-level possible_match">Company differs</span>}{!company&&<span className="match-level possible_match">Company context not resolved</span>}<h4>{candidate.name}</h4><small>{[candidate.companyName,candidate.subsidiaryCompanyName?"Subsidiary: "+candidate.subsidiaryCompanyName:"",masterStatus].filter(Boolean).join(" · ")}</small></div><strong>{review.confidence}%</strong></div>
              {detail&&<p className="match-identity-detail">{detail}</p>}
              <p className="match-reason">{review.match_reason}</p>
              {review.status!=="pending_review"?<div className="match-reviewed-status">Review saved: {review.status.replace(/_/g," ")}{review.admin_note?" · "+review.admin_note:""}</div>:<div className="match-result-actions">
                {!isNotLinkable&&<button className="primary-button small" disabled={!!busy} onClick={()=>decide(review,"approved_match")}>{busy===review.id?"Saving…":"Confirm & link product"}</button>}
                {isDistinct&&<button className="outline-button" disabled={!!busy} onClick={()=>decide(review,"marked_separate")}>Keep separate</button>}
                {isInsufficient&&<span className="muted">Linking disabled until missing identity details are supplied.</span>}
                <button className="outline-button" disabled={!!busy} onClick={()=>decide(review,"correction_requested")}>Request correction</button>
              </div>}
            </article>;
          })}
          {selectedReviews.some((r:any)=>{const c:any=productMap.get(r.candidate_product_id);return r.status==="pending_review"&&!["distinct_product","insufficient_data"].includes(r.match_level)&&c?.verificationStatus==="verified"&&company&&[c.companyId,c.subsidiaryCompanyId].filter(Boolean).includes(company.id);})&&<label className="match-alias-option"><input type="checkbox" checked={addAlias} onChange={e=>setAddAlias(e.target.checked)}/> Save the submitted name as a verified alias only when company context matches and the master product is verified</label>}
          <div className="detail-section"><label className="review-note-label">Administrator note <span>(required when requesting correction)</span><textarea value={note} onChange={e=>setNote(e.target.value)} placeholder="Add evidence or explain what needs correction…"/></label></div>
        </>}
      </div>
    </div>
  </>;
}
function companyForName(claim:any,companies:any[]){
  const name=String(claim.requested_parent_name||"").split("·")[0].trim();
  return companies.find((c:any)=>normaliseDirectoryText(c.name)===normaliseDirectoryText(name));
}

function DirectoryEntityPage({session,kind,onNotice,onBack,onOpenSubsidiaries}:{session:AuthSession;kind:"companies"|"subsidiary_companies"|"divisions"|"brands";onNotice:(s:string)=>void;onBack:()=>void;onOpenSubsidiaries?:()=>void}) {
  type Row={id:string;name:string;normalized_name:string;company_id?:string|null;parent_company_id?:string|null;subsidiary_company_id?:string|null;division_id?:string|null;verification_status:string;is_published:boolean};
  const [rows,setRows]=useState<Row[]>([]);
  const [companies,setCompanies]=useState<Row[]>([]);
  const [divisions,setDivisions]=useState<Row[]>([]);
  const [subsidiaries,setSubsidiaries]=useState<Row[]>([]);
  const [query,setQuery]=useState("");
  const [selected,setSelected]=useState<Row|null>(null);
  const [name,setName]=useState("");
  const [parentId,setParentId]=useState("");
  const [companyId,setCompanyId]=useState("");
  const [status,setStatus]=useState("unverified");
  const [published,setPublished]=useState(false);
  const [officialWebsite,setOfficialWebsite]=useState("");
  const [headquartersCity,setHeadquartersCity]=useState("");
  const [headquartersState,setHeadquartersState]=useState("");
  const [headquartersCountry,setHeadquartersCountry]=useState("");
  const [officialEmail,setOfficialEmail]=useState("");
  const [officialPhone,setOfficialPhone]=useState("");
  const [companyDescription,setCompanyDescription]=useState("");
  const [entityDescription,setEntityDescription]=useState("");
  const [officialSourceUrl,setOfficialSourceUrl]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const title=kind==="companies"?"Companies":kind==="subsidiary_companies"?"Subsidiary companies":kind==="divisions"?"Divisions":"Brands";
  const load=async()=>{
    setBusy(true);setError("");
    try{
      const [items,companyRows,divisionRows,subsidiaryRows]=await Promise.all([
        fetchAdminDirectoryEntities(session,kind,query),
        kind==="companies"?Promise.resolve([]):fetchAdminDirectoryEntities(session,"companies"),
        kind==="brands"?fetchAdminDirectoryEntities(session,"divisions"):Promise.resolve([]),
        kind==="divisions"?fetchAdminDirectoryEntities(session,"subsidiary_companies"):Promise.resolve([])
      ]);
      setRows(items||[]);setCompanies(companyRows||[]);setDivisions(divisionRows||[]);setSubsidiaries(subsidiaryRows||[]);
    }catch(e){setError(e instanceof Error?e.message:"Could not load directory records.");}
    finally{setBusy(false);}
  };
  useEffect(()=>{void load();},[session,kind]);
  const edit=(row:Row|null)=>{
    setSelected(row);setName(row?.name||"");setStatus(row?.verification_status||"unverified");setPublished(Boolean(row?.is_published));
    setParentId(kind==="subsidiary_companies"?(row?.parent_company_id||""):kind==="divisions"?(row?.subsidiary_company_id||""):(row?.division_id||""));
    setCompanyId(row?.company_id||"");
    setOfficialWebsite((row as any)?.official_website_url||"");
    setHeadquartersCity((row as any)?.headquarters_city||"");
    setHeadquartersState((row as any)?.headquarters_state||"");
    setHeadquartersCountry((row as any)?.headquarters_country||"");
    setOfficialEmail((row as any)?.official_contact_email||"");
    setOfficialPhone((row as any)?.official_contact_phone||"");
    setCompanyDescription((row as any)?.company_description||"");
    setEntityDescription(kind==="divisions"?(row as any)?.division_description||"":kind==="brands"?(row as any)?.brand_description||"":"");
    setOfficialSourceUrl((row as any)?.official_source_url||"");
    setError("");
  };
  const save=async()=>{
    if(!name.trim()){setError("Enter a name.");return;}
    if(kind==="subsidiary_companies"&&!parentId){setError("Select the parent company.");return;}
    if(kind==="divisions"&&!companyId&&!parentId){setError("Select a parent company or subsidiary.");return;}
    if(kind==="brands"&&!companyId){setError("Select the linked company.");return;}
    setBusy(true);setError("");
    const normalized=name.toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");
    const payload:any={name:name.trim(),normalized_name:normalized,verification_status:status,is_published:published};
    if(kind==="companies"){
      payload.official_website_url=officialWebsite.trim()||null;
      payload.headquarters_city=headquartersCity.trim()||null;
      payload.headquarters_state=headquartersState.trim()||null;
      payload.headquarters_country=headquartersCountry.trim()||null;
      payload.official_contact_email=officialEmail.trim()||null;
      payload.official_contact_phone=officialPhone.trim()||null;
      payload.company_description=companyDescription.trim()||null;
      payload.official_source_url=officialSourceUrl.trim()||null;
    }
    if(kind==="subsidiary_companies")payload.parent_company_id=parentId;
    if(kind==="divisions")payload.division_description=entityDescription.trim()||null;
    if(kind==="brands")payload.brand_description=entityDescription.trim()||null;
    if(kind==="divisions"){payload.company_id=companyId||null;payload.subsidiary_company_id=parentId||null;}
    if(kind==="brands"){payload.company_id=companyId;payload.division_id=parentId||null;}
    try{await saveAdminDirectoryEntity(session,kind,selected?.id||null,payload);edit(null);await load();onNotice(title+" record saved.");}
    catch(e){setError(e instanceof Error?e.message:"Could not save this record.");}
    finally{setBusy(false);}
  };
  const parentName=(row:Row)=>kind==="subsidiary_companies"?companies.find(x=>x.id===row.parent_company_id)?.name||"Parent not linked":kind==="divisions"?(companies.find(x=>x.id===row.company_id)?.name||subsidiaries.find(x=>x.id===row.subsidiary_company_id)?.name||"Company not linked"):kind==="brands"?divisions.find(x=>x.id===row.division_id)?.name||companies.find(x=>x.id===row.company_id)?.name||"Company not linked":"Parent company";
  return <>
    <div className="page-intro"><button className="text-button" onClick={onBack}>← Directory Data</button>{kind==="companies"&&onOpenSubsidiaries&&<button className="outline-button" onClick={onOpenSubsidiaries}>Manage subsidiaries</button>}<p className="eyebrow">DIRECTORY MANAGEMENT</p><h2>{title}</h2><p className="muted">Search and manage individual {title.toLowerCase()} records. Select one record to edit its details and verification status.</p></div>
    <div className="directory-entity-toolbar"><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={"Search "+title.toLowerCase()+"…"} onKeyDown={e=>{if(e.key==="Enter")void load();}}/><button className="outline-button" onClick={()=>void load()} disabled={busy}><Search size={15}/> Search</button><button className="primary-button" onClick={()=>edit(null)}><Plus size={15}/> Add {kind==="subsidiary_companies"?"subsidiary":kind.slice(0,-1)}</button></div>
    {error&&<div className="auth-error">{error}</div>}
    <div className="directory-entity-layout">
      <div className="directory-entity-list"><div className="directory-entity-count">{rows.length.toLocaleString("en-IN")} records shown · maximum 1,000 per search</div>
        {busy&&<p className="muted">Loading records…</p>}
        {rows.map(row=><button key={row.id} className={"directory-entity-row "+(selected?.id===row.id?"selected":"")} onClick={()=>edit(row)}><span><b>{row.name}</b><small>{parentName(row)}</small></span><span className={"status-pill "+row.verification_status}>{row.verification_status.replace(/_/g," ")}</span></button>)}
        {!busy&&!rows.length&&<p className="muted">No records found. Try another search or add a record.</p>}
      </div>
      <div className="directory-entity-editor"><h3>{selected?"Edit selected record":"Add new record"}</h3>
        <label>Official name<input value={name} onChange={e=>setName(e.target.value)} placeholder={"Enter "+title.toLowerCase()+" name"}/></label>
        {kind==="companies"&&<div className="directory-company-official-fields">
          <h4>Official company details</h4>
          <label>Official website<input type="url" value={officialWebsite} onChange={e=>setOfficialWebsite(e.target.value)} placeholder="https://www.company.com"/></label>
          <div className="directory-company-field-row"><label>Headquarters city<input value={headquartersCity} onChange={e=>setHeadquartersCity(e.target.value)} placeholder="City"/></label><label>Headquarters state<input value={headquartersState} onChange={e=>setHeadquartersState(e.target.value)} placeholder="State / region"/></label></div>
          <label>Headquarters country<input value={headquartersCountry} onChange={e=>setHeadquartersCountry(e.target.value)} placeholder="Country"/></label>
          <div className="directory-company-field-row"><label>Official contact email<input type="email" value={officialEmail} onChange={e=>setOfficialEmail(e.target.value)} placeholder="official@company.com"/></label><label>Official contact phone<input type="tel" value={officialPhone} onChange={e=>setOfficialPhone(e.target.value)} placeholder="Official phone number"/></label></div>
          <label>Company description<textarea value={companyDescription} onChange={e=>setCompanyDescription(e.target.value)} rows={3} placeholder="Brief company profile from an official source"/></label>
          <label>Official source URL<input type="url" value={officialSourceUrl} onChange={e=>setOfficialSourceUrl(e.target.value)} placeholder="Link used to verify these details"/></label>
          <p className="decision-footnote">Only enter details supported by an official company source. These fields do not automatically verify or publish the company.</p>
        </div>}
        {(kind==="divisions"||kind==="brands")&&<label>{kind==="divisions"?"Division description":"Brand description"}<textarea value={entityDescription} onChange={e=>setEntityDescription(e.target.value)} rows={4} placeholder={"Add a useful "+(kind==="divisions"?"division":"brand")+" overview, therapeutic focus or product range."}/></label>}
        {kind==="subsidiary_companies"&&<label>Parent company<select value={parentId} onChange={e=>setParentId(e.target.value)}><option value="">Select parent company</option>{companies.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
        {kind==="divisions"&&<><label>Parent company<select value={companyId} onChange={e=>setCompanyId(e.target.value)}><option value="">Select parent company (if applicable)</option>{companies.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label>Subsidiary company (optional)<select value={parentId} onChange={e=>setParentId(e.target.value)}><option value="">No subsidiary</option>{subsidiaries.filter(x=>!companyId||x.parent_company_id===companyId).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label></>}
        {kind==="brands"&&<><label>Linked company<select value={companyId} onChange={e=>setCompanyId(e.target.value)}><option value="">Select company</option>{companies.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label>Linked division (optional)<select value={parentId} onChange={e=>setParentId(e.target.value)}><option value="">Company-level brand</option>{divisions.filter(x=>!companyId||x.company_id===companyId).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label></>}
        <label>Verification status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="unverified">Unverified</option><option value="pending">Pending review</option><option value="verified">Verified</option><option value="rejected">Rejected</option></select></label>
        <label className="directory-publish-toggle"><input type="checkbox" checked={published} onChange={e=>setPublished(e.target.checked)}/> Published in public directory</label>
        <div className="directory-entity-actions"><button className="primary-button" onClick={()=>void save()} disabled={busy}>{busy?"Saving…":"Save record"}</button><button className="outline-button" onClick={()=>edit(null)}>Clear</button></div>
        <p className="decision-footnote">Saving changes only this selected directory record. It does not alter linked products or other records automatically.</p>
      </div>
    </div>
  </>;
}

function DirectoryPage({session,onNotice,onNavigate}:{session:AuthSession;onNotice:(s:string)=>void;onNavigate:(p:AdminPage)=>void}) {
  const [backupBusy,setBackupBusy]=useState(false);
  const [backupProgress,setBackupProgress]=useState("");
  const [backupError,setBackupError]=useState("");
  const [backupSummary,setBackupSummary]=useState("");
  const [format,setFormat]=useState<"excel"|"csv"|"json">("json");
  const sections=[
    {name:"Companies",desc:"Parent company names, official details and corporate hierarchy.",icon:Building2,action:()=>onNavigate("directory-companies"),label:"Open company records"},
    {name:"Divisions",desc:"Separate divisions mapped to their parent company or subsidiary.",icon:Building2,action:()=>onNavigate("directory-divisions"),label:"Open division records"},
    {name:"Brands",desc:"Brand names linked to the correct company and division.",icon:ShieldCheck,action:()=>onNavigate("directory-brands"),label:"Open brand records"},
    {name:"Products",desc:"Product identity, composition, strengths, dosage forms, aliases and packs.",icon:PackageSearch,action:()=>onNavigate("products"),label:"Manage products"},
    {name:"Distributors",desc:"Business profiles, approval status and public contact information.",icon:Users,action:()=>onNavigate("all-distributors"),label:"Manage distributors"},
    {name:"Distributor delivery areas",desc:"Manage district-wide delivery territories and exact-PIN exceptions for authorised products.",icon:MapPin,action:()=>onNavigate("territories"),label:"Manage coverage"}
  ];
  const download=(filename:string,content:string,mime:string)=>{
    const blob=new Blob([content],{type:mime+";charset=utf-8"});
    const url=URL.createObjectURL(blob);const anchor=document.createElement("a");anchor.href=url;anchor.download=filename;document.body.appendChild(anchor);anchor.click();anchor.remove();URL.revokeObjectURL(url);
  };
  const runBackup=async()=>{
    setBackupBusy(true);setBackupError("");setBackupProgress("Preparing full directory backup…");setBackupSummary("");
    try{
      const data=await fetchAdminDirectoryBackupData(session,(table,rows)=>setBackupProgress("Exporting "+table.replace(/_/g," ")+" · "+rows.toLocaleString("en-IN")+" rows"));
      const total=Object.values(data).reduce((sum,rows)=>sum+rows.length,0);
      const stamp=new Date().toISOString().slice(0,10);
      if(format==="excel")download("pharma-grid-full-directory-backup-"+stamp+".xls",buildDirectoryExcelXml(data),"application/vnd.ms-excel");
      else if(format==="json")download("pharma-grid-full-directory-backup-"+stamp+".json",buildDirectoryJsonBackup(data),"application/json");
      else download("pharma-grid-full-directory-backup-"+stamp+".csv",buildDirectoryCsvBackup(data),"text/csv");
      setBackupSummary("Backup prepared: "+total.toLocaleString("en-IN")+" records across "+Object.keys(data).length+" directory tables.");
      setBackupProgress("Export complete");
      onNotice("Full directory backup exported successfully.");
    }catch(e){setBackupError(e instanceof Error?e.message:"The full directory backup could not be completed.");setBackupProgress("");}
    finally{setBackupBusy(false);}
  };
  return <>
    <div className="page-intro"><p className="eyebrow">MASTER DIRECTORY</p><h2>Manage the Pharma Grid directory</h2><p className="muted">A central workspace for the complete company hierarchy, product catalogue and distributor network. Each data group has a dedicated management area.</p></div>
    <div className="directory-grid">
      {sections.map(({name,desc,icon:Icon,action,label})=><button type="button" className="directory-tile" key={name} onClick={action}><Icon/><span><b>{name}</b><small>{desc}</small><small className="directory-action-label">{label}</small></span><ChevronRight/></button>)}
    </div>
    <div className="how-card"><b>Directory structure</b><p>Parent company → Subsidiary company → Division → Brand → Product. Distributor coverage is maintained separately against the approved company, division, brand or product scope and the selected city.</p></div>
    <section className="directory-backup-card">
      <div className="directory-backup-heading"><div><p className="eyebrow">DATA SAFETY</p><h3>Full directory backup & export</h3><p className="muted">Export the complete directory dataset, not only the records visible on the current screen. JSON preserves table structure and data types; Excel and CSV are provided for review and spreadsheet work. Includes company hierarchy, products, compositions, packs, aliases, distributors, coverage claims, review history, import history and location masters.</p></div><Database size={28}/></div>
      <div className="directory-export-controls"><label>Export format<select value={format} onChange={e=>setFormat(e.target.value as "excel"|"csv"|"json")} disabled={backupBusy}><option value="json">JSON backup (.json) — recommended</option><option value="excel">Excel workbook (.xls)</option><option value="csv">Combined CSV (.csv)</option></select></label><button className="primary-button" onClick={runBackup} disabled={backupBusy}>{backupBusy?"Preparing backup…":"Export complete directory"}</button></div>
      {backupProgress&&<p className="backup-progress">{backupProgress}</p>}
      {backupSummary&&<p className="backup-success">{backupSummary}</p>}
      {backupError&&<div className="auth-error">{backupError}</div>}
      <p className="decision-footnote">JSON is the best format for a structured backup and future restore tooling. Excel and CSV are convenient for viewing and editing, but spreadsheet exports are not a complete database restore package. This export does not change or delete live database records. Large exports may take several minutes.</p>
    </section>
  </>;
}

function ProductManagementPage({session,onNotice}:{session:AuthSession;onNotice:(s:string)=>void}) {
  type ProductRow={id:string;name:string;company_id:string|null;subsidiary_company_id:string|null;division_id:string|null;brand_id:string|null;generic_name:string|null;strength_text:string|null;composition:string|null;strength_value:number|null;strength_unit:string|null;dosage_form:string|null;release_type:string|null;product_variant:string|null;is_published:boolean;verification_status:string};
  type Option={id:string;name:string;company_id?:string|null;subsidiary_company_id?:string|null;parent_company_id?:string|null;division_id?:string|null};
  type Pack={id?:string;pack_description:string;normalized_pack:string;pack_quantity:string;pack_unit:string;verification_status:string};
  const emptyForm=()=>({name:"",company_id:"",subsidiary_company_id:"",division_id:"",brand_id:"",generic_name:"",strength_text:"",composition:"",strength_value:"",strength_unit:"",dosage_form:"",release_type:"",product_variant:"",verification_status:"unverified",is_published:false,identity_notes:"",product_description:""});
  const [products,setProducts]=useState<ProductRow[]>([]);
  const [totalProducts,setTotalProducts]=useState(0);
  const [pageNumber,setPageNumber]=useState(0);
  const [statusFilter,setStatusFilter]=useState("");
  const [missingFilter,setMissingFilter]=useState("");
  const [companyFilter,setCompanyFilter]=useState("");
  const [selectedIds,setSelectedIds]=useState<string[]>([]);
  const [bulkField,setBulkField]=useState("dosage_form");
  const [bulkValue,setBulkValue]=useState("");
  const [bulkStatus,setBulkStatus]=useState("verified");
  const [companies,setCompanies]=useState<Option[]>([]);
  const [subsidiaries,setSubsidiaries]=useState<Option[]>([]);
  const [divisions,setDivisions]=useState<Option[]>([]);
  const [brands,setBrands]=useState<Option[]>([]);
  const [ingredientOptions,setIngredientOptions]=useState<any[]>([]);
  const [ingredientStrengthOptions,setIngredientStrengthOptions]=useState<any[]>([]);
  const [ingredientRows,setIngredientRows]=useState<any[]>([]);
  const [ingredientsLoaded,setIngredientsLoaded]=useState(true);
  const [selectedIngredientId,setSelectedIngredientId]=useState("");
  const [newIngredientName,setNewIngredientName]=useState("");
  const [newStrengthName,setNewStrengthName]=useState("");
  const [componentStrength,setComponentStrength]=useState("");
  const [newSubsidiaryName,setNewSubsidiaryName]=useState("");
  const [newDivisionName,setNewDivisionName]=useState("");
  const [newBrandName,setNewBrandName]=useState("");
  const [addingDirectory,setAddingDirectory]=useState<"subsidiary"|"division"|"brand"|null>(null);

  const [form,setForm]=useState(emptyForm);
  const [selectedId,setSelectedId]=useState("");
  const [search,setSearch]=useState("");
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [deleting,setDeleting]=useState(false);
  const [error,setError]=useState("");
  const [packs,setPacks]=useState<Pack[]>([]);
  const [aliases,setAliases]=useState<any[]>([]);
  const [substitutes,setSubstitutes]=useState<any[]>([]);
  const [newAlias,setNewAlias]=useState("");
  const [editorOpen,setEditorOpen]=useState(false);
  const [detailLoading,setDetailLoading]=useState(false);
  const setField=(key:keyof ReturnType<typeof emptyForm>,value:string|boolean)=>setForm(old=>({...old,[key]:value}));
  const loadOptions=async()=>{
    const [c,s,d,b]=await Promise.all([
      fetchProductEditorOptions(session,"companies"),fetchProductEditorOptions(session,"subsidiary_companies"),
      fetchProductEditorOptions(session,"divisions"),fetchProductEditorOptions(session,"brands")
    ]);
    setCompanies(c||[]);setSubsidiaries(s||[]);setDivisions(d||[]);setBrands(b||[]);const [ingredients,strengths]=await Promise.all([fetchIngredientMaster(session),fetchIngredientStrengths(session)]);setIngredientOptions(ingredients||[]);setIngredientStrengthOptions(strengths||[]);
  };
  const loadProducts=async(term=search,nextPage=pageNumber)=>{
    setLoading(true);setError("");setSelectedIds([]);
    try{const result=await fetchAdminProductPage(session,term,{status:statusFilter,missing:missingFilter,companyId:companyFilter},nextPage*50,50);setProducts(result.rows);setTotalProducts(result.total);setPageNumber(nextPage);}
    catch(e){setError(e instanceof Error?e.message:"Could not load product records.");}
    finally{setLoading(false);}
  };
  const toggleSelected=(id:string)=>setSelectedIds(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);
  const togglePageSelection=()=>setSelectedIds(old=>products.length>0&&products.every(p=>old.includes(p.id))?old.filter(id=>!products.some(p=>p.id===id)):[...new Set([...old,...products.map(p=>p.id)])]);
  const applyBulkStatus=async()=>{
    if(!selectedIds.length)return;
    setSaving(true);setError("");
    try{await bulkUpdateAdminProducts(session,selectedIds,{verification_status:bulkStatus});setSelectedIds([]);await loadProducts(search,pageNumber);onNotice("Updated "+selectedIds.length+" product records.");}
    catch(e){setError(e instanceof Error?e.message:"Bulk verification update failed.");}
    finally{setSaving(false);}
  };
  const applyBulkField=async()=>{
    if(!selectedIds.length||!bulkValue.trim())return;
    const allowed=["dosage_form","release_type","generic_name","composition","strength_text"];
    if(!allowed.includes(bulkField))return;
    setSaving(true);setError("");
    try{await bulkUpdateAdminProducts(session,selectedIds,{[bulkField]:bulkValue.trim()});setSelectedIds([]);setBulkValue("");await loadProducts(search,pageNumber);onNotice("Bulk field update saved for the selected products.");}
    catch(e){setError(e instanceof Error?e.message:"Bulk edit failed.");}
    finally{setSaving(false);}
  };
  useEffect(()=>{loadOptions().then(()=>loadProducts("")).catch(e=>{setError(e instanceof Error?e.message:"Could not load directory options.");setLoading(false);});},[session]);
  const openNew=()=>{setSelectedId("");setForm(emptyForm());setPacks([]);setAliases([]);setSubstitutes([]);setIngredientRows([]);setIngredientsLoaded(true);setSelectedIngredientId("");setNewIngredientName("");setNewAlias("");setError("");setEditorOpen(true);};
  const openProduct=async(product:ProductRow)=>{
    setSelectedId(product.id);setForm({...emptyForm(),name:product.name,company_id:product.company_id||"",subsidiary_company_id:product.subsidiary_company_id||"",division_id:product.division_id||"",brand_id:product.brand_id||"",generic_name:product.generic_name||"",strength_text:product.strength_text||"",composition:product.composition||"",strength_value:product.strength_value===null?"":String(product.strength_value),strength_unit:product.strength_unit||"",dosage_form:product.dosage_form||"",release_type:product.release_type||"",product_variant:product.product_variant||"",verification_status:product.verification_status||"unverified",is_published:!!product.is_published,product_description:(product as any).product_description||""});
    setEditorOpen(true);setDetailLoading(true);setIngredientsLoaded(false);setError("");
    try{
      const [detail,similar,components]=await Promise.all([fetchProductEditorDetails(session,product.id),fetchProductSubstitutes(session,product.id),fetchProductIngredients(session,product.id)]);
      setSubstitutes(Array.isArray(similar)?similar:[]);
      setIngredientRows((components||[]).map((r:any)=>({id:r.id,ingredient_id:r.ingredient_id,ingredient_name:r.active_ingredients?.name||"Unknown ingredient",ingredient_status:r.active_ingredients?.verification_status||"pending_review",strength_text:[r.strength_value===null?"":String(r.strength_value),r.strength_unit||""].filter(Boolean).join(" "),salt_form:r.salt_form||"",strength_basis:r.strength_basis||"per unit",sort_order:r.sort_order||0,verification_status:r.verification_status||"unverified",source_note:r.source_note||""})));
      setIngredientsLoaded(true);
      setPacks((detail.packs||[]).map((p:any)=>({id:p.id,pack_description:p.pack_description,normalized_pack:p.normalized_pack,pack_quantity:p.pack_quantity===null?"":String(p.pack_quantity),pack_unit:p.pack_unit||"",verification_status:p.verification_status})));
      setAliases(detail.aliases||[]);
      setField("identity_notes",detail.identity?.identity_notes||"");
    }catch(e){setError(e instanceof Error?e.message:"Could not load product details.");}
    finally{setDetailLoading(false);}
  };
  const addPack=()=>setPacks(old=>[...old,{pack_description:"",normalized_pack:"",pack_quantity:"",pack_unit:"",verification_status:"unverified"}]);
  const updatePack=(index:number,key:keyof Pack,value:string)=>setPacks(old=>old.map((p,i)=>i===index?{...p,[key]:value}:p));
  const removePack=(index:number)=>setPacks(old=>old.filter((_,i)=>i!==index));
  const save=async()=>{
    if(!form.name.trim()){setError("Enter the product name before saving.");return;}
    if(!ingredientsLoaded){setError("Structured ingredients have not finished loading. Close and reopen this product before saving.");return;}
    
    if(form.is_published&&!form.company_id){setError("Select the parent company before publishing a product.");return;}
    setSaving(true);setError("");
    try{
      const payload={
        name:form.name.trim(),normalized_name:form.name.toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," "),
        company_id:form.company_id||null,subsidiary_company_id:form.subsidiary_company_id||null,division_id:form.division_id||null,brand_id:form.brand_id||null,
        generic_name:form.generic_name.trim()||null,strength_text:form.strength_text.trim()||null,composition:form.composition.trim()||null,strength_value:form.strength_value.trim()?Number(form.strength_value):null,strength_unit:form.strength_unit.trim()||null,
        dosage_form:form.dosage_form.trim()||null,release_type:form.release_type.trim()||null,product_variant:form.product_variant.trim()||null,
        verification_status:form.verification_status,is_published:form.is_published,product_description:form.product_description.trim()||null
      };
      const saved=await saveAdminProduct(session,selectedId||null,payload);
      const productId=selectedId||saved.id;
      if(!productId)throw new Error("The product was saved but its record ID was not returned. Reload the product list before editing packs.");
      for(const item of ingredientRows){const master=ingredientOptions.find((x:any)=>x.id===item.ingredient_id);if(master&&master.verification_status!==item.ingredient_status){await updateAdminIngredient(session,item.ingredient_id,{verification_status:item.ingredient_status,updated_at:new Date().toISOString()});master.verification_status=item.ingredient_status;}}
      await saveAdminProductIngredients(session,productId,ingredientRows.map((item:any,index:number)=>({ingredient_id:item.ingredient_id,strength_value:String(item.strength_text||"").trim()?(Number(String(item.strength_text).match(/^\d+(?:\.\d+)?/)?.[0]||NaN)||null):null,strength_unit:String(item.strength_text||"").trim()?String(item.strength_text).replace(/^\d+(?:\.\d+)?\s*/,""):null,salt_form:item.salt_form,strength_basis:item.strength_basis,sort_order:index+1,verification_status:item.verification_status,source_note:item.source_note||""})));
      await saveProductIdentityNotes(session,productId,form.identity_notes,form.verification_status);
      for(const p of packs){
        if(!p.pack_description.trim())continue;
        const packPayload={product_id:productId,pack_description:p.pack_description.trim(),normalized_pack:p.pack_description.toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," "),pack_quantity:p.pack_quantity.trim()?Number(p.pack_quantity):null,pack_unit:p.pack_unit.trim()||null,verification_status:p.verification_status};
        await saveAdminPackVariant(session,p.id||null,packPayload);
      }
      if(newAlias.trim()){
        await addAdminProductAlias(session,productId,form.company_id||null,newAlias.trim());
      }
      setSelectedId(productId);setNewAlias("");await loadProducts(search);await onNotice(selectedId?"Product details updated.":"New product draft created.");
      const latest=(await fetchAdminProducts(session,search)).find((p:ProductRow)=>p.id===productId);
      if(latest)await openProduct(latest);
    }catch(e){setError(e instanceof Error?e.message:"Product could not be saved. Check the fields and try again.");}
    finally{setSaving(false);}
  };
  const deleteProduct=async()=>{
    if(!selectedId)return;
    const productName=form.name.trim()||"this product";
    if(!window.confirm("Permanently delete \""+productName+"\"? This cannot be undone. Its composition, aliases, identity details and pack records will also be deleted."))return;
    setDeleting(true);setError("");
    try{
      await deleteAdminProduct(session,selectedId);
      setEditorOpen(false);setSelectedId("");setForm(emptyForm());setPacks([]);setAliases([]);setSubstitutes([]);setIngredientRows([]);
      await loadProducts(search,pageNumber);
      onNotice("Product deleted successfully.");
    }catch(e){
      const message=e instanceof Error?e.message:"Product could not be deleted.";
      setError(/foreign key|constraint/i.test(message)?"This product is linked to an existing distributorship claim or catalogue import record. Remove or reassign that reference before deleting the product.":message);
    }finally{setDeleting(false);}
  };
  const addCustomIngredientAndStrength=async()=>{
    const name=newIngredientName.trim();
    const strength=newStrengthName.trim();
    if(!name){setError("Enter the active ingredient name.");return;}
    if(strength&&!/^\d+(?:\.\d+)?\s*[a-zA-Zµμ%][a-zA-Z0-9µμ%]*(?:\s+[a-zA-Zµμ%][a-zA-Z0-9µμ%]*)*(?:\s*\/\s*(?:\d+(?:\.\d+)?\s*)?[a-zA-Zµμ][a-zA-Z0-9µμ]*)?$/i.test(strength)){setError("Enter a numeric strength followed by its unit or description, e.g. 500 mg, 125 mg/5ml, 50 mg/ml or 60 million Spores.");return;}
    setAddingDirectory("brand");setError("");
    try{
      const normalized=name.toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");
      let ingredient=ingredientOptions.find((x:any)=>x.normalized_name===normalized);
      if(!ingredient){
        ingredient=await createAdminIngredient(session,name);
        if(!ingredient?.id)throw new Error("The ingredient could not be saved.");
        setIngredientOptions(old=>[...old,ingredient].sort((a:any,b:any)=>a.name.localeCompare(b.name)));
      }
      if(strength){const normalizedStrength=strength.toLowerCase().replace(/\s+/g," ").trim();await createAdminIngredientStrengths(session,[{ingredient_id:ingredient.id,strength_text:strength,normalized_strength:normalizedStrength}]);const refreshed=await fetchIngredientStrengths(session);setIngredientStrengthOptions(refreshed||[]);}
      setSelectedIngredientId(ingredient.id);
      setComponentStrength(strength);
      setNewIngredientName("");
      setNewStrengthName("");
      onNotice("Ingredient and strength saved to the master as pending review. They can be used after Admin verification.");
    }catch(e){setError(e instanceof Error?e.message:"Could not save the ingredient and strength.");}
    finally{setAddingDirectory(null);}
  };
  const applyIngredientMasterSelection=(id:string)=>{
    setSelectedIngredientId(id);
    const available=ingredientStrengthOptions.filter((s:any)=>s.ingredient_id===id);
    setComponentStrength(available.length?available[0].strength_text:"");
  };
  const addIngredientComponent=()=>{
    const selected=ingredientOptions.find((x:any)=>x.id===selectedIngredientId);if(!selected){setError("Select an ingredient from the master list.");return;}
    if(componentStrength.trim()&&!/^\d+(?:\.\d+)?\s*[a-zA-Zµμ%][a-zA-Z0-9µμ%]*(?:\s+[a-zA-Zµμ%][a-zA-Z0-9µμ%]*)*(?:\s*\/\s*(?:\d+(?:\.\d+)?\s*)?[a-zA-Zµμ][a-zA-Z0-9µμ]*)?$/i.test(componentStrength.trim())){setError("Enter a numeric strength followed by its unit or description, e.g. 500 mg, 125 mg/5ml, 50 mg/ml or 60 million Spores.");return;}
    if(ingredientRows.some((x:any)=>x.ingredient_id===selected.id)){setError("This ingredient is already listed for this product.");return;}
    setIngredientRows(old=>[...old,{ingredient_id:selected.id,ingredient_name:selected.name,ingredient_status:selected.verification_status,strength_text:componentStrength.trim(),salt_form:"",strength_basis:"per unit",verification_status:"pending_review",source_note:""}]);
    setComponentStrength("");setError("");
  };
  const updateIngredientRow=(index:number,key:string,value:string)=>setIngredientRows(old=>old.map((r:any,i:number)=>i===index?{...r,[key]:value}:r));
  const createLinkedEntry=async(kind:"subsidiary"|"division"|"brand")=>{
    const name=(kind==="subsidiary"?newSubsidiaryName:kind==="division"?newDivisionName:newBrandName).trim();
    if(!name){setError("Enter a name before adding this entry.");return;}
    if(!form.company_id){setError("Select the parent company first.");return;}
    if(kind==="subsidiary"&&subsidiaries.some(x=>x.parent_company_id===form.company_id&&x.name.trim().toLowerCase()===name.toLowerCase())){setError("This subsidiary already exists under the selected company.");return;}
    if(kind==="division"&&divisions.some(x=>x.company_id===form.company_id&&x.name.trim().toLowerCase()===name.toLowerCase())){setError("This division already exists under the selected company.");return;}
    if(kind==="brand"&&brands.some(x=>x.company_id===form.company_id&&x.name.trim().toLowerCase()===name.toLowerCase())){setError("This brand already exists under the selected company.");return;}
    setAddingDirectory(kind);setError("");
    try{
      const normalized=name.toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");
      const payload=kind==="subsidiary"?{name,normalized_name:normalized,parent_company_id:form.company_id,is_published:false,verification_status:"pending"}:kind==="division"?{name,normalized_name:normalized,company_id:form.company_id,subsidiary_company_id:form.subsidiary_company_id||null,is_published:false,verification_status:"pending"}:{name,normalized_name:normalized,company_id:form.company_id,division_id:form.division_id||null,is_published:false,verification_status:"pending"};
      const result=await createAdminDirectoryOption(session,kind==="subsidiary"?"subsidiary_companies":kind==="division"?"divisions":"brands",payload);
      const created=Array.isArray(result)?result[0]:result;
      if(!created?.id)throw new Error("Entry may have been saved, but its ID was not returned. Refresh the editor before trying again.");
      const option={...created,name:created.name||name};
      if(kind==="subsidiary"){setSubsidiaries(old=>[...old,option]);setField("subsidiary_company_id",created.id);setNewSubsidiaryName("");}
      if(kind==="division"){setDivisions(old=>[...old,option]);setField("division_id",created.id);setNewDivisionName("");}
      if(kind==="brand"){setBrands(old=>[...old,option]);setField("brand_id",created.id);setNewBrandName("");}
      onNotice(kind[0].toUpperCase()+kind.slice(1)+" added as an unverified directory entry and selected for this product.");
    }catch(e){setError(e instanceof Error?e.message:"Could not add directory entry.");}
    finally{setAddingDirectory(null);}
  };
  const filteredSubsidiaries=subsidiaries.filter(x=>!form.company_id||x.parent_company_id===form.company_id);
  const filteredDivisions=divisions.filter(x=>(!form.company_id||x.company_id===form.company_id)&&(!form.subsidiary_company_id||x.subsidiary_company_id===form.subsidiary_company_id));
  const filteredBrands=brands.filter(x=>(!form.company_id||x.company_id===form.company_id)&&(!form.division_id||!x.division_id||x.division_id===form.division_id));
  return <div className="product-admin-page">
    <div className="page-intro"><p className="eyebrow">PRODUCT MASTER CONTROL</p><h2>Product management</h2><p className="muted">Correct product name, company, subsidiary, division, brand, generic name, composition, strength, dosage form, release type, variant, pack sizes and aliases. Keep incomplete records private until verified. Reassigning a product changes that product only; a company-wide merger or bulk reassignment needs a separate controlled action.</p></div>
    <div className="product-admin-toolbar"><div className="product-admin-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")loadProducts(search,0);}} placeholder="Search name, composition, generic or strength…"/><button className="outline-button" onClick={()=>loadProducts(search,0)}><RefreshCw size={14}/> Search</button></div><button className="primary-button" onClick={openNew}><Plus size={16}/> Add product</button></div>
    <div className="product-admin-filters">
      <label>Verification<select value={statusFilter} onChange={e=>{setStatusFilter(e.target.value);setPageNumber(0);}}><option value="">All statuses</option><option value="unverified">Unverified</option><option value="pending">Pending</option><option value="pending_review">Pending review</option><option value="verified">Verified</option><option value="rejected">Rejected</option></select></label>
      <label>Missing information<select value={missingFilter} onChange={e=>setMissingFilter(e.target.value)}><option value="">All records</option><option value="composition">Missing composition</option><option value="strength">Missing strength</option><option value="dosage_form">Missing dosage form</option><option value="company">Missing company</option><option value="generic_name">Missing generic name</option></select></label>
      <label>Company<select value={companyFilter} onChange={e=>setCompanyFilter(e.target.value)}><option value="">All companies</option>{companies.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <button className="primary-button" onClick={()=>loadProducts(search,0)}>Apply filters</button><button className="outline-button" onClick={async()=>{setStatusFilter("");setMissingFilter("");setCompanyFilter("");setSearch("");setLoading(true);setError("");setSelectedIds([]);try{const result=await fetchAdminProductPage(session,"",{status:"",missing:"",companyId:""},0,50);setProducts(result.rows);setTotalProducts(result.total);setPageNumber(0);}catch(e){setError(e instanceof Error?e.message:"Could not clear catalogue filters.");}finally{setLoading(false);}}}>Clear filters</button>
    </div>
    {selectedIds.length>0&&<div className="product-bulk-bar"><b>{selectedIds.length} selected</b><label>Set verification<select value={bulkStatus} onChange={e=>setBulkStatus(e.target.value)}><option value="verified">Verified + publish</option><option value="unverified">Unverified + unpublish</option><option value="pending_review">Pending review + unpublish</option><option value="rejected">Rejected + unpublish</option></select></label><button className="primary-button" disabled={saving} onClick={applyBulkStatus}>{saving?"Updating…":"Apply status"}</button><label>Bulk field<select value={bulkField} onChange={e=>setBulkField(e.target.value)}><option value="dosage_form">Dosage form</option><option value="release_type">Release type</option><option value="generic_name">Generic name</option><option value="composition">Composition</option><option value="strength_text">Strength text</option></select></label><input value={bulkValue} onChange={e=>setBulkValue(e.target.value)} placeholder="Enter shared value"/><button className="outline-button" disabled={saving||!bulkValue.trim()} onClick={applyBulkField}>Apply field</button></div>}
    {error&&<div className="auth-error">{error}</div>}
    <div className="product-admin-layout">
      <section className="product-admin-list"><div className="product-admin-list-head"><b>Product records</b><span>{loading?"Loading…":totalProducts.toLocaleString()+" matching · "+products.length+" on this page"}</span></div>
        <div className="product-select-page"><label><input type="checkbox" checked={products.length>0&&products.every(p=>selectedIds.includes(p.id))} onChange={togglePageSelection}/> Select this page</label><span>Page {pageNumber+1} of {Math.max(1,Math.ceil(totalProducts/50))}</span></div>
        {loading?<div className="product-admin-empty">Loading product records…</div>:products.length===0?<div className="product-admin-empty"><PackageSearch size={24}/><b>No matching products</b><span>Change the search term or filters.</span></div>:products.map(p=><div key={p.id} className={"product-admin-row-wrap "+(selectedIds.includes(p.id)?"selected":"")}><input aria-label={"Select "+p.name} type="checkbox" checked={selectedIds.includes(p.id)} onChange={()=>toggleSelected(p.id)}/><button className={"product-admin-row "+(selectedId===p.id?"selected":"")} onClick={()=>openProduct(p)}><span className="product-admin-row-icon"><Package size={16}/></span><span className="product-admin-row-main"><b>{p.name}</b><small>{companies.find(c=>c.id===p.company_id)?.name||"Company not linked"} · {p.dosage_form||"Form not entered"} · {p.strength_text||"Strength not entered"} · {p.composition?"Composition entered":"Composition missing"}</small></span><span className={"product-status "+p.verification_status}>{p.verification_status}</span><ChevronRight size={15}/></button></div>)}
        <div className="product-pagination"><button className="outline-button" disabled={pageNumber===0||loading} onClick={()=>loadProducts(search,pageNumber-1)}>Previous</button><span>{totalProducts===0?"0":(pageNumber*50+1)+"–"+Math.min((pageNumber+1)*50,totalProducts)} of {totalProducts.toLocaleString()}</span><button className="outline-button" disabled={loading||(pageNumber+1)*50>=totalProducts} onClick={()=>loadProducts(search,pageNumber+1)}>Next</button></div>
      </section>
      <section className={"product-admin-editor "+(editorOpen?"open":"")}><div className="product-admin-editor-head"><div><p className="eyebrow">{selectedId?"EDIT MASTER RECORD":"NEW MASTER RECORD"}</p><h3>{selectedId?"Edit product details":"Add a product"}</h3></div><button className="outline-button" onClick={()=>setEditorOpen(false)}>Close</button></div>
        {!editorOpen?<div className="product-admin-empty"><Pencil size={23}/><b>Select a product to edit</b><span>Or use “Add product” to create a draft record.</span></div>:detailLoading?<div className="product-admin-empty">Loading product details…</div>:<>
          <div className="product-form-section"><h4>Company and brand identity</h4><div className="product-form-grid">
            <label>Product name *<input value={form.name} onChange={e=>setField("name",e.target.value)} placeholder="e.g. Atorva 20 Tablet"/></label>
            <label>Parent company<select value={form.company_id} onChange={e=>{setField("company_id",e.target.value);setField("subsidiary_company_id","");setField("division_id","");setField("brand_id","");}}><option value="">Not linked yet</option>{companies.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <label>Subsidiary company<select value={form.subsidiary_company_id} onChange={e=>setField("subsidiary_company_id",e.target.value)}><option value="">None / not known</option>{filteredSubsidiaries.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <div className="product-inline-create"><input value={newSubsidiaryName} onChange={e=>setNewSubsidiaryName(e.target.value)} placeholder="New subsidiary name"/><button type="button" className="outline-button" disabled={!form.company_id||addingDirectory!==null} onClick={()=>createLinkedEntry("subsidiary")}>{addingDirectory==="subsidiary"?"Adding…":"+ Add subsidiary"}</button></div>
            <label>Division<select value={form.division_id} onChange={e=>setField("division_id",e.target.value)}><option value="">None / not known</option>{filteredDivisions.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <div className="product-inline-create"><input value={newDivisionName} onChange={e=>setNewDivisionName(e.target.value)} placeholder="New division name"/><button type="button" className="outline-button" disabled={!form.company_id||addingDirectory!==null} onClick={()=>createLinkedEntry("division")}>{addingDirectory==="division"?"Adding…":"+ Add division"}</button></div>
            <label>Brand<select value={form.brand_id} onChange={e=>setField("brand_id",e.target.value)}><option value="">None / not known</option>{filteredBrands.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <div className="product-inline-create"><input value={newBrandName} onChange={e=>setNewBrandName(e.target.value)} placeholder="New brand name"/><button type="button" className="outline-button" disabled={!form.company_id||addingDirectory!==null} onClick={()=>createLinkedEntry("brand")}>{addingDirectory==="brand"?"Adding…":"+ Add brand"}</button></div>
          </div></div>
          <div className="product-form-section ingredient-editor-section"><div className="product-form-section-title"><h4>Structured active ingredients</h4><span className="product-form-help">Used for exact composition filters and substitute checks</span></div>
            <p className="product-form-help">Add every active ingredient separately. Select its Ingredient Master entry, then choose from the strengths registered specifically for that ingredient. The strength list updates automatically when you change the ingredient.</p>
            <div className="ingredient-add-grid">
              <label>Ingredient master<select value={selectedIngredientId} onChange={e=>applyIngredientMasterSelection(e.target.value)}><option value="">Select active ingredient</option>{ingredientOptions.map((x:any)=><option key={x.id} value={x.id}>{x.name} · {x.verification_status}</option>)}</select></label>
              <label>Strength<select value={componentStrength} onChange={e=>setComponentStrength(e.target.value)} disabled={!selectedIngredientId}><option value="">{selectedIngredientId?"Select available strength":"Select ingredient first"}</option>{ingredientStrengthOptions.filter((s:any)=>s.ingredient_id===selectedIngredientId).map((s:any)=><option key={s.id} value={s.strength_text}>{s.strength_text}</option>)}</select>{selectedIngredientId&&ingredientStrengthOptions.filter((s:any)=>s.ingredient_id===selectedIngredientId).length===0&&<small className="product-form-help">No strengths are registered for this ingredient yet. Add one in Ingredient & Strength Master.</small>}</label>
              <button type="button" className="outline-button" onClick={addIngredientComponent}>+ Add to composition</button>
            </div>
            <div className="ingredient-master-add"><input value={newIngredientName} onChange={e=>setNewIngredientName(e.target.value)} placeholder="New active ingredient name (e.g. Paracetamol)"/><input value={newStrengthName} onChange={e=>setNewStrengthName(e.target.value)} placeholder="Strength (e.g. 500 mg or 125 mg/5ml)"/><button type="button" className="outline-button" disabled={addingDirectory!==null} onClick={addCustomIngredientAndStrength}>{addingDirectory==="brand"?"Saving…":"+ Add new ingredient & strength"}</button><button type="button" className="outline-button" disabled={addingDirectory!==null} onClick={async()=>{const name=newIngredientName.trim();if(!name){setError("Enter the ingredient name first.");return;}setAddingDirectory("brand");setError("");try{const normalized=name.toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");let ingredient=ingredientOptions.find((x:any)=>x.normalized_name===normalized);if(!ingredient){ingredient=await createAdminIngredient(session,name);if(!ingredient?.id)throw new Error("The ingredient could not be saved.");setIngredientOptions(old=>[...old,ingredient].sort((a:any,b:any)=>a.name.localeCompare(b.name)));}if(ingredientRows.some((x:any)=>x.ingredient_id===ingredient.id))throw new Error("This ingredient is already listed for this product.");setIngredientRows(old=>[...old,{ingredient_id:ingredient.id,ingredient_name:ingredient.name,ingredient_status:ingredient.verification_status,strength_text:"",salt_form:"",strength_basis:"per unit",verification_status:"pending_review",source_note:""}]);setSelectedIngredientId(ingredient.id);setNewIngredientName("");setNewStrengthName("");onNotice("Ingredient added to this product without a strength. It remains pending review.");}catch(e){setError(e instanceof Error?e.message:"Could not add the ingredient.");}finally{setAddingDirectory(null);}}}>+ Add ingredient without strength</button></div><p className="product-form-help">If the ingredient already exists, Pharma Grid reuses it and adds only the new strength. New entries are saved as pending review until Admin verifies them.</p>
            {ingredientRows.length===0?<div className="product-form-help">No structured ingredients added yet. Add every known ingredient; strength can be left blank when it is not supplied. Products with incomplete composition details will not qualify for exact substitute matching.</div>:<div className="ingredient-component-list">{ingredientRows.map((r:any,i:number)=><div className="ingredient-component-row" key={r.id||r.ingredient_id}><div className="ingredient-component-name"><b>{r.ingredient_name}</b><small>Master: {r.ingredient_status}</small></div><label>Strength<input value={r.strength_text} onChange={e=>updateIngredientRow(i,"strength_text",e.target.value)} placeholder="Leave blank if not supplied"/></label><label>Master status<select value={r.ingredient_status} onChange={e=>updateIngredientRow(i,"ingredient_status",e.target.value)}><option value="pending_review">Pending review</option><option value="verified">Verified</option><option value="rejected">Rejected</option></select></label><label>Component status<select value={r.verification_status} onChange={e=>updateIngredientRow(i,"verification_status",e.target.value)}><option value="unverified">Unverified</option><option value="pending_review">Pending review</option><option value="verified">Verified</option><option value="rejected">Rejected</option></select></label><button type="button" className="remove-pack-button" onClick={()=>setIngredientRows(old=>old.filter((_:any,j:number)=>j!==i))} aria-label="Remove ingredient"><Trash2 size={14}/></button></div>)}</div>}
            <p className="product-form-help">A component can participate in exact substitute matching only when its ingredient master record and product component are verified and its strength is known. A blank strength is saved as unknown, not zero, and is never treated as a wildcard. The product must also be verified and published.</p>
          </div>
            <details className="product-advanced-details"><summary>Additional medicine details (optional)</summary><div className="product-form-grid">
              <label>Dosage form<input value={form.dosage_form} onChange={e=>setField("dosage_form",e.target.value)} placeholder="Tablet, capsule, syrup, injection…"/></label>
              <label>Release type<input value={form.release_type} onChange={e=>setField("release_type",e.target.value)} placeholder="IR, SR, CR, ER, DR…"/></label>
              <label>Product variant<input value={form.product_variant} onChange={e=>setField("product_variant",e.target.value)} placeholder="Flavour, sugar-free, paediatric…"/></label>
              <label className="wide-field">Public product description<textarea value={form.product_description} onChange={e=>setField("product_description",e.target.value)} rows={4} placeholder="Describe the product identity and catalogue information. Do not add treatment claims or patient-specific advice."/></label><label className="wide-field">Identity notes<textarea value={form.identity_notes} onChange={e=>setField("identity_notes",e.target.value)} placeholder="Evidence, source or clarification notes"/></label>
            </div></details>
          <div className="product-form-section"><h4>Same-composition substitutes</h4>
            <p className="product-form-help">Only published, verified products with the same complete active-ingredient composition, dosage form and release type are shown. Ingredient order is ignored, but strengths must match. These are catalogue matches, not a recommendation to switch treatment.</p>
            {substitutes.length===0?<div className="product-form-help">No verified public substitute found for this exact composition yet.</div>:substitutes.map((item:any)=><div className="alias-existing" key={item.product_id}><span><b>{item.product_name}</b><small>{item.company_name} · {item.dosage_form||"Form not specified"} · {item.release_type||"Release not specified"}</small></span><span>Verified</span></div>)}
          </div>
          <div className="product-form-section"><div className="product-form-section-title"><h4>Pack sizes and configurations</h4><button className="outline-button" onClick={addPack}><Plus size={14}/> Add pack</button></div><p className="product-form-help">Pack size is kept separate from product identity. A 10-tablet strip and a 15-tablet strip can belong to the same product.</p>
            {packs.length===0?<div className="product-form-help">No pack configuration entered yet.</div>:packs.map((p,i)=><div className="pack-edit-row" key={p.id||"new-"+i}><label>Pack description<input value={p.pack_description} onChange={e=>updatePack(i,"pack_description",e.target.value)} placeholder="e.g. 10 tablets / 1 x 10 strip"/></label><label>Quantity<input value={p.pack_quantity} onChange={e=>updatePack(i,"pack_quantity",e.target.value)} inputMode="decimal" placeholder="10"/></label><label>Unit<input value={p.pack_unit} onChange={e=>updatePack(i,"pack_unit",e.target.value)} placeholder="tablets, ml, g, vials"/></label><label>Verification<select value={p.verification_status} onChange={e=>updatePack(i,"verification_status",e.target.value)}><option value="unverified">Unverified</option><option value="pending_review">Pending review</option><option value="verified">Verified</option><option value="rejected">Rejected</option></select></label>{!p.id&&<button className="remove-pack-button" onClick={()=>removePack(i)} aria-label="Remove unsaved pack"><Trash2 size={14}/></button>}</div>)}
          </div>
          <div className="product-form-section"><h4>Alternative names and aliases</h4><p className="product-form-help">Use aliases for spelling or naming variations of the same product only. Do not use aliases for different strengths, forms or compositions.</p>{aliases.map(a=><div className="alias-existing" key={a.id}>{a.alias_name}<span>{a.verification_status}</span></div>)}<div className="alias-add-row"><input value={newAlias} onChange={e=>setNewAlias(e.target.value)} placeholder="Add an alternative product name"/><span>New aliases are saved as pending review.</span></div></div>
          <div className="product-form-section product-publish-section"><h4>Verification and publication</h4><div className="product-form-grid"><label>Verification status<select value={form.verification_status} onChange={e=>setField("verification_status",e.target.value)}><option value="unverified">Unverified draft</option><option value="pending">Pending review</option><option value="verified">Verified</option><option value="rejected">Rejected</option></select></label><label className="publish-check"><input type="checkbox" checked={form.is_published} onChange={e=>setField("is_published",e.target.checked)}/> Publish in public directory</label></div><p className="product-form-help">Publishing requires a verified product and a linked parent company. Saving an unverified draft does not make it visible to retailers.</p></div>
          <div className="product-form-actions">{selectedId&&<button className="remove-pack-button" onClick={deleteProduct} disabled={saving||deleting}><Trash2 size={15}/>{deleting?"Deleting…":"Delete product"}</button>}<button className="primary-button" onClick={save} disabled={saving||deleting}><Save size={15}/>{saving?"Saving…":"Save product details"}</button><button className="outline-button" onClick={()=>{setForm(emptyForm());setPacks([]);setAliases([]);setSelectedId("");setEditorOpen(false);}}>Cancel</button></div>
        </>}
      </section>
    </div>
  </div>;
}

async function parseCatalogueCsvInWorker(file:File):Promise<CatalogueCsvRecord[]> {
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL("./catalogueCsv.worker.ts",import.meta.url),{type:"module"});
    worker.onmessage=(event:MessageEvent<{ok:boolean;rows?:CatalogueCsvRecord[];error?:string}>)=>{
      worker.terminate();
      if(event.data?.ok&&event.data.rows)resolve(event.data.rows);
      else reject(new Error(event.data?.error||"Could not read this CSV file."));
    };
    worker.onerror=()=>{worker.terminate();reject(new Error("The CSV parser stopped unexpectedly. Please try the file again."));};
    worker.postMessage(file);
  });
}
const catalogueKey=(value:string)=>value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").trim().replace(/\s+/g," ");
const catalogueIdentityDetails=(identity:ReturnType<typeof parseProductIdentity>)=>{
  const strengths=identity.strengths.map(value=>value.replace("[unit-unspecified]"," (unit not supplied)"));
  return [strengths.length?"Strength: "+strengths.join(" + "):"Strength not supplied in CSV or product name",identity.dosageForm?"Form: "+identity.dosageForm:"Form not supplied",identity.releaseType?"Release: "+identity.releaseType.replace(/_/g," "):""].filter(Boolean).join(" · ");
};
const catalogueCompanyKey=(value:string)=>value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/g,"");
async function sha256File(file:File){
  const digest=await crypto.subtle.digest("SHA-256",await file.arrayBuffer());
  return Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("");
}

function CompositionImportPage({session,onNotice}:{session:AuthSession;onNotice:(s:string)=>void}) {
  type IngredientGroup={name:string;normalized_name:string;strengths:string[];rows:number[]};
  const [fileName,setFileName]=useState("");
  const [rows,setRows]=useState<CompositionMasterCsvRow[]>([]);
  const [preview,setPreview]=useState<{newIngredients:IngredientGroup[];existingIngredients:IngredientGroup[];newStrengths:Array<{ingredient_id:string;ingredient_name:string;strength_text:string;normalized_strength:string}>;existingStrengths:number;blankStrengths:number;repeatedPairs:number}|null>(null);
  const [loading,setLoading]=useState(false);const [importing,setImporting]=useState(false);const [error,setError]=useState("");const [message,setMessage]=useState("");
  const normalizeName=(v:string)=>v.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");
  const normalizeStrength=(v:string)=>v.toLowerCase().replace(/[µμ]/g,"u").replace(/\s+/g," ").trim();
  const downloadTemplate=()=>{const csv=["ingredient_master_entry,strength","Aqua,","Paracetamol,500 mg","Paracetamol,650 mg","Amoxicillin,250 mg","Amoxicillin,500 mg","Clavulanic Acid,125 mg","Ethosuximide,50 mg/ml"].join("\r\n");const blob=new Blob([csv],{type:"text/csv;charset=utf-8;"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="pharma-grid-composition-ingredient-master.csv";document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);};
  const chooseFile=async(file?:File)=>{if(!file)return;setError("");setMessage("");setPreview(null);setRows([]);if(!file.name.toLowerCase().endsWith(".csv")){setError("Please choose a CSV file.");return;}if(file.size>10*1024*1024){setError("File is larger than 10 MB. Split it into smaller files.");return;}try{const bytes=await file.arrayBuffer();let csvText:string;try{csvText=new TextDecoder("utf-8",{fatal:true}).decode(bytes);}catch{csvText=new TextDecoder("windows-1252").decode(bytes);}const parsed=parseCompositionMasterCsv(csvText);if(parsed.length>12000)throw new Error("This upload has more than 12,000 ingredient rows. Split it into smaller files.");setFileName(file.name);setRows(parsed);setMessage(parsed.length.toLocaleString()+" rows read. Different strengths for the same ingredient will be preserved.");}catch(e){setError(e instanceof Error?e.message:"Could not read this CSV.");}};
  const runPreview=async()=>{if(!rows.length)return;setLoading(true);setError("");setMessage("");try{
    const [master,strengthMaster]=await Promise.all([fetchIngredientMaster(session),fetchIngredientStrengths(session)]);
    const grouped=new Map<string,IngredientGroup>();
    for(const r of rows){const key=normalizeName(r.ingredient_master_entry);let g=grouped.get(key);if(!g){g={name:r.ingredient_master_entry.trim(),normalized_name:key,strengths:[],rows:[]};grouped.set(key,g);}g.rows.push(r.row_number);if(r.strength.trim()&&!g.strengths.some(s=>normalizeStrength(s)===normalizeStrength(r.strength)))g.strengths.push(r.strength.trim());}
    const byName=new Map((master||[]).map(x=>[normalizeName(x.name),x]));const newIngredients:IngredientGroup[]=[];const existingIngredients:IngredientGroup[]=[];const newStrengths:Array<{ingredient_id:string;ingredient_name:string;strength_text:string;normalized_strength:string}>=[];
    const existingPairs=new Set((strengthMaster||[]).map(s=>s.ingredient_id+"|"+normalizeStrength(s.normalized_strength||s.strength_text)));let existingStrengths=0,blankStrengths=0;
    for(const g of grouped.values()){const existing=byName.get(g.normalized_name);if(existing)existingIngredients.push(g);else newIngredients.push(g);if(!g.strengths.length)blankStrengths+=g.rows.length;if(existing)for(const strength of g.strengths){const k=existing.id+"|"+normalizeStrength(strength);if(existingPairs.has(k))existingStrengths++;else newStrengths.push({ingredient_id:existing.id,ingredient_name:existing.name,strength_text:strength,normalized_strength:normalizeStrength(strength)});}}
    const counts=new Map<string,number>();for(const r of rows){if(r.strength.trim()){const k=normalizeName(r.ingredient_master_entry)+"|"+normalizeStrength(r.strength);counts.set(k,(counts.get(k)||0)+1);}}
    const repeatedPairs=[...counts.values()].reduce((n,c)=>n+Math.max(0,c-1),0);
    setPreview({newIngredients,existingIngredients,newStrengths,existingStrengths,blankStrengths,repeatedPairs});setMessage("Review complete. Ingredient names are grouped once; every distinct strength is retained separately.");
  }catch(e){setError(e instanceof Error?e.message:"Could not check the ingredient and strength masters.");}finally{setLoading(false);}};
  const importNew=async()=>{if(!preview)return;setImporting(true);setError("");setMessage("");try{
    const newRows=preview.newIngredients.map(g=>({name:g.name,normalized_name:g.normalized_name}));if(newRows.length)await createAdminIngredients(session,newRows);
    const master=await fetchIngredientMaster(session);const byName=new Map((master||[]).map(x=>[normalizeName(x.name),x]));
    const pending=[...preview.newStrengths];for(const g of preview.newIngredients){const ingredient=byName.get(g.normalized_name);if(!ingredient)throw new Error("Ingredient could not be confirmed after saving: "+g.name);for(const strength of g.strengths)pending.push({ingredient_id:ingredient.id,ingredient_name:ingredient.name,strength_text:strength,normalized_strength:normalizeStrength(strength)});}
    const current=await fetchIngredientStrengths(session);const existing=new Set((current||[]).map(s=>s.ingredient_id+"|"+normalizeStrength(s.normalized_strength||s.strength_text)));
    const toSave=pending.filter(s=>!existing.has(s.ingredient_id+"|"+s.normalized_strength)).map(({ingredient_id,strength_text,normalized_strength})=>({ingredient_id,strength_text,normalized_strength}));
    if(toSave.length)await createAdminIngredientStrengths(session,toSave);
    setMessage("Import complete: "+preview.newIngredients.length+" new ingredients, "+preview.existingIngredients.length+" existing ingredients matched, "+toSave.length+" new strengths saved, "+(preview.existingStrengths+pending.length-toSave.length)+" strengths already existed, "+preview.blankStrengths+" blank-strength rows retained for review. Product compositions were not changed.");
    onNotice("Ingredient names and their available strengths have been imported. New records remain pending review.");setPreview(null);setRows([]);setFileName("");
  }catch(e){setError(e instanceof Error?e.message:"Ingredient and strength import failed. Review and retry.");}finally{setImporting(false);}};
  const totalStrengths=preview?preview.newStrengths.length+preview.newIngredients.reduce((n,g)=>n+g.strengths.length,0):0;
  return <div className="composition-import-page">
    <div className="page-intro"><p className="eyebrow">COMPOSITION DATA MANAGEMENT</p><h2>Composition Ingredient Master</h2><p className="muted">One reusable record per ingredient, with its available strengths maintained separately. This upload does not assign compositions to products.</p></div>
    <div className="composition-import-card">
      <div className="composition-import-head"><div><span className="composition-import-icon"><FileSpreadsheet size={19}/></span><span><b>Upload ingredient master CSV</b><small>Ingredient name required · strength optional</small></span></div><button className="outline-button" onClick={downloadTemplate}><FileSpreadsheet size={14}/> Download CSV template</button></div>
      <div className="composition-upload-guidance"><b>Required column</b><span>ingredient_master_entry</span><small>Optional column: strength. Leave strength blank when it is not stated on the product label. Repeat an ingredient name for multiple strengths when applicable. Blank strength rows create or match the ingredient master only; they do not invent a strength.</small></div>
      <label className="composition-file-picker"><UploadCloud size={17}/> Choose CSV file<input type="file" accept=".csv,text/csv" onChange={e=>chooseFile(e.target.files?.[0])}/></label>
      {fileName&&<div className="composition-file-meta"><b>{fileName}</b><span>{rows.length.toLocaleString()} CSV rows</span></div>}
      {message&&<div className="catalogue-status">{message}</div>}{error&&<div className="auth-error">{error}</div>}
      <div className="composition-import-actions"><button className="primary-button" disabled={!rows.length||loading||importing} onClick={runPreview}>{loading?"Checking ingredient and strength masters…":"Review ingredients and strengths"}</button><button className="outline-button" disabled={!rows.length||loading||importing} onClick={()=>{setRows([]);setPreview(null);setFileName("");setMessage("");setError("");}}>Clear file</button></div>
    </div>
    {preview&&<div className="composition-import-card">
      <div className="catalogue-import-head"><div><span className="composition-import-icon"><Search size={18}/></span><span><b>Import review</b><small>{(preview.newIngredients.length+preview.existingIngredients.length).toLocaleString()} unique ingredient names across {rows.length.toLocaleString()} CSV rows.</small></span></div></div>
      <div className="composition-count-grid"><div><b>{rows.length}</b><span>CSV rows</span></div><div><b>{preview.newIngredients.length}</b><span>New ingredients</span></div><div><b>{preview.existingIngredients.length}</b><span>Existing ingredients</span></div><div><b>{totalStrengths}</b><span>New strength options</span></div></div>
      <p className="composition-warning">Repeated ingredient names are expected. {preview.repeatedPairs} exact ingredient-and-strength rows repeat; only identical pairs are deduplicated. {preview.blankStrengths} rows have blank strength and will not create a strength record.</p>
      <div className="composition-review-list">{preview.newIngredients.slice(0,100).map(g=><div className="composition-review-row ready" key={g.normalized_name}><div className="composition-review-main"><b>{g.name}</b><span>{g.strengths.join(" · ")||"No strength supplied"} · {g.rows.length} CSV row(s)</span></div><span className="composition-review-tag ready">new ingredient</span></div>)}</div>
      {preview.newIngredients.length>100&&<p className="composition-warning">Showing first 100 of {preview.newIngredients.length.toLocaleString()} new ingredients. All will be imported.</p>}
      {preview.existingIngredients.length>0&&<p className="composition-warning">{preview.existingIngredients.length} existing ingredient names matched. Their new strengths will still be saved.</p>}
      {importing&&<div className="catalogue-progress"><span>Saving ingredient and strength records…</span><div><i style={{width:"70%"}}/></div></div>}
      <div className="composition-import-actions"><button className="primary-button" disabled={importing||(!preview.newIngredients.length&&!preview.newStrengths.length)} onClick={importNew}>{importing?"Saving…":"Import "+preview.newIngredients.length+" ingredients and "+totalStrengths+" strengths"}</button></div>
    </div>}
    <div className="composition-import-card"><b>How this master works</b><ul className="composition-rules"><li>Paracetamol is stored once, with 500 mg, 650 mg and 1 g as separate strength options.</li><li>Each product composition links the ingredient and its own exact strength independently.</li><li>Combination products retain every ingredient-strength pair, such as Amoxicillin 500 mg + Clavulanic Acid 125 mg.</li><li>New ingredients and strengths remain pending review; they are not automatically verified or published.</li></ul></div>
  </div>;
}
function ImportPage({session,onNotice}:{session:AuthSession;onNotice:(s:string)=>void}) {
  type ReviewRow = CatalogueCsvRecord & { category:string; selected:boolean; related:CatalogueCsvRecord[]; candidates:any[]; companyCandidates:any[]; matchedProductId:string; matchedCompanyId:string; reason:string };
  const [file,setFile]=useState<File|null>(null);
  const [rows,setRows]=useState<CatalogueCsvRecord[]>([]);
  const [reviewRows,setReviewRows]=useState<ReviewRow[]>([]);
  const [existingMatches,setExistingMatches]=useState<Record<string,any>>({});
  const [knownCompanies,setKnownCompanies]=useState<any[]>([]);
  const [preview,setPreview]=useState<any>(null);
  const [batchId,setBatchId]=useState("");
  const [batchStatus,setBatchStatus]=useState("");
  const [busy,setBusy]=useState(false);
  const [progress,setProgress]=useState(0);
  const [status,setStatus]=useState("");
  const [error,setError]=useState("");
  const [history,setHistory]=useState<any[]>([]);
  const [historyLoading,setHistoryLoading]=useState(true);
  const [reviewSearch,setReviewSearch]=useState("");
  const [reviewTab,setReviewTab]=useState("new");
  const [visibleCount,setVisibleCount]=useState(100);
  const refreshHistory=async()=>{try{setHistory(await fetchCatalogueImportBatches(session)||[]);}catch(e){setError(e instanceof Error?e.message:"Could not load import history.");}finally{setHistoryLoading(false);}};
  useEffect(()=>{refreshHistory();},[session]);
  const knownCompaniesByKey=useMemo(()=>new Map((knownCompanies||[]).map((x:any)=>[catalogueCompanyKey(x.name),x])),[knownCompanies]);
  const analyzed=useMemo(()=>{
    // Partition first by normalized company. Duplicate keys are then checked only
    // inside that company's bucket, never against products from another company.
    const seenByCompany=new Map<string,Set<string>>();
    const firstByBaseByCompany=new Map<string,Map<string,CatalogueCsvRecord>>();
    let duplicate=0,invalid=0;
    const marked=rows.map(r=>{
      const company=catalogueKey(r.company_name),product=catalogueKey(r.product_name);
      if(!company||!product){invalid++;return {...r,duplicate_source:false};}
      const companyKey=catalogueCompanyKey(r.company_name);
      let seen=seenByCompany.get(companyKey);
      if(!seen){seen=new Set<string>();seenByCompany.set(companyKey,seen);}
      const key=[product,r.generic_name,r.composition,r.strength,r.dosage_form,r.release_type,r.product_variant,r.pack_size].map(catalogueKey).join("|");
      const isDuplicate=seen.has(key);
      if(isDuplicate)duplicate++;else seen.add(key);
      return {...r,duplicate_source:isDuplicate};
    });
    const uniqueCompanies=new Set(marked.filter(r=>r.company_name.trim()).map(r=>catalogueCompanyKey(r.company_name))).size;
    const divisions=new Set(marked.filter(r=>r.company_name.trim()&&r.division_name.trim()).map(r=>catalogueKey(r.company_name)+"|"+catalogueKey(r.division_name))).size;
    const brands=new Set(marked.filter(r=>r.company_name.trim()&&r.brand_name.trim()).map(r=>catalogueKey(r.company_name)+"|"+catalogueKey(r.brand_name))).size;
    const firstCompanyRows=new Set<string>();
    const withCategories=marked.map(r=>{
      if(!r.product_name.trim()||!r.company_name.trim())return {...r,category:"invalid",selected:false,related:[],candidates:[],companyCandidates:[],matchedProductId:"",matchedCompanyId:"",reason:"Required product or company name is missing."} as ReviewRow;
      if(r.duplicate_source)return {...r,category:"duplicate",selected:false,related:[],candidates:[],companyCandidates:[],matchedProductId:"",matchedCompanyId:"",reason:"Same product and company already appeared earlier in this CSV."} as ReviewRow;
      const identity=parseProductIdentity(r.product_name,{strengths:r.strength?[r.strength]:[],dosageForm:r.dosage_form||undefined,composition:r.composition||undefined,releaseType:r.release_type||undefined,productVariant:r.product_variant||undefined});
      const companyKey=catalogueCompanyKey(r.company_name);
      let companyBaseIndex=firstByBaseByCompany.get(companyKey);
      if(!companyBaseIndex){companyBaseIndex=new Map<string,CatalogueCsvRecord>();firstByBaseByCompany.set(companyKey,companyBaseIndex);}
      const related=identity.baseName&&companyBaseIndex.has(identity.baseName)?[companyBaseIndex.get(identity.baseName)!]:[];
      if(identity.baseName&&!companyBaseIndex.has(identity.baseName))companyBaseIndex.set(identity.baseName,r);
      const matchRecord=existingMatches[String(r.row_number)]||{};
      const candidates=matchRecord.candidates||[];
      const companyCandidates=matchRecord.company_candidates||[];
      const exactCompany=knownCompaniesByKey.get(catalogueCompanyKey(r.company_name));
      const isKnownCompany=!!exactCompany;
      const isFirstCompany=!isKnownCompany&&!firstCompanyRows.has(catalogueCompanyKey(r.company_name));
      firstCompanyRows.add(catalogueCompanyKey(r.company_name));
      if(candidates.length){
        const top=candidates[0];
        const reason=String(top.reason||"");
        const conflict=/different strength|strength differs|different dosage form|dosage form differs|different composition|composition differs|different release type|release type differs|different product variant|product variant differs/i.test(reason)||top.level==="distinct_product"||top.match_level==="distinct_product";
        return {...r,category:conflict?"variant":"existing_match",selected:conflict&&(!companyCandidates.length||!!exactCompany),related,candidates,companyCandidates,matchedProductId:"",matchedCompanyId:exactCompany?.id||"",reason:reason||"Possible match found in the existing Pharma Grid product master. Review before importing."} as ReviewRow;
      }
      if(related.length){
        const other=parseProductIdentity(related[0].product_name,{strengths:related[0].strength?[related[0].strength]:[],dosageForm:related[0].dosage_form||undefined,composition:related[0].composition||undefined,releaseType:related[0].release_type||undefined,productVariant:related[0].product_variant||undefined});
        const sameIdentity=identity.strengths.join("|")===other.strengths.join("|")&&identity.dosageForm===other.dosageForm&&identity.releaseType===other.releaseType&&identity.composition===other.composition&&identity.productVariant===other.productVariant;
        const packDiff=catalogueKey(r.pack_size)!==catalogueKey(related[0].pack_size);
        return {...r,category:sameIdentity?(packDiff?"pack_variant":"possible"):"variant",selected:!sameIdentity||packDiff,related,candidates,companyCandidates,matchedProductId:"",matchedCompanyId:exactCompany?.id||"",reason:!sameIdentity?"Similar base name, but strength, composition, form, release or variant differs. Kept selected as a separate product.":packDiff?"Same product identity with a different pack configuration. Selected so the additional pack can be recorded.":"Similar base name and identity detected within this CSV. Confirm whether this is the same product or a separate catalogue entry."} as ReviewRow;
      }
      if(!isKnownCompany&&companyCandidates.length)return {...r,category:"company_match",selected:false,related,candidates,companyCandidates,matchedProductId:"",matchedCompanyId:"",reason:"Possible existing company name found. Confirm the company or explicitly choose to create a new company."} as ReviewRow;
      return {...r,category:isFirstCompany?"new_company":"new_product",selected:true,related,candidates,companyCandidates,matchedProductId:"",matchedCompanyId:exactCompany?.id||"",reason:isKnownCompany?"Existing company confirmed; new product selected automatically.":isFirstCompany?"New company and product. Selected automatically.":"New product under a company already listed in this file. Selected automatically."} as ReviewRow;
    });
    return {marked,withCategories,duplicate,invalid,uniqueCompanies,divisions,brands,valid:rows.length-duplicate-invalid};
  },[rows,existingMatches,knownCompanies]);
  useEffect(()=>{setReviewRows(analyzed.withCategories);},[analyzed.withCategories]);
  const counts=useMemo(()=>({
    new:reviewRows.filter(r=>r.category==="new_company"||r.category==="new_product").length,
    possible:reviewRows.filter(r=>r.category==="possible").length,
    companyMatches:reviewRows.filter(r=>r.category==="company_match").length,
    existing:reviewRows.filter(r=>r.category==="existing_match").length,
    variants:reviewRows.filter(r=>r.category==="variant").length,
    duplicates:reviewRows.filter(r=>r.category==="duplicate").length,
    invalid:reviewRows.filter(r=>r.category==="invalid").length,
    selected:reviewRows.filter(r=>r.selected).length
  }),[reviewRows]);
  const updateSelected=(rowNumber:number,selected:boolean)=>setReviewRows(old=>old.map(r=>r.row_number===rowNumber?{...r,selected,matchedProductId:selected?"":r.matchedProductId}:r));
  const selectAllInCurrentView=()=>{
    const eligible=new Set(tabRows.filter(r=>r.category!=="invalid"&&!r.matchedProductId&&(r.companyCandidates.length===0||!!r.matchedCompanyId||r.selected)).map(r=>r.row_number));
    setReviewRows(old=>old.map(r=>eligible.has(r.row_number)?{...r,selected:true}:r));
  };
  const deselectAllInCurrentView=()=>{
    const visible=new Set(tabRows.map(r=>r.row_number));
    setReviewRows(old=>old.map(r=>visible.has(r.row_number)?{...r,selected:false}:r));
  };
  const updateCompanyMatch=(rowNumber:number,value:string)=>{
    const source=reviewRows.find(r=>r.row_number===rowNumber);if(!source)return;
    const companyKey=catalogueCompanyKey(source.company_name);
    const companyId=value==="__new__"?"":value;
    setReviewRows(old=>old.map(r=>{
      if(catalogueCompanyKey(r.company_name)!==companyKey||r.category==="invalid"||r.category==="duplicate")return r;
      const productAlreadyMatched=!!r.matchedProductId;
      return {...r,matchedCompanyId:companyId,selected:value!==""&&!productAlreadyMatched};
    }));
  };
  const selectFile=async(next?:File)=>{
    if(!next)return;
    setError("");setPreview(null);setBatchId("");setBatchStatus("");setProgress(0);setStatus("");setReviewRows([]);setExistingMatches({});
    if(!next.name.toLowerCase().endsWith(".csv")){setFile(null);setRows([]);setError("Please upload a CSV file. Excel files are not enabled in this import screen yet.");return;}
    if(next.size>50*1024*1024){setFile(null);setRows([]);setError("This CSV is larger than the 50 MB upload limit.");return;}
    setBusy(true);setProgress(0);
    try{
      setStatus("Reading and checking the CSV in a background worker…");
      const parsed=await parseCatalogueCsvInWorker(next);setFile(next);
      setStatus(parsed.length.toLocaleString()+" rows read. Checking existing product matches and company records…");
      const [companyOptions]=await Promise.all([fetchProductEditorOptions(session,"companies")]);
      setKnownCompanies(companyOptions||[]);
      // Read/group once, then deduplicate within each company bucket. This keeps
      // product matching company-scoped and prevents cross-company comparisons.
      const companyGroups=new Map<string,CatalogueCsvRecord[]>();
      for(const r of parsed){
        if(!r.company_name.trim()||!r.product_name.trim())continue;
        const companyKey=catalogueCompanyKey(r.company_name);
        let group=companyGroups.get(companyKey);
        if(!group){group=[];companyGroups.set(companyKey,group);}
        group.push(r);
      }
      const uniqueByCompany=new Map<string,CatalogueCsvRecord[]>();
      let uniqueCount=0;
      for(const [companyKey,group] of companyGroups){
        const seen=new Set<string>();const uniqueGroup:CatalogueCsvRecord[]=[];
        for(const r of group){
          const key=[r.product_name,r.generic_name,r.composition,r.strength,r.dosage_form,r.release_type,r.product_variant,r.pack_size].map(catalogueKey).join("|");
          if(seen.has(key))continue;
          seen.add(key);uniqueGroup.push(r);uniqueCount++;
        }
        uniqueByCompany.set(companyKey,uniqueGroup);
      }
      const matchMap:Record<string,any>={};
      const chunksByCompany=[...uniqueByCompany.entries()].map(([companyKey,group])=>({
        companyKey,
        chunks:Array.from({length:Math.ceil(group.length/500)},(_,i)=>group.slice(i*500,(i+1)*500).map(r=>({row_number:r.row_number,product_name:r.product_name,company_name:r.company_name,strength:r.strength,dosage_form:r.dosage_form,generic_name:r.generic_name,composition:r.composition,release_type:r.release_type,product_variant:r.product_variant,pack_size:r.pack_size})))
      }));
      const totalChunks=chunksByCompany.reduce((sum,g)=>sum+g.chunks.length,0);
      let completedChunks=0;
      if((companyOptions||[]).length){
        // Work through one company at a time and cap concurrent database requests.
        for(const companyGroup of chunksByCompany){
          for(let i=0;i<companyGroup.chunks.length;i+=2){
            const results=await Promise.all(companyGroup.chunks.slice(i,i+2).map(chunk=>findCatalogueProductMatches(session,chunk)));
            results.flat().forEach((item:any)=>{if(item?.row_number&&((Array.isArray(item.candidates)&&item.candidates.length)||(Array.isArray(item.company_candidates)&&item.company_candidates.length)))matchMap[String(item.row_number)]=item;});
            completedChunks+=Math.min(2,companyGroup.chunks.length-i);
            setProgress(Math.min(100,Math.round(completedChunks/Math.max(1,totalChunks)*100)));
            setStatus("Checking "+companyGroup.companyKey+" products; "+completedChunks.toLocaleString()+" of "+totalChunks.toLocaleString()+" company-specific batches completed ("+uniqueCount.toLocaleString()+" unique products overall)…");
          }
        }
      }else{
        setProgress(100);
        setStatus("No existing company records found. Skipping unnecessary product-match requests for this first catalogue upload.");
      }
      setExistingMatches(matchMap);setRows(parsed);
      setStatus(parsed.length.toLocaleString()+" rows reviewed across "+companyGroups.size.toLocaleString()+" companies. "+uniqueCount.toLocaleString()+" unique company-product records checked; "+Object.keys(matchMap).length.toLocaleString()+" rows have possible matches in the existing product master.");}
    catch(e){setFile(null);setRows([]);setError(e instanceof Error?e.message:"Could not read this CSV file.");}
    finally{setBusy(false);}
  };
  const downloadTemplate=()=>{
    const csv="product_name,company_name,division_name,brand_name,generic_name,composition,strength,dosage_form,release_type,product_variant,pack_size\nExample 500 mg Tablet,Example Pharma Ltd,General Division,Example Brand,Example molecule,Example active ingredient 500 mg,500 mg,Tablet,Immediate release,Standard,10 tablets";
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const link=document.createElement("a");link.href=url;link.download="pharma-grid-catalogue-template.csv";link.click();URL.revokeObjectURL(url);
  };
  const stageFile=async()=>{
    if(!file||!reviewRows.length)return;
    setBusy(true);setError("");setProgress(0);
    try{
      setStatus("Checking file fingerprint and creating a protected import batch…");
      const hash=await sha256File(file);
      const batch:any=await createCatalogueImportBatch(session,file.name,hash,rows.length);
      const id=String(batch.batch_id||"");if(!id)throw new Error("The database did not return an import batch ID.");
      setBatchId(id);setBatchStatus(batch.status||"staging");
      if(!batch.created&&batch.status==="completed"){setStatus("This exact file was already imported. No duplicate import was started.");await refreshHistory();return;}
      if(!batch.created&&["ready","importing"].includes(batch.status)){setPreview({staged_rows:batch.staged_rows,valid_rows:Math.max(0,Number(batch.staged_rows)-counts.invalid-counts.duplicates),invalid_rows:counts.invalid,duplicate_rows:counts.duplicates});setStatus("This file already has a staged batch. Continue from the existing batch; review selections cannot be changed after staging.");return;}
      const marked=reviewRows.map(r=>({...r,duplicate_source:!r.selected&&!r.matchedProductId,matched_product_id:r.matchedProductId||null,matched_company_id:r.matchedCompanyId||null}));
      const chunks:CatalogueImportRow[][]=[];
      for(let i=0;i<marked.length;i+=500)chunks.push(marked.slice(i,i+500).map(r=>({...r})));
      setStatus("Staging "+rows.length.toLocaleString()+" reviewed rows. Only selected rows will be imported.");
      for(let i=0;i<chunks.length;i+=3){
        await Promise.all(chunks.slice(i,i+3).map(chunk=>stageCatalogueImportRows(session,id,chunk)));
        setProgress(Math.min(100,Math.round(Math.min(i+3,chunks.length)/chunks.length*100)));
      }
      const result:any=await finishCatalogueImportStaging(session,id);
      setPreview(result);setBatchStatus("ready");
      setStatus("Review selections staged. Unselected rows and invalid rows will not create products.");
      await refreshHistory();
    }catch(e){setError(e instanceof Error?e.message:"The file could not be staged. You can retry the same file safely.");setStatus("Staging stopped. Re-select the same file and retry; already staged rows will not be duplicated.");}
    finally{setBusy(false);}
  };
  const resumeBatch=async(batch:any)=>{
    setBusy(true);setError("");setProgress(0);
    try{
      const id=String(batch.id);
      const counts=await fetchCatalogueImportRowCounts(session,id);
      const total=Number(batch.total_rows||batch.staged_rows||0);
      const pending=Number(counts.staged||0);
      const importedCount=Number(counts.imported||batch.imported_rows||0);
      const skippedCount=Number(counts.duplicate_existing||batch.skipped_rows||0);
      const excludedCount=Number(counts.duplicate_source||0)+Number(counts.invalid||0);
      setBatchId(id);setBatchStatus(String(batch.status||"importing"));
      setPreview({staged_rows:total,valid_rows:pending,invalid_rows:Number(counts.invalid||0),duplicate_rows:Number(counts.duplicate_source||0),matched_rows:skippedCount});
      setStatus("Resuming the existing batch: "+importedCount.toLocaleString()+" already imported; "+pending.toLocaleString()+" rows remain to process. Previously imported rows will not be processed again.");
      if(excludedCount>0)setStatus("Resuming the existing batch: "+importedCount.toLocaleString()+" already imported; "+pending.toLocaleString()+" rows remain; "+excludedCount.toLocaleString()+" excluded source / invalid rows.");
    }catch(e){setError(e instanceof Error?e.message:"Could not refresh the existing batch counts.");}
    finally{setBusy(false);}
  };
  const runImport=async()=>{
    if(!batchId||!preview)return;
    setBusy(true);setError("");setProgress(0);
    try{
      let remaining=1;let imported=0;let skipped=0;let completed=false;let chunksDone=0;
      const targetRowsPerClick=5000;
      const safeRowsPerRequest=100;
      const maxChunksPerClick=targetRowsPerClick/safeRowsPerRequest;
      setBatchStatus("importing");setStatus("Processing up to 5,000 products in safe, resumable database chunks…");
      // The button targets 5,000 rows per click. Each database request remains
      // limited to 100 rows to avoid the timeout that affected larger RPC calls.
      // If a request fails, completed chunks remain committed and the same batch resumes safely.
      while(chunksDone<maxChunksPerClick&&remaining>0){
        // The SQL routine performs several lookups/inserts per row. Small chunks
        // avoid statement timeouts on large catalogues; every completed row is
        // marked in the database before the next request begins.
        const result:any=await processCatalogueImportChunk(session,batchId,safeRowsPerRequest);
        imported+=Number(result.inserted_this_chunk||0);skipped+=Number(result.skipped_this_chunk||0);
        remaining=Number(result.remaining_rows||0);chunksDone++;
        const total=Number(preview.valid_rows||preview.staged_rows||rows.length||1);
        setProgress(Math.min(99,Math.round((total-remaining)/total*100)));
        setStatus("This click: "+imported.toLocaleString()+" products imported; "+remaining.toLocaleString()+" rows still waiting ("+Math.min(targetRowsPerClick,chunksDone*safeRowsPerRequest).toLocaleString()+" of 5,000 rows processed).");
        if(result.status==="completed"){completed=true;break;}
      }
      if(completed||remaining===0){
        setBatchStatus("completed");setProgress(100);setStatus("Import completed. "+imported.toLocaleString()+" products created in this session; "+skipped.toLocaleString()+" existing product-company combinations skipped.");
        await refreshHistory();onNotice("Catalogue import completed. New products are publicly visible and remain unverified; no product is automatically verified.");
      }else{
        setBatchStatus("importing");setStatus("This click processed "+(chunksDone*safeRowsPerRequest).toLocaleString()+" rows (maximum 5,000). "+imported.toLocaleString()+" products imported in this click; "+remaining.toLocaleString()+" rows remain. Select Continue import for the next 5,000.");
        await refreshHistory();
      }
    }catch(e){setError(e instanceof Error?e.message:"Catalogue import stopped. You can continue the same batch safely.");await refreshHistory();}
    finally{setBusy(false);}
  };
  const readyToImport=!!batchId&&!!preview&&["ready","importing"].includes(batchStatus);
  const tabRows=reviewRows.filter(r=>{
    const match=!reviewSearch||[r.product_name,r.company_name,r.division_name,r.brand_name].some(v=>v.toLowerCase().includes(reviewSearch.toLowerCase()));
    const tab=reviewTab==="new"?(r.category==="new_company"||r.category==="new_product"):reviewTab==="possible"?(r.category==="possible"||r.category==="variant"||r.category==="pack_variant"||r.category==="existing_match"||r.category==="company_match"):reviewTab==="duplicates"?r.category==="duplicate":reviewTab==="invalid"?r.category==="invalid":true;
    return match&&tab;
  });
  const shownRows=tabRows.slice(0,visibleCount);
  return <div className="catalogue-import-page">
    <div className="page-intro"><p className="eyebrow">PRODUCT MASTER · BULK UPLOAD</p><h2>Bulk upload products</h2><p className="muted">Upload a catalogue, review new records and possible duplicates separately, confirm which rows should be imported, then run the import. Nothing is published automatically.</p></div>
    <div className="catalogue-import-card">
      <div className="catalogue-import-head"><div><span className="catalogue-import-icon"><FileSpreadsheet size={20}/></span><div><b>Upload catalogue CSV</b><small>Required: product_name and company_name · Optional: division, brand, generic, composition, strength, form, release and pack</small></div></div><button className="outline-button" onClick={downloadTemplate}>Download CSV template</button></div>
      <label className="catalogue-file-picker"><UploadCloud size={18}/> Choose CSV file<input type="file" accept=".csv,text/csv" onChange={e=>{const selected=e.target.files?.[0];if(selected)selectFile(selected);e.target.value="";}}/></label>
      {file&&<div className="catalogue-file-meta"><b>{file.name}</b><span>{rows.length.toLocaleString()} data rows · {(file.size/1024/1024).toFixed(2)} MB</span></div>}
      {error&&<div className="auth-error">{error}</div>}
      {status&&<div className="catalogue-status">{status}</div>}
      {file&&rows.length>0&&<>
        <div className="catalogue-summary-grid">
          <div><b>{rows.length.toLocaleString()}</b><span>Source rows</span></div><div><b>{analyzed.uniqueCompanies.toLocaleString()}</b><span>Companies in file</span></div><div><b>{reviewRows.filter(r=>r.category==="new_company").length.toLocaleString()}</b><span>New company first rows</span></div><div><b>{reviewRows.filter(r=>r.category==="new_product").length.toLocaleString()}</b><span>New products</span></div><div><b>{(counts.possible+counts.existing+counts.companyMatches+reviewRows.filter(r=>r.category==="pack_variant").length).toLocaleString()}</b><span>Possible matches / review</span></div><div><b>{counts.variants.toLocaleString()}</b><span>Different variants — separate</span></div><div><b>{counts.duplicates.toLocaleString()}</b><span>Repeated rows</span></div>
        </div>
        <div className="catalogue-meta-line">Identity review keeps different strengths, dosage forms and release types separate. Similar names are suggestions only; they are not automatically merged. The matcher checks existing companies and products. Product candidates show company, strength and dosage-form context. Similarity is a suggestion, never an automatic merge.</div>
        <div className="catalogue-review-workspace">
          <div className="catalogue-review-tabs">
            <button className={reviewTab==="new"?"active":""} onClick={()=>{setReviewTab("new");setVisibleCount(100);}}>New records <b>{counts.new}</b></button>
            <button className={reviewTab==="possible"?"active":""} onClick={()=>{setReviewTab("possible");setVisibleCount(100);}}>Possible matches / variants <b>{counts.possible+counts.variants+counts.existing+counts.companyMatches+reviewRows.filter(r=>r.category==="pack_variant").length}</b></button>
            <button className={reviewTab==="duplicates"?"active":""} onClick={()=>{setReviewTab("duplicates");setVisibleCount(100);}}>Duplicates <b>{counts.duplicates}</b></button>
            <button className={reviewTab==="invalid"?"active":""} onClick={()=>{setReviewTab("invalid");setVisibleCount(100);}}>Incomplete <b>{counts.invalid}</b></button>
          </div>
          <div className="catalogue-review-toolbar"><input value={reviewSearch} onChange={e=>{setReviewSearch(e.target.value);setVisibleCount(100);}} placeholder="Search product, company, division or brand…"/><div className="catalogue-review-selection"><span>{counts.selected.toLocaleString()} selected for import</span><button type="button" className="outline-button" onClick={selectAllInCurrentView} disabled={busy||!tabRows.some(r=>r.category!=="invalid"&&!r.matchedProductId&&(r.companyCandidates.length===0||!!r.matchedCompanyId||r.selected))}>Select all in this view</button><button type="button" className="outline-button" onClick={deselectAllInCurrentView} disabled={busy||!tabRows.some(r=>r.selected)}>Deselect all</button></div></div>
          {reviewTab==="new"&&<p className="catalogue-review-note">New products and companies are selected automatically. Untick any row you do not want to import.</p>}
          {reviewTab==="possible"&&<p className="catalogue-review-note">Existing product and company matches are held for review. Strength/form conflicts remain separate variants. Choose an existing company or explicitly create a new one when a company name is similar.</p>}
          {reviewTab==="duplicates"&&<p className="catalogue-review-note">Repeated product-company and same-pack rows are unselected by default. You can tick a row to send it through the identity check; exact repeats are still protected by the database. Different pack sizes are treated as pack variants, not duplicate products.</p>}
          <div className="catalogue-review-list">{shownRows.map(r=>{
            const selectedCandidate=r.candidates.find((x:any)=>x.product_id===r.matchedProductId)||r.candidates[0];
            const similarCsv=r.related[0];
            const showCandidate=!!selectedCandidate;
            const uploadedIdentity=parseProductIdentity(r.product_name,{strengths:r.strength?[r.strength]:[],dosageForm:r.dosage_form||undefined,composition:r.composition||undefined,releaseType:r.release_type||undefined,productVariant:r.product_variant||undefined});
            const similarIdentity=similarCsv?parseProductIdentity(similarCsv.product_name,{strengths:similarCsv.strength?[similarCsv.strength]:[],dosageForm:similarCsv.dosage_form||undefined,composition:similarCsv.composition||undefined,releaseType:similarCsv.release_type||undefined,productVariant:similarCsv.product_variant||undefined}):null;
            const candidateName=selectedCandidate?.product_name||similarCsv?.product_name||"No possible existing product found";
            const candidateCompany=selectedCandidate?.company_name||similarCsv?.company_name||r.company_name;
            const candidateDetail=selectedCandidate
              ? [selectedCandidate.strength||selectedCandidate.attributes?.strength,selectedCandidate.dosage_form||selectedCandidate.attributes?.dosageForm,selectedCandidate.release_type||selectedCandidate.attributes?.releaseType].filter(Boolean).join(" · ")||catalogueIdentityDetails(parseProductIdentity(selectedCandidate.product_name))
              : similarIdentity?catalogueIdentityDetails(similarIdentity):"No same-company candidate was found in this check.";
            const uploadedDetail=catalogueIdentityDetails(uploadedIdentity);
            const isSeparateVariant=r.category==="variant";
            return <div className={"catalogue-review-row catalogue-compare-row "+(r.category==="duplicate"?"is-duplicate":r.category==="possible"?"is-possible":"")} key={r.row_number}>
              <label className="catalogue-review-check"><input type="checkbox" checked={r.selected} disabled={r.category==="invalid"||(r.companyCandidates.length>0&&!r.matchedCompanyId&&!r.selected)||!!r.matchedProductId} onChange={e=>updateSelected(r.row_number,e.target.checked)}/></label>
              <div className="catalogue-compare-grid">
                <section className="catalogue-compare-side catalogue-uploaded-side">
                  <div className="catalogue-compare-label">UPLOADED FROM CSV</div>
                  <b>{r.product_name||"Missing product name"}</b>
                  <span className="catalogue-compare-company">{r.company_name||"Missing company"}</span>
                  <small>{uploadedDetail}</small>
                  {r.composition&&<small>Composition: {r.composition}</small>}
                  {r.division_name&&<small>Division: {r.division_name}</small>}
                  {r.brand_name&&<small>Brand: {r.brand_name}</small>}
                  <small>CSV row {r.row_number}</small>
                </section>
                <section className={"catalogue-compare-side catalogue-match-side "+(showCandidate||similarCsv?"has-candidate":"no-candidate")}>
                  <div className="catalogue-compare-label">{showCandidate?"POSSIBLE EXISTING PRODUCT":isSeparateVariant?"DIFFERENT PRODUCT VARIANT — KEEP SEPARATE":similarCsv?"SIMILAR CSV NAME — IDENTITY REVIEW":"SAME-COMPANY MATCH CHECK"}</div>
                  <b>{candidateName}</b>
                  <span className="catalogue-compare-company">{candidateCompany}</span>
                  {candidateDetail&&<small>{candidateDetail}</small>}
                  {showCandidate&&<small className="catalogue-match-confidence">{selectedCandidate.confidence}% match · {selectedCandidate.reason||"Review identity before linking."}</small>}
                  {!showCandidate&&!similarCsv&&<small>{candidateDetail}</small>}
                  {r.related.length>0&&<small className="catalogue-related">{isSeparateVariant?"Not a duplicate. This row has a different or incomplete product identity from the related CSV row. Keep both as separate product records unless verified details prove otherwise.":"Related CSV row: "+r.related[0].product_name+". Confirm the identity before linking; a similar name alone is not a match."}</small>}
                  {r.candidates.length>0&&<label className="catalogue-match-select">Choose existing product<select value={r.matchedProductId} onChange={e=>{const m=r.candidates.find((x:any)=>x.product_id===e.target.value);setReviewRows(old=>old.map(x=>x.row_number===r.row_number?{...x,matchedProductId:e.target.value,matchedCompanyId:m?.company_id||x.matchedCompanyId,selected:!e.target.value}:x));}}><option value="">Keep as a new product / review manually</option>{r.candidates.map((m:any)=><option key={m.product_id} value={m.product_id}>{m.product_name} · {m.company_name} · {m.confidence}% match{m.pack_variants?.length?" · Packs: "+m.pack_variants.join(", "):""}</option>)}</select><small>{r.matchedProductId?"This row is linked to an existing record and will not create a second product.":"Select a confirmed match to avoid creating a duplicate, or keep it as a new product after checking identity."}</small></label>}
                  {r.companyCandidates.length>0&&<label className="catalogue-match-select">Confirm company identity<select value={r.matchedCompanyId} onChange={e=>updateCompanyMatch(r.row_number,e.target.value)}><option value="">Choose company before importing</option>{r.companyCandidates.map((m:any)=><option key={m.company_id} value={m.company_id}>{m.company_name} · {m.confidence}% match</option>)}<option value="__new__">Create a new company instead</option></select><small>{r.matchedCompanyId?"New product will be linked to this company.":"Confirm company identity before importing this product."}</small></label>}
                </section>
              </div>
              <div className="catalogue-compare-status"><span className={"catalogue-row-tag "+r.category}>{r.category==="new_company"?"New company + product":r.category==="new_product"?"New product":r.category==="existing_match"?"Existing product":r.category==="company_match"?"Company match":r.category==="possible"?"Possible match":r.category==="variant"?"Separate variant":r.category==="pack_variant"?"New pack size":r.category==="duplicate"?"Duplicate":"Incomplete"}</span><small>{r.reason}</small></div>
            </div>;
          })}</div>
          {tabRows.length>visibleCount&&<button className="outline-button catalogue-show-more" onClick={()=>setVisibleCount(v=>Math.min(v+100,tabRows.length))}>Show next 100 rows · {Math.max(0,tabRows.length-visibleCount).toLocaleString()} remaining</button>}
        </div>
        <div className="catalogue-actions"><button className="primary-button" onClick={stageFile} disabled={busy||!reviewRows.some(r=>r.selected||r.matchedProductId)}><UploadCloud size={15}/>{busy&&batchStatus==="staging"?"Staging…":"Stage selected rows"}</button><button className="outline-button" onClick={()=>{setFile(null);setRows([]);setReviewRows([]);setPreview(null);setBatchId("");setBatchStatus("");setStatus("");setError("");}} disabled={busy}>Clear selection</button></div>
      </>}
      {busy&&<div className="catalogue-progress"><div><i style={{width:progress+"%"}}/></div><span>{progress}%</span></div>}
      {preview&&<div className="catalogue-review-panel"><h3>Import validation summary</h3><div className="catalogue-summary-grid compact"><div><b>{Number(preview.staged_rows||0).toLocaleString()}</b><span>Rows staged</span></div><div><b>{Number(preview.valid_rows||0).toLocaleString()}</b><span>Selected rows to import</span></div><div><b>{Number(preview.duplicate_rows||0).toLocaleString()}</b><span>Excluded / duplicate rows</span></div><div><b>{Number(preview.matched_rows||0).toLocaleString()}</b><span>Matched existing products</span></div><div><b>{Number(preview.invalid_rows||0).toLocaleString()}</b><span>Invalid rows</span></div></div><p>Created records will have verification status <b>Unverified</b> and public visibility <b>Off</b>. Product generic name, composition, strength, dosage form, release type, variant and pack details are saved only when supplied.</p>
        {readyToImport?<button className="primary-button" onClick={runImport} disabled={busy}><Package size={15}/>{batchStatus==="importing"?"Continue catalogue import":"Start catalogue import"}</button>:batchStatus==="completed"?<div className="auth-message">This batch is already completed.</div>:null}
      </div>}
    </div>
    <div className="catalogue-history"><div className="section-heading"><div><h3>Recent import batches</h3><p className="muted">Each file is fingerprinted to prevent accidental repeat imports.</p></div><button className="outline-button" onClick={refreshHistory}><RefreshCw size={14}/> Refresh</button></div>
      {historyLoading?<p className="muted">Loading import history…</p>:history.length===0?<p className="muted">No catalogue import batches yet.</p>:<div className="catalogue-history-list">{history.map(b=><div className="catalogue-history-row" key={b.id}><div><b>{b.file_name}</b><small>{new Date(b.created_at).toLocaleString()} · {Number(b.total_rows).toLocaleString()} rows · {Number(b.imported_rows).toLocaleString()} imported · {Number(b.skipped_rows).toLocaleString()} existing duplicates skipped</small></div><span className={"catalogue-batch-status "+b.status}>{b.status}</span>{["ready","importing"].includes(String(b.status))&&<button className="outline-button" disabled={busy} onClick={()=>resumeBatch(b)}>Continue import</button>}</div>)}</div>}
    </div>
    <div className="how-card"><b>Import safety rules</b><p>Exact repeats are excluded by default. Similar product names are reviewed separately. Different strengths, dosage forms and release types are not merged automatically. Every imported record remains private and unverified until an administrator completes product management.</p></div>
  </div>;
}
function AllDistributorsPage({session,onNotice}:{session:AuthSession;onNotice:(s:string)=>void}) {
  type City={id:string;name:string;district_id:string;district_name:string;state_id:string;state_name:string};
  const [rows,setRows]=useState<any[]>([]);
  const [stagedRows,setStagedRows]=useState<any[]>([]);
  const [sponsorships,setSponsorships]=useState<any[]>([]);
  const [sponsorshipEndDate,setSponsorshipEndDate]=useState(()=>{const d=new Date();d.setDate(d.getDate()+30);return d.toISOString().slice(0,10);});
  const [cities,setCities]=useState<City[]>([]);
  const [query,setQuery]=useState("");
  const [statusFilter,setStatusFilter]=useState("");
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [showForm,setShowForm]=useState(false);
  const [deletingId,setDeletingId]=useState("");
  const [invitingId,setInvitingId]=useState("");
  const [selectedInviteIds,setSelectedInviteIds]=useState<string[]>([]);
  const [bulkInviting,setBulkInviting]=useState(false);
  const [editingId,setEditingId]=useState("");
  const [stagedEditingId,setStagedEditingId]=useState("");
  const [selectedProfileId,setSelectedProfileId]=useState("");
  const [pinDistrict,setPinDistrict]=useState("");
  const [pinState,setPinState]=useState("");
  const [pinStatus,setPinStatus]=useState("");
  const [checkingPin,setCheckingPin]=useState(false);
  const blank=()=>({business:"",contact:"",email:"",mobile:"",whatsapp:"",gstin:"",drugLicence:"",address:"",pincode:"",cityId:"",cityName:""});
  const [form,setForm]=useState(blank);
  const field=(key:keyof ReturnType<typeof blank>,value:string)=>setForm(old=>({...old,[key]:value}));
  const normalizeLocation=(value:string)=>value.toLowerCase().replace(/[^a-z0-9]/g,"").replace(/district$/,"");
  const matchingCities=cities.filter(city=>pinDistrict&&pinState&&normalizeLocation(city.district_name)===normalizeLocation(pinDistrict)&&normalizeStateName(city.state_name)===normalizeStateName(pinState));
  const lookupDistributorPin=async()=>{
    if(!/^\d{6}$/.test(form.pincode)){setPinStatus("Enter a valid 6-digit PIN code.");setPinDistrict("");setPinState("");return;}
    setCheckingPin(true);setPinStatus("Checking PIN code…");setPinDistrict("");setPinState("");field("cityId","");field("cityName","");
    try{
      const result=await lookupPostalPincode(form.pincode);
      setPinDistrict(result.districtName);setPinState(result.stateName);
      setPinStatus("PIN verified. "+result.districtName+", "+result.stateName+". Enter the business city / town below. If a verified city is available, you can select it instead.");
    }catch(error){setPinStatus(error instanceof Error?error.message:"PIN lookup failed. Please retry.");}
    finally{setCheckingPin(false);}
  };
  const load=async()=>{
    setLoading(true);setError("");
    try{const [accounts,imports,locations,featured]=await Promise.all([fetchAdminDistributors(session),fetchAdminDistributorImportRows(session),fetchAdminDistributorLocations(session),fetchAdminSponsorships(session)]);
      setRows(accounts||[]);setStagedRows(imports||[]);setCities(locations||[]);setSponsorships(featured||[]);
    }catch(e){setError(e instanceof Error?e.message:"Could not load distributor records.");}
    finally{setLoading(false);}
  };
  useEffect(()=>{load();},[session]);
  const filtered=rows.filter(row=>{
    const text=[row.legal_business_name,row.contact_person,row.login_email,row.contact_mobile,row.business_city_name,row.business_district_name,row.business_state_name,row.gstin,row.drug_license_number].filter(Boolean).join(" ").toLowerCase();
    return text.includes(query.toLowerCase())&&(!statusFilter||row.account_status===statusFilter);
  });
  const filteredImports=stagedRows.filter(row=>[row.distributor_name,row.source_email,row.source_mobile,row.source_city,row.source_district,row.source_state,row.source_pincode].filter(Boolean).join(" ").toLowerCase().includes(query.toLowerCase()));
  const visibleImportedRows=filteredImports.filter(row=>!row.linked_account_id);
  const openCreate=()=>{
    setEditingId("");setStagedEditingId("");setForm(blank());setPinDistrict("");setPinState("");setPinStatus("");setError("");setShowForm(true);
  };
  const openImportedEdit=(row:any)=>{
    const raw=row.raw_record||{};
    setEditingId("");setStagedEditingId(row.id);
    setForm({business:row.distributor_name||"",contact:raw.contact_person||"",email:row.source_email||"",mobile:row.source_mobile||"",whatsapp:raw.whatsapp||"",gstin:raw.gstin||"",drugLicence:raw.drug_license_number||raw.drugLicence||"",address:raw.address||"",pincode:String(row.source_pincode||""),cityId:"",cityName:row.source_city||""});
    setPinDistrict(row.source_district||"");setPinState(row.source_state||"");setPinStatus("Imported record editor. Complete missing details and save; this does not approve the distributor or issue login access.");setError("");setShowForm(true);
  };
  const openEdit=(row:any)=>{
    setEditingId(row.id);
    setForm({business:row.legal_business_name||"",contact:row.contact_person||"",email:row.login_email||"",mobile:row.contact_mobile||"",whatsapp:row.public_whatsapp||"",gstin:row.gstin||"",drugLicence:row.drug_license_number||"",address:row.business_address||"",pincode:String(row.business_pincode||""),cityId:row.city_id||"",cityName:row.business_city_name||""});
    setPinDistrict(row.business_district_name||"");setPinState(row.business_state_name||"");setPinStatus(row.city_id?"Existing verified city loaded.":"Existing city name loaded; central city verification is pending.");setError("");setShowForm(true);
  };
  const save=async()=>{
    const city=matchingCities.find(item=>item.id===form.cityId);
    if(stagedEditingId){
      setSaving(true);setError("");
      const raw=(stagedRows.find(row=>row.id===stagedEditingId)?.raw_record)||{};
      const updatedRaw={...raw,distributor_name:form.business.trim(),legal_name:form.business.trim(),contact_person:form.contact.trim(),email:form.email.trim(),mobile:form.mobile.trim(),whatsapp:form.whatsapp.trim(),gstin:form.gstin.trim(),drug_license_number:form.drugLicence.trim(),address:form.address.trim(),pincode:form.pincode.trim(),city:form.cityName.trim(),district:pinDistrict.trim(),state:pinState.trim()};
      const missing:string[]=[];
      if(!form.contact.trim())missing.push("contact_person");
      if(!form.email.trim())missing.push("email");
      if(form.mobile.replace(/\D/g,"").length<10)missing.push("mobile");
      if(!form.address.trim())missing.push("address");
      if(!/^\d{6}$/.test(form.pincode.trim()))missing.push("pincode");
      if(!form.cityName.trim())missing.push("city");
      if(!pinDistrict.trim())missing.push("district");
      if(!pinState.trim())missing.push("state");
      try{
        await updateAdminDistributorImportRow(session,stagedEditingId,{
          distributor_name:form.business.trim(),source_email:form.email.trim().toLowerCase()||null,source_mobile:form.mobile.trim()||null,
          source_city:form.cityName.trim()||null,source_district:pinDistrict.trim()||null,source_state:pinState.trim()||null,
          source_pincode:form.pincode.trim()||null,raw_record:updatedRaw,missing_required_fields:missing
        });
        setForm(blank());setShowForm(false);setStagedEditingId("");await load();
        onNotice("Imported distributor details saved. The record remains pending until its account details are completed and reviewed.");
      }catch(e){setError(e instanceof Error?e.message:"Could not save imported distributor details.");}
      finally{setSaving(false);}
      return;
    }
    if(!form.business.trim()||!form.contact.trim()||!form.email.trim()||form.mobile.replace(/\D/g,"").length<10||!form.address.trim()||!/^\d{6}$/.test(form.pincode)||!pinDistrict||!pinState||!(city||form.cityName.trim())){
      setError("Complete the required business and contact fields, verify the 6-digit PIN, and select a verified city in the returned district.");
      return;
    }
    setSaving(true);setError("");
    const account={
      legal_business_name:form.business.trim(),contact_person:form.contact.trim(),login_email:form.email.trim().toLowerCase(),
      contact_mobile:form.mobile.trim(),gstin:form.gstin.trim()||null,drug_license_number:form.drugLicence.trim()||null,
      business_address:form.address.trim(),business_pincode:form.pincode,city_id:city?.id||null,district_id:city?.district_id||null,state_id:city?.state_id||null,
      business_city_name:city?.name||form.cityName.trim(),business_district_name:pinDistrict,business_state_name:pinState,
    };
    const profile={
      display_name:form.business.trim(),public_phone:form.mobile.trim(),public_whatsapp:form.whatsapp.trim()||form.mobile.trim(),
      public_email:form.email.trim().toLowerCase(),public_address:form.address.trim(),
      city_name:city?.name||form.cityName.trim(),district_name:pinDistrict,state_name:pinState
    };
    try{
      if(editingId)await updateAdminDistributor(session,editingId,account,profile);
      else await createAdminDistributor(session,{...account,account_status:"pending",created_by:session.user.id},profile);
      setForm(blank());setShowForm(false);setEditingId("");setStagedEditingId("");await load();
      onNotice(editingId?"Distributor business and public contact details updated.":"Distributor profile created. Login access has not been issued; the login invitation process is separate.");
    }catch(e){setError(e instanceof Error?e.message:"Could not save the distributor profile.");}
    finally{setSaving(false);}
  };
  const promoteImportedRow=async(row:any)=>{
    const raw=row.raw_record||{};
    const business=String(row.distributor_name||"").trim();
    const contact=String(raw.contact_person||"").trim();
    const email=String(row.source_email||"").trim().toLowerCase();
    const mobile=String(row.source_mobile||"").trim();
    const address=String(raw.address||"").trim();
    const pincode=String(row.source_pincode||"").trim();
    const city=String(row.source_city||"").trim();
    const district=String(row.source_district||"").trim();
    const state=String(row.source_state||"").trim();
    const missing=(!business?["business name"]:[]).concat(!contact?["contact person"]:[]).concat(!email?["email"]:[]).concat(mobile.replace(/\D/g,"").length<10?["mobile"]:[]).concat(!address?["business address"]:[]).concat(!/^\d{6}$/.test(pincode)?["6-digit PIN"]:[]).concat(!city?["city"]:[]).concat(!district?["district"]:[]).concat(!state?["state"]:[]);
    if(missing.length){setError("Cannot create the distributor account yet. Complete: "+missing.join(", ")+".");return;}
    const duplicate=rows.find(item=>String(item.login_email||"").trim().toLowerCase()===email);
    if(duplicate){setError("A distributor account already uses this login email. Link the existing account or use a distinct login email. Shared mobile numbers are allowed for multiple companies.");return;}
    setSaving(true);setError("");
    try{
      const account=await createAdminDistributor(session,{
        legal_business_name:business,contact_person:contact,login_email:email,contact_mobile:mobile,
        gstin:String(raw.gstin||"").trim()||null,drug_license_number:String(raw.drug_license_number||"").trim()||null,
        business_address:address,business_pincode:pincode,city_id:null,district_id:null,state_id:null,
        business_city_name:city,business_district_name:district,business_state_name:state,
        account_status:"pending",created_by:session.user.id
      },{
        display_name:business,public_phone:mobile,public_whatsapp:String(raw.whatsapp||mobile).trim(),
        public_email:email,public_address:address,city_name:city,district_name:district,state_name:state,
        public_listing_enabled:true
      });
      await updateAdminDistributorImportRow(session,row.id,{linked_account_id:account.id,import_status:"linked_to_account"});
      await load();
      onNotice(business+" is now a pending distributor account. Open Distributor registrations to review and approve it; login access remains separate.");
    }catch(e){setError(e instanceof Error?e.message:"Could not create a distributor account from this imported record.");}
    finally{setSaving(false);}
  };
  const approvePendingAccount=async(row:any)=>{
    setSaving(true);setError("");
    try{await reviewAdminItem(session,"applications",row.id,"approved","Business details reviewed and approved by administrator.");await load();onNotice(row.legal_business_name+" account approved. Login invitation can now be sent separately.");}
    catch(e){setError(e instanceof Error?e.message:"Could not approve this distributor account.");}
    finally{setSaving(false);}
  };
  const sendInvitation=async(row:any)=>{
    if(row.account_status!=="approved"){setError("Approve this distributor account before sending login access.");return;}
    if(!row.login_email){setError("Add a registered account email before sending an invitation.");return;}
    setInvitingId(row.id);setError("");
    try{
      const result=await inviteAdminDistributor(session,row.id);
      onNotice("Login invitation sent to "+result.email+". The distributor can open the email link and create their own password.");
      await load();
    }catch(e){setError(e instanceof Error?e.message:"Could not send the login invitation.");}
    finally{setInvitingId("");}
  };
  const toggleInviteSelection=(accountId:string,checked:boolean)=>setSelectedInviteIds(old=>checked?[...new Set([...old,accountId])]:old.filter(id=>id!==accountId));
  const eligibleInviteRows=filtered.filter(row=>row.account_status==="approved"&&row.login_email&&row.login_status==="not_invited");
  const bulkInvite=async()=>{
    const targets=filtered.filter(row=>selectedInviteIds.includes(row.id)&&row.account_status==="approved"&&row.login_email&&row.login_status==="not_invited");
    if(!targets.length){setError("Select approved distributors with an email address that have not been invited.");return;}
    setBulkInviting(true);setError("");
    let sent=0;const failed:string[]=[];
    for(const row of targets){
      try{await inviteAdminDistributor(session,row.id);sent++;}
      catch(e){failed.push(row.legal_business_name+": "+(e instanceof Error?e.message:"Invitation failed"));}
    }
    setSelectedInviteIds([]);await load();setBulkInviting(false);
    onNotice(sent+" invitation"+(sent===1?"":"s")+" sent successfully"+(failed.length?"; "+failed.length+" failed. See the error details below.":"."));
    if(failed.length)setError(failed.join(" | "));
  };
  const remove=async(row:any)=>{
    const ok=window.confirm("Permanently delete "+row.legal_business_name+"? Its distributor profile, membership links, applications and distributorship claims will be deleted. Audit and import history will be retained without the distributor link. This does not delete any separate Supabase login user.");
    if(!ok)return;
    setDeletingId(row.id);setError("");
    try{await deleteAdminDistributor(session,row.id);await load();onNotice("Distributor record deleted. Historical audit and import records were retained.");}
    catch(e){setError(e instanceof Error?e.message:"Could not delete this distributor.");}
    finally{setDeletingId("");}
  };
  return <><div className="page-intro"><p className="eyebrow">DISTRIBUTOR DIRECTORY</p><h2>All distributors</h2><p className="muted">Create and manage distributor business profiles. Send a secure login invitation only after the business account is approved; the distributor creates their own password.</p></div>
    <div className="product-admin-toolbar"><div className="product-admin-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search business, contact, mobile, email or city…"/></div><button className="primary-button" onClick={()=>showForm?setShowForm(false):openCreate()}><Plus size={16}/>{showForm?"Close form":"Add distributor"}</button></div>
    {selectedProfileId&&<Distributor360Panel session={session} accountId={selectedProfileId} onClose={()=>setSelectedProfileId("")} onEdit={()=>{const row=rows.find(item=>item.id===selectedProfileId);setSelectedProfileId("");if(row)openEdit(row);}}/>}
    {showForm&&<div className="product-form-section distributor-create-card"><div className="section-heading"><div><h3>{stagedEditingId?"Complete imported distributor record":editingId?"Edit distributor profile":"Create distributor profile"}</h3><p>{stagedEditingId?"Enter the details you have now. You can leave unavailable information blank and save; the distributor can complete their profile after securely linking their login. This record stays pending and is not publicly listed.":editingId?"Update business details. Account status can only be changed through the dedicated review workflow; login access is separate.":"Create a pending distributor record. It will not be publicly listed or receive login access until reviewed and approved."}</p></div></div>
      <div className="product-form-grid">
        <label>Business / legal name *<input value={form.business} onChange={e=>field("business",e.target.value)} placeholder="Distributor business name"/></label>
        <label>Contact person *<input value={form.contact} onChange={e=>field("contact",e.target.value)} placeholder="Full name"/></label>
        <label>Account email *<input type="email" value={form.email} onChange={e=>field("email",e.target.value)} placeholder="name@business.com"/></label>
        <label>Mobile number *<input value={form.mobile} onChange={e=>field("mobile",e.target.value)} placeholder="10-digit mobile"/></label>
        <label>WhatsApp number<input value={form.whatsapp} onChange={e=>field("whatsapp",e.target.value)} placeholder="If different from mobile"/></label>
        <label>GST number<input value={form.gstin} maxLength={15} autoCapitalize="characters" onChange={e=>field("gstin",e.target.value.replace(/\s/g,"").toUpperCase())} placeholder="15-character GSTIN (optional)"/></label>
        <label>Drug licence number<input value={form.drugLicence} onChange={e=>field("drugLicence",e.target.value)} placeholder="Drug licence (optional)"/></label>
        <label>6-digit PIN code *<input inputMode="numeric" value={form.pincode} maxLength={6} onChange={e=>{field("pincode",e.target.value.replace(/\D/g,"").slice(0,6));setPinDistrict("");setPinState("");setPinStatus("");field("cityId","");field("cityName","");}} placeholder="Enter business PIN code"/></label>
        <label className="pin-lookup-label"><span>&nbsp;</span><button type="button" className="outline-button" disabled={checkingPin||form.pincode.length!==6} onClick={lookupDistributorPin}>{checkingPin?"Checking…":"Check PIN code"}</button></label>
        <label>City / town *{matchingCities.length>0?<select value={form.cityId} onChange={e=>{field("cityId",e.target.value);const chosen=matchingCities.find(city=>city.id===e.target.value);if(chosen)field("cityName",chosen.name);}}><option value="">Select verified city / town (optional)</option>{matchingCities.map(city=><option key={city.id} value={city.id}>{city.name}</option>)}</select>:null}<input value={form.cityName} onChange={e=>{field("cityName",e.target.value);field("cityId","");}} placeholder={pinDistrict?"Enter city / town name":"Verify PIN first"} disabled={!pinDistrict||!pinState}/></label>
        <label>District<input value={pinDistrict} readOnly placeholder="Filled after PIN lookup"/></label>
        <label>State<input value={pinState} readOnly placeholder="Filled after PIN lookup"/></label>
        {pinStatus&&<div className="pin-status">{pinStatus}</div>}
        <label className="wide-field">Business address *<textarea value={form.address} onChange={e=>field("address",e.target.value)} rows={2} placeholder="Registered business address"/></label>
      </div><div className="portal-actions"><button className="outline-button" onClick={()=>setShowForm(false)}>Cancel</button><button className="primary-button" disabled={saving} onClick={save}>{saving?"Saving…":stagedEditingId?"Save imported details":editingId?"Save distributor changes":"Create pending distributor"}</button></div>
    </div>}
    <div className="product-admin-filters"><label>Status<select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="">All statuses</option><option value="approved">Approved</option><option value="pending">Pending</option><option value="rejected">Rejected</option><option value="suspended">Suspended</option></select></label>{filtered.some(row=>row.account_status==="approved")&&<label>Sponsor until<input type="date" min={new Date().toISOString().slice(0,10)} value={sponsorshipEndDate} onChange={e=>setSponsorshipEndDate(e.target.value)}/></label>}<button className="outline-button" onClick={load}><RefreshCw size={14}/> Refresh</button><span className="muted">{filtered.length+visibleImportedRows.length} records · {filtered.length} accounts · {visibleImportedRows.length} imported</span></div>
    {selectedInviteIds.length>0&&<div className="product-admin-filters" style={{justifyContent:"space-between",alignItems:"center"}}><span>{selectedInviteIds.length} distributor{selectedInviteIds.length===1?"":"s"} selected</span><div className="directory-entity-actions"><button className="outline-button" onClick={()=>setSelectedInviteIds([])} disabled={bulkInviting}>Clear selection</button><button className="primary-button" onClick={bulkInvite} disabled={bulkInviting}>{bulkInviting?"Sending invitations…":"Send "+selectedInviteIds.length+" invitations"}</button></div></div>}
    {error&&<div className="distributor-directory-error">{error}</div>}
    {loading?<div className="distributor-directory-loading">Loading distributor records…</div>:filtered.length+visibleImportedRows.length===0?<div className="distributor-directory-empty"><Users/><h3>No distributors found</h3><p>Try a different search or create a new distributor profile.</p></div>:<div className="csv-table-wrap"><table className="distributor-directory-table"><thead><tr><th><input aria-label="Select all eligible distributors" type="checkbox" checked={eligibleInviteRows.length>0&&eligibleInviteRows.every(row=>selectedInviteIds.includes(row.id))} onChange={e=>setSelectedInviteIds(e.target.checked?Array.from(new Set([...selectedInviteIds,...eligibleInviteRows.map(row=>row.id)])):selectedInviteIds.filter(id=>!eligibleInviteRows.some(row=>row.id===id)))} /></th><th>Business</th><th>Contact</th><th>Location</th><th>Account status</th><th>Login invitation</th><th>Actions</th></tr></thead><tbody>{filtered.map(row=><tr key={row.id}><td>{row.account_status==="approved"&&row.login_email&&row.login_status==="not_invited"?<input aria-label={"Select "+row.legal_business_name+" for invitation"} type="checkbox" checked={selectedInviteIds.includes(row.id)} disabled={bulkInviting} onChange={e=>toggleInviteSelection(row.id,e.target.checked)} />:<span className="muted">—</span>}</td><td><b>{row.legal_business_name}</b><small>{row.login_email}</small><small>{row.gstin||"GST not added"} · {row.drug_license_number||"Licence not added"}</small></td><td>{row.contact_person}<small>{row.contact_mobile}</small><small>WhatsApp: {row.public_whatsapp||row.contact_mobile}</small></td><td>{row.business_city_name||"—"}<small>{[row.business_district_name,row.business_state_name,row.business_pincode].filter(Boolean).join(", ")}</small></td><td><span className={"status-pill "+row.account_status}>{row.account_status==="approved"?"Approved":row.account_status==="pending"?"Pending":row.account_status}</span></td><td><div className="distributor-login-state"><span className={"status-pill "+(row.login_status==="active"?"approved":row.login_status==="invited"?"pending":"")}>{row.login_status==="active"?"Login active":row.login_status==="invited"?"Invitation sent":"Not invited"}</span>{row.login_status==="not_invited"&&!row.login_email&&<small>Email required</small>}</div></td><td><div className="distributor-actions-cell">{row.account_status==="approved"?<><button className="primary-button distributor-360-button" onClick={()=>setSelectedProfileId(row.id)}><Eye size={14}/> Distributor 360</button><div className="distributor-action-secondary"><button className="outline-button" onClick={()=>openEdit(row)}><Pencil size={14}/> Edit</button>{row.login_status==="not_invited"&&row.login_email?<button className="outline-button" disabled={invitingId===row.id} onClick={()=>sendInvitation(row)}><Send size={14}/>{invitingId===row.id?"Sending…":"Send invitation"}</button>:row.login_status==="invited"?<span className="row-action-note">Invitation sent</span>:row.login_status==="active"?<span className="row-action-note">Account connected</span>:null}<details className="distributor-more-actions"><summary>More</summary><div className="distributor-more-menu"><button className="outline-button" disabled={saving} onClick={async()=>{setSaving(true);setError("");try{const active=sponsorships.some((item:any)=>item.account_id===row.id&&item.placement==="directory");await setDistributorSponsorship(session,row.id,!active,"directory",active?null:(sponsorshipEndDate?new Date(sponsorshipEndDate+"T23:59:59").toISOString():null));await load();onNotice(active?"Sponsored placement removed.":"Distributor marked as Sponsored. This label is separate from verification.");}catch(e){setError(e instanceof Error?e.message:"Could not update sponsored placement.");}finally{setSaving(false);}}}>{sponsorships.some((item:any)=>item.account_id===row.id&&item.placement==="directory")?"Remove sponsorship":"Add sponsorship"}</button><button className="danger-button" disabled={deletingId===row.id} onClick={()=>remove(row)}><Trash2 size={14}/>{deletingId===row.id?"Deleting…":"Delete account"}</button></div></details></div></>:<div className="directory-entity-actions"><button className="outline-button" onClick={()=>openEdit(row)}><Pencil size={14}/> Complete details</button>{row.account_status==="pending"&&<button className="primary-button" disabled={saving} onClick={()=>approvePendingAccount(row)}>{saving?"Saving…":"Approve account"}</button>}</div>}</div></td></tr>)}
{visibleImportedRows.map(row=>{const raw=row.raw_record||{};const missing=(Array.isArray(row.missing_required_fields)?row.missing_required_fields:[]).filter((key:string)=>!(key==="legal_name"&&String(row.distributor_name||"").trim()));return <tr key={"import-"+row.id}><td><span className="muted">—</span></td><td><b>{row.distributor_name}</b><small>{row.source_email||"Email not supplied"}</small><small>{row.source_mobile||"Mobile not supplied"}</small></td><td>{raw.contact_person||"Contact details incomplete"}<small>{row.source_mobile||"Mobile not supplied"}</small></td><td>{[row.source_city,row.source_district,row.source_state].filter(Boolean).join(", ")||"Location incomplete"}<small>{row.source_pincode||"PIN not supplied"}</small></td><td><span className="status-pill pending">Imported · pending completion</span><small>{missing.length? "Needs details: "+missing.map((key:string)=>({legal_name:"Business name",contact_person:"Contact person",email:"Email",mobile:"Mobile",address:"Business address",pincode:"PIN code",city:"City",district:"District",state:"State"} as Record<string,string>)[key]||key.replace(/_/g," ")).join(", "):"Details ready for review"}</small>{row.duplicate_mobile_flag&&<small className="muted">Shared mobile number detected — admin review only; does not block account creation or approval.</small>}</td><td><span className="status-pill">Not linked</span></td><td><div className="directory-entity-actions"><button className="outline-button" onClick={()=>openImportedEdit(row)}><Pencil size={14}/> Edit details</button>{missing.length===0&&<button className="primary-button" disabled={saving} onClick={()=>promoteImportedRow(row)}>{saving?"Creating…":"Create account"}</button>}</div></td></tr>;})}</tbody></table></div>}
  </>;
}


function Distributor360Panel({session,accountId,onClose,onEdit}:{session:AuthSession;accountId:string;onClose:()=>void;onEdit:()=>void}) {
  const [data,setData]=useState<any>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [tab,setTab]=useState("Overview");
  const [documentFile,setDocumentFile]=useState<File|null>(null);
  const [documentType,setDocumentType]=useState<"gst_certificate"|"drug_licence"|"other">("gst_certificate");
  const [documentLabel,setDocumentLabel]=useState("");
  const [documentNumber,setDocumentNumber]=useState("");
  const [documentExpiry,setDocumentExpiry]=useState("");
  const [documentBusy,setDocumentBusy]=useState(false);
  const [reviewDocumentId,setReviewDocumentId]=useState("");
  const [reviewDocumentStatus,setReviewDocumentStatus]=useState<"pending"|"verified"|"rejected"|"expired">("verified");
  const [reviewDocumentNote,setReviewDocumentNote]=useState("");
  const [reviewDocumentExpiry,setReviewDocumentExpiry]=useState("");
  const [catalogueRows,setCatalogueRows]=useState<any[]>([]);
  const [catalogueFile,setCatalogueFile]=useState<File|null>(null);
  const [cataloguePreview,setCataloguePreview]=useState<any[]>([]);
  const [catalogueBusy,setCatalogueBusy]=useState(false);
  const [catalogueMatchingBusy,setCatalogueMatchingBusy]=useState(false);
  const [catalogueMessage,setCatalogueMessage]=useState("");
  const [catalogueIssues,setCatalogueIssues]=useState<any[]>([]);
  const [catalogueCompanyResults,setCatalogueCompanyResults]=useState<Record<number,any[]>>({});
  const [catalogueProposalBusy,setCatalogueProposalBusy]=useState(false);
  const [bulkStockFile,setBulkStockFile]=useState<File|null>(null);
  const [bulkStockRows,setBulkStockRows]=useState<any[]>([]);
  const [bulkStockBusy,setBulkStockBusy]=useState(false);
  const [bulkStockMessage,setBulkStockMessage]=useState("");
  const [bulkStockFilter,setBulkStockFilter]=useState("");
  const [bulkStockPage,setBulkStockPage]=useState(0);
  const [bulkStockSelectedOnly,setBulkStockSelectedOnly]=useState(false);
    const [adminServiceDistrict,setAdminServiceDistrict]=useState("");
   const [adminServiceDistricts,setAdminServiceDistricts]=useState<Array<{district_name:string;state_name:string;pincode_count:number}>>([]);
   const [adminServicePinBusy,setAdminServicePinBusy]=useState(false);
   const [adminServicePinMessage,setAdminServicePinMessage]=useState("");


  const tabs=["Overview","Business & Contact","Documents & Verification","Distributorships","Products","Service Areas","Activity & Analytics","Communication History","Account & Security","Admin Audit History"];
  const load=async()=>{setLoading(true);setError("");try{const [profile,catalogue]=await Promise.all([fetchAdminDistributor360(session,accountId),fetchAdminDistributorCatalogue(session,accountId)]);setData(profile);setCatalogueRows(catalogue);}catch(e){setError(e instanceof Error?e.message:"Could not load the distributor's full profile.");}finally{setLoading(false);}};
  useEffect(()=>{load();},[session,accountId]);
  useEffect(()=>{fetchVerifiedServiceAreaDistricts(session).then(rows=>setAdminServiceDistricts(rows)).catch(()=>setAdminServiceDistricts([]));},[session]);
  const date=(value:any)=>value?new Date(value).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"}):"—";
  const field=(label:string,value:any)=><div className="d360-field"><small>{label}</small><strong>{value===null||value===undefined||value===""?"Not provided":String(value)}</strong></div>;
  const claims=data?.claims||[];
  const events=data?.analyticsEvents||[];
  const counts=events.reduce((acc:any,event:any)=>{acc[event.event_type]=(acc[event.event_type]||0)+1;return acc;},{});
  const uploadDocument=async()=>{
    if(!documentFile)return;
    setDocumentBusy(true);
    try{
      await uploadAdminDistributorDocument(session,accountId,documentFile,{documentType,documentLabel,documentNumber,expiresOn:documentExpiry});
      setDocumentFile(null);setDocumentLabel("");setDocumentNumber("");setDocumentExpiry("");
      await load();
    }catch(e){setError(e instanceof Error?e.message:"Document upload failed.");}
    finally{setDocumentBusy(false);}
  };
  const openDocument=async(row:any)=>{
    try{const url=await createAdminDistributorDocumentUrl(session,row.id);window.open(url,"_blank","noopener,noreferrer");}
    catch(e){setError(e instanceof Error?e.message:"Could not open the private document.");}
  };
  const beginDocumentReview=(row:any)=>{
    setReviewDocumentId(row.id);setReviewDocumentStatus(row.verification_status||"pending");
    setReviewDocumentNote(row.review_note||"");setReviewDocumentExpiry(row.expires_on||"");
  };
  const saveDocumentReview=async()=>{
    if(!reviewDocumentId)return;
    setDocumentBusy(true);
    try{
      await reviewAdminDistributorDocument(session,reviewDocumentId,reviewDocumentStatus,reviewDocumentNote,reviewDocumentExpiry);
      setReviewDocumentId("");await load();
    }catch(e){setError(e instanceof Error?e.message:"Could not save document verification.");}
    finally{setDocumentBusy(false);}
  };
  const expiringDocuments=(data?.documents||[]).filter((row:any)=>row.expires_on&&new Date(row.expires_on+"T23:59:59")>=new Date()&&new Date(row.expires_on+"T23:59:59")<=new Date(Date.now()+30*86400000)&&row.verification_status==="verified");
  const approvedClaims=claims.filter((row:any)=>row.status==="approved");
  const pendingClaims=claims.filter((row:any)=>row.status==="pending");
  const productClaims=claims.filter((row:any)=>row.scope==="product");
  const sponsorships=data?.sponsorships||[];
  const account=data?.account;
  const profile=data?.profile;
  return <section className="d360-panel">
    <div className="d360-header"><div><p className="eyebrow">DISTRIBUTOR 360° MANAGEMENT</p><h2>{account?.legal_business_name||"Distributor profile"}</h2><p className="muted">{account?.business_city_name||"—"}, {account?.business_district_name||"—"}, {account?.business_state_name||"—"} · {account?.login_email||""}</p></div><div className="d360-header-actions"><button className="outline-button" onClick={load}><RefreshCw size={14}/> Refresh profile</button><button className="primary-button" onClick={onEdit}><Pencil size={14}/> Edit business</button><button className="outline-button" onClick={onClose}><X size={15}/> Close</button></div></div>
    {loading?<div className="distributor-directory-loading">Loading complete distributor record…</div>:error?<div className="distributor-directory-error">{error}</div>:!account?<div className="distributor-directory-empty">Distributor account not found or access is unavailable.</div>:<>
      <div className="d360-summary"><span className={"status-pill "+account.account_status}>{account.account_status}</span><span>{approvedClaims.length} approved distributorships</span><span>{pendingClaims.length} pending claims</span><span>{(data.serviceAreas||[]).length} service areas</span><span>{events.length} activity events (30 days)</span>{sponsorships.length>0&&<span className="public-sponsored-label">Sponsored</span>}</div>
      <nav className="d360-tabs" aria-label="Distributor profile sections">{tabs.map(item=><button key={item} className={tab===item?"active":""} onClick={()=>setTab(item)}>{item}</button>)}</nav>
      {tab==="Overview"&&<div className="d360-content">
        <div className="d360-metrics"><article><small>Approved distributorships</small><strong>{approvedClaims.length}</strong></article><article><small>Pending claims</small><strong>{pendingClaims.length}</strong></article><article><small>Delivery service areas</small><strong>{(data.serviceAreas||[]).length}</strong></article><article><small>Portal activity · 30 days</small><strong>{events.length}</strong></article><article><small>Verified documents expiring · 30 days</small><strong>{expiringDocuments.length}</strong></article></div>{expiringDocuments.length>0&&<div className="d360-notice"><strong>Renewal attention required.</strong><p>{expiringDocuments.length} verified document(s) expire within the next 30 days. Open Documents & Verification to review the expiry dates.</p></div>}
        <div className="d360-card"><h3>Account snapshot</h3>{account.documents_pending&&account.documents_due_at&&new Date(account.documents_due_at+"T00:00:00")<new Date(new Date().toDateString())&&<div className="d360-notice"><strong>Document deadline passed — administrator follow-up required.</strong><p>The GST certificate and/or drug licence remains pending after the recorded due date of {date(account.documents_due_at)}. Contact the distributor and review the account's document status.</p></div>}<div className="d360-grid">{field("Account status",account.account_status)}{field("Document follow-up",account.documents_pending?(account.documents_due_at?"Pending — due "+date(account.documents_due_at):"Pending — deadline not recorded"):"Complete / not pending")}{field("Registered",date(account.created_at))}{field("Last updated",date(account.updated_at))}{field("Account reviewed",date(account.reviewed_at))}{field("Review note",account.review_note)}{field("Public listing",profile?.public_listing_enabled?"Enabled":"Disabled / not enabled")}{field("Website",profile?.website_url)}{field("Sponsorship",sponsorships.length?sponsorships.map((x:any)=>x.placement).join(", "):"Not sponsored")}</div></div>
        <div className="d360-card"><h3>Latest distributorship activity</h3>{claims.length?claims.slice(0,6).map((row:any)=><article className="d360-list-row" key={row.id}><div><strong>{row.requested_name}</strong><small>{row.scope} · {row.company_name||row.requested_parent_name||"Company not linked"}</small></div><span className={"status-pill "+row.status}>{row.status}</span></article>):<p className="muted">No distributorship claims have been submitted.</p>}</div>
      </div>}
      {tab==="Business & Contact"&&<div className="d360-content"><div className="d360-card"><h3>Registered business details</h3><div className="d360-grid">{field("Legal business name",account.legal_business_name)}{field("Contact person",account.contact_person)}{field("Login email",account.login_email)}{field("Mobile",account.contact_mobile)}{field("GSTIN",account.gstin)}{field("Drug licence number",account.drug_license_number)}{field("Registered address",account.business_address)}{field("PIN code",account.business_pincode)}{field("City",account.business_city_name)}{field("District",account.business_district_name)}{field("State",account.business_state_name)}</div></div><div className="d360-card"><h3>Public directory profile</h3><div className="d360-grid">{field("Display name",profile?.display_name)}{field("Public phone",profile?.public_phone)}{field("WhatsApp",profile?.public_whatsapp)}{field("Public email",profile?.public_email)}{field("Public address",profile?.public_address)}{field("Website",profile?.website_url)}{field("Public listing",profile?.public_listing_enabled?"Enabled":"Disabled")}{field("Business description",profile?.business_description)}</div></div></div>}
      {tab==="Documents & Verification"&&<div className="d360-content">
        <div className="d360-card"><h3>Identity and compliance details</h3><div className="d360-grid">{field("GSTIN recorded",account.gstin)}{field("Drug licence number recorded",account.drug_license_number)}{field("Account review status",account.account_status)}{field("Account reviewed on",date(account.reviewed_at))}{field("Account review note",account.review_note)}</div></div>
        <div className="d360-card"><h3>Upload compliance document</h3><p className="muted">Private storage · PDF, JPG, PNG or WebP · Maximum 10 MB. Only authorised administrators can view or verify these files.</p>
          <div className="d360-upload-grid">
            <label>Document type<select value={documentType} onChange={e=>setDocumentType(e.target.value as any)}><option value="gst_certificate">GST certificate</option><option value="drug_licence">Drug licence</option><option value="other">Other supporting document</option></select></label>
            <label>Document label<input value={documentLabel} onChange={e=>setDocumentLabel(e.target.value)} placeholder="e.g. Gujarat wholesale licence"/></label>
            <label>Document / licence number<input value={documentNumber} onChange={e=>setDocumentNumber(e.target.value)} placeholder="Optional reference number"/></label>
            <label>Expiry date<input type="date" value={documentExpiry} onChange={e=>setDocumentExpiry(e.target.value)}/></label>
            <label className="d360-file-label">Choose file<input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" onChange={e=>setDocumentFile(e.target.files?.[0]||null)}/></label>
          </div>
          {documentFile&&<p className="muted">Selected: {documentFile.name} · {(documentFile.size/1024/1024).toFixed(2)} MB</p>}
          <button className="primary-button" disabled={!documentFile||documentBusy} onClick={uploadDocument}>{documentBusy?"Uploading…":"Upload private document"}</button>
        </div>
        <div className="d360-card"><h3>Stored documents ({(data.documents||[]).length})</h3>{(data.documents||[]).length?(data.documents||[]).map((row:any)=>{
          const expired=row.expires_on&&new Date(row.expires_on+"T23:59:59")<new Date()&&row.verification_status==="verified";
          return <article className="d360-list-row" key={row.id}><div><strong>{row.document_label||row.original_filename}</strong><small>{row.document_type.replace(/_/g," ")} · {row.original_filename} · {(Number(row.file_size||0)/1024/1024).toFixed(2)} MB</small><small>{row.document_number?"Reference: "+row.document_number+" · ":""}Uploaded {date(row.uploaded_at)}{row.expires_on?" · Expires "+row.expires_on:""}</small>{row.review_note&&<small>Review note: {row.review_note}</small>}<div className="d360-doc-actions"><button className="outline-button" onClick={()=>openDocument(row)}><Eye size={13}/> View secure file</button><button className="outline-button" onClick={()=>beginDocumentReview(row)}><Pencil size={13}/> Review</button></div></div><span className={"status-pill "+(expired?"expired":row.verification_status)}>{expired?"expired":row.verification_status}</span></article>;
        }):<p className="muted">No compliance documents have been uploaded for this distributor.</p>}</div>
        {reviewDocumentId&&<div className="d360-card"><h3>Review document</h3><div className="d360-upload-grid"><label>Verification status<select value={reviewDocumentStatus} onChange={e=>setReviewDocumentStatus(e.target.value as any)}><option value="pending">Pending review</option><option value="verified">Verified</option><option value="rejected">Rejected</option><option value="expired">Expired</option></select></label><label>Expiry date<input type="date" value={reviewDocumentExpiry} onChange={e=>setReviewDocumentExpiry(e.target.value)}/></label><label className="d360-review-note">Review note<textarea rows={2} value={reviewDocumentNote} onChange={e=>setReviewDocumentNote(e.target.value)} placeholder="Record what was checked or why it was rejected"/></label></div><div className="portal-actions"><button className="outline-button" onClick={()=>setReviewDocumentId("")}>Cancel</button><button className="primary-button" disabled={documentBusy} onClick={saveDocumentReview}>{documentBusy?"Saving…":"Save verification decision"}</button></div></div>}
      </div>}
      {tab==="Distributorships"&&<div className="d360-content"><div className="d360-card"><h3>All distributorship claims ({claims.length})</h3>{claims.length?claims.map((row:any)=><article className="d360-list-row" key={row.id}><div><strong>{row.requested_name||row.product_name||row.brand_name||row.division_name||row.company_name||"Directory entry"}</strong><small>Master directory: {[row.company_name,row.division_name,row.brand_name,row.product_name].filter(Boolean).join(" · ")||"Not linked"}</small><small>Submitted hierarchy: {row.requested_parent_name||"Not supplied"}</small>{row.canonical_verification_status&&<small>Master verification: {row.canonical_verification_status}</small>}<small>Submitted {date(row.submitted_at)}{row.reviewed_at?" · Reviewed "+date(row.reviewed_at):""}</small>{row.review_note&&<small>Review note: {row.review_note}</small>}</div><span className={"status-pill "+row.status}>{row.status}</span></article>):<p className="muted">No claims found for this distributor.</p>}</div><div className="d360-card"><h3>Application history</h3>{(data.applications||[]).length?data.applications.map((row:any)=><article className="d360-list-row" key={row.id}><div><strong>Distributor account application</strong><small>Submitted {date(row.submitted_at)} · {row.reviewed_at?"Reviewed "+date(row.reviewed_at):"Awaiting review"}</small>{row.review_note&&<small>{row.review_note}</small>}</div><span className={"status-pill "+row.status}>{row.status}</span></article>):<p className="muted">No application history available.</p>}</div></div>}
      {tab==="Products"&&<div className="d360-content">
        <div className="d360-card">
          <div className="d360-card-heading"><div><h3>Distributor product catalogue ({catalogueRows.length})</h3><p className="muted">Product-first matching: Pharma Grid searches the product master independently of the CSV company. Select the correct existing product; its company name is always taken from the master directory. No product is created automatically.</p></div><button className="outline-button" onClick={()=>{const csv="product_name,company_name,strength,dosage_form,release_type,composition,product_variant,pack_size,mrp,scheme\n";const blob=new Blob([csv],{type:"text/csv;charset=utf-8"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="pharma-grid-distributor-products-template.csv";a.click();URL.revokeObjectURL(url);}}> <FileSpreadsheet size={14}/> Download CSV template</button></div>
 
         <div className="d360-card bulk-stock-import-card">
           <div className="d360-card-heading"><div><h3>Bulk Stock Match-Only Import</h3><p className="muted">For Vardhman-style Excel stock reports. This mode never creates a company or product. It links selected rows only to existing master products and stores the source stock quantity.</p></div></div>
           <div className="d360-upload-grid"><label>Upload Excel stock report (.xlsx)<input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={async e=>{const file=e.target.files?.[0]||null;setBulkStockFile(file);setBulkStockRows([]);setBulkStockMessage("");setBulkStockPage(0);if(!file)return;try{const rows=parseVardhmanStockWorkbook(await file.arrayBuffer());setBulkStockRows(rows);setBulkStockMessage("Read "+rows.length.toLocaleString("en-IN")+" product rows from "+file.name+". Review the source company headings, then search the master.");}catch(err){setBulkStockMessage(err instanceof Error?err.message:"Could not read this Excel file.");}}}/></label><div><small>{bulkStockFile?.name||"No Excel file selected"}</small><small>Reads first worksheet · columns A (company/product) and B (stock quantity)</small><small>Original Excel row number is retained for review.</small></div></div>
           {bulkStockRows.length>0&&<>
             <div className="product-admin-toolbar"><div className="product-admin-search"><Search size={16}/><input value={bulkStockFilter} onChange={e=>{setBulkStockFilter(e.target.value);setBulkStockPage(0);}} placeholder="Filter product or source company…"/></div><label className="catalogue-match-select"><input type="checkbox" checked={bulkStockSelectedOnly} onChange={e=>{setBulkStockSelectedOnly(e.target.checked);setBulkStockPage(0);}}/> Selected only</label></div>
             <div className="product-admin-filters"><span className="muted">{bulkStockRows.length.toLocaleString("en-IN")} source rows · {bulkStockRows.filter(r=>r.selected_product_id).length} matched · {bulkStockRows.filter(r=>r.selected).length} selected</span><div className="directory-entity-actions"><button className="outline-button" disabled={bulkStockBusy} onClick={()=>setBulkStockRows(old=>old.map(r=>({...r,selected:true})))}>Select all rows</button><button className="outline-button" disabled={bulkStockBusy} onClick={()=>setBulkStockRows(old=>old.map(r=>({...r,selected:false})))}>Deselect all</button><button className="primary-button" disabled={bulkStockBusy||bulkStockRows.length===0} onClick={async()=>{setBulkStockBusy(true);setBulkStockMessage("");try{const next=[...bulkStockRows];for(let start=0;start<next.length;start+=250){const chunk=next.slice(start,start+250).map(r=>({row_number:r.row_number,product_name:r.product_name,company_name:r.company_name}));const matches=await matchAdminDistributorCatalogueRows(session,chunk,true,(done,total)=>setBulkStockMessage("Matching existing master products: "+done.toLocaleString("en-IN")+" / "+total.toLocaleString("en-IN")+" rows…"));const byRow=new Map(matches.map((m:any)=>[Number(m.row_number),m]));for(let i=start;i<Math.min(start+250,next.length);i++){const found:any=byRow.get(Number(next[i].row_number));const candidates=found?.candidates||[];const exact=candidates.filter((x:any)=>normaliseCatalogueMatch(x.product_name)===normaliseCatalogueMatch(next[i].product_name));next[i]={...next[i],candidates,selected_product_id:exact.length===1?exact[0].product_id:"",selected_product_name:exact.length===1?exact[0].product_name:"",selected_company_name:exact.length===1?exact[0].company_name:"",match_state:candidates.length?"all_company_candidates":"no_master_candidate"};}}setBulkStockRows(next);setBulkStockMessage("Product-first search across all companies completed for "+next.length.toLocaleString("en-IN")+" rows. Master company is shown for each candidate; ambiguous matches require manual selection.");}catch(err){setBulkStockMessage(err instanceof Error?err.message:"Product master search failed.");}finally{setBulkStockBusy(false);}}}>{bulkStockBusy?"Searching…":"Search products across all companies"}</button></div></div>
             {(()=>{const filtered=bulkStockRows.filter(r=>(!bulkStockSelectedOnly||r.selected)&&(!bulkStockFilter||[r.product_name,r.source_company_heading].some(v=>String(v).toLowerCase().includes(bulkStockFilter.toLowerCase()))));const pageRows=filtered.slice(bulkStockPage*100,(bulkStockPage+1)*100);return <><div className="d360-table-wrap"><table className="data-table"><thead><tr><th>Select</th><th>Excel row</th><th>Source product / company</th><th>Stock qty</th><th>Existing master product</th><th>Master company</th><th>Match status / action</th></tr></thead><tbody>{pageRows.map((row:any)=>{const index=bulkStockRows.findIndex(x=>x.row_number===row.row_number);return <tr key={row.row_number}><td><input type="checkbox" checked={!!row.selected} onChange={e=>setBulkStockRows(old=>old.map((x:any,i:number)=>i===index?{...x,selected:e.target.checked}:x))}/></td><td>{row.row_number}</td><td><strong>{row.product_name}</strong><small>Source section: {row.source_company_heading}</small></td><td>{row.stock_quantity.toLocaleString("en-IN")}</td><td><select value={row.selected_product_id} onChange={e=>setBulkStockRows(old=>old.map((x:any,i:number)=>i===index?{...x,selected_product_id:e.target.value,selected_product_name:x.candidates.find((c:any)=>c.product_id===e.target.value)?.product_name||"",selected_company_name:x.candidates.find((c:any)=>c.product_id===e.target.value)?.company_name||"",selected:true}:x))}><option value="">Choose existing product…</option>{row.candidates.map((c:any)=><option key={c.product_id} value={c.product_id}>{[c.product_name,c.strength_text,c.dosage_form,c.release_type,c.company_name].filter(Boolean).join(" · ")}</option>)}</select></td><td>{row.selected_company_name||"—"}{row.selected_company_name&&normaliseCatalogueMatch(row.selected_company_name)!==normaliseCatalogueMatch(row.company_name)&&<small className="status-pill pending">Different company</small>}</td><td>{row.match_state==="all_company_candidates"?"Product-first results across all companies":row.match_state==="no_master_candidate"?"No published master candidate":"Not searched"}<div className="directory-entity-actions"><button className="outline-button" disabled={bulkStockBusy} onClick={async()=>{setBulkStockBusy(true);try{const matches=await matchAdminDistributorCatalogueRows(session,[{row_number:row.row_number,product_name:row.product_name,company_name:row.company_name}],true);const candidates=matches[0]?.candidates||[];const exact=candidates.filter((v:any)=>normaliseCatalogueMatch(v.product_name)===normaliseCatalogueMatch(row.product_name));setBulkStockRows(old=>old.map((x:any,i:number)=>i===index?{...x,candidates,match_state:"all_company_candidates",selected_product_id:exact.length===1?exact[0].product_id:"",selected_product_name:exact.length===1?exact[0].product_name:"",selected_company_name:exact.length===1?exact[0].company_name:""}:x));}catch(err){setBulkStockMessage(err instanceof Error?err.message:"Cross-company search failed.");}finally{setBulkStockBusy(false);}}}>Search all companies</button></div></td></tr>;})}</tbody></table></div><div className="portal-actions"><span className="muted">Showing {filtered.length?bulkStockPage*100+1:0}–{Math.min((bulkStockPage+1)*100,filtered.length)} of {filtered.length}</span><button className="outline-button" disabled={bulkStockPage===0} onClick={()=>setBulkStockPage(p=>p-1)}>Previous</button><button className="outline-button" disabled={(bulkStockPage+1)*100>=filtered.length} onClick={()=>setBulkStockPage(p=>p+1)}>Next</button><button className="primary-button" disabled={bulkStockBusy||!bulkStockRows.some(r=>r.selected&&r.selected_product_id)} onClick={async()=>{const chosen=bulkStockRows.filter(r=>r.selected&&r.selected_product_id);if(!chosen.length)return;const ids=chosen.map(r=>r.selected_product_id);const duplicateIds=ids.filter((id:string,index:number)=>ids.indexOf(id)!==index);if(duplicateIds.length){setBulkStockMessage("Import paused: "+duplicateIds.length+" duplicate master-product selection(s) are present across the selected Excel rows. Keep only one source row for each master product, then import again.");return;}const conflicts=chosen.filter(r=>normaliseCatalogueMatch(r.company_name)!==normaliseCatalogueMatch(r.selected_company_name));if(conflicts.length&&!window.confirm(conflicts.length+" selected row(s) have a different master company from the source Excel section. The selected product will keep its canonical Pharma Grid company; the source company text will be retained only as import metadata. Continue?"))return;setBulkStockBusy(true);setBulkStockMessage("");try{const rows=chosen.map(r=>({row_number:r.row_number,product_name:r.product_name,company_name:r.source_company_heading||r.company_name,product_id:r.selected_product_id,stock_quantity:String(r.stock_quantity),stock_status:r.stock_quantity>0?"in_stock":"out_of_stock"}));const result=await importAdminDistributorCatalogue(session,accountId,rows);setBulkStockMessage("Processed "+result.processed+" selected rows. Added/updated "+result.inserted_or_updated+" existing products. Issues: "+(result.unmatched||[]).length+". Stock quantities were saved.");setCatalogueIssues(result.unmatched||[]);await load();}catch(err){setBulkStockMessage(err instanceof Error?err.message:"Bulk stock import failed.");}finally{setBulkStockBusy(false);}}}>Import selected existing products ({bulkStockRows.filter(r=>r.selected&&r.selected_product_id).length})</button></div></>;})()}
           </>}
           {bulkStockMessage&&<p className="search-feedback">{bulkStockMessage}</p>}
         </div>
         <div className="d360-upload-grid"><label>Upload distributor product CSV<input type="file" accept=".csv,text/csv" onChange={async e=>{const file=e.target.files?.[0]||null;setCatalogueFile(file);setCatalogueMessage("");setCatalogueIssues([]);setCataloguePreview([]);if(!file)return;try{const text=await file.text();const parsed=parseDistributorCatalogueCsv(text);if(!parsed.length){setCatalogueMessage("No product rows found. Check the CSV template.");return;}setCatalogueMatchingBusy(true);const matches=await matchAdminDistributorCatalogueRows(session,parsed,true,(done,total)=>setCatalogueMessage("Searching existing master products: "+done.toLocaleString("en-IN")+" / "+total.toLocaleString("en-IN")+" rows matched…"));const byRow=new Map(matches.map((m:any)=>[Number(m.row_number),m]));const prepared=parsed.map((r:any)=>{const found:any=byRow.get(Number(r.row_number));const rawCandidates=found?.candidates||[];const candidates=rawCandidates.filter((c:any)=>distributorCatalogueIdentityConflicts(r,c).length===0);const exactMatches=candidates.filter((c:any)=>normaliseCatalogueMatch(c.product_name)===normaliseCatalogueMatch(r.product_name)&&(!r.company_name||normaliseCatalogueMatch(c.company_name)===normaliseCatalogueMatch(r.company_name)));const exact=exactMatches.length===1?exactMatches[0]:null;return {...r,candidates,excluded_identity_candidates:rawCandidates.length-candidates.length,selected_product_id:exact?.product_id||"",selected_product_name:exact?.product_name||"",selected_company_name:exact?.company_name||"",action:"existing",edited_product_name:r.product_name,edited_company_name:r.company_name,selected_company_id:"",needs_rematch:false};});setCataloguePreview(prepared);setCatalogueMessage("Product-first search completed across companies. Weak token matches and conflicting strength/form/release/composition/pack candidates are excluded. Confirm the master company before importing.");}catch(err){setCatalogueMessage(err instanceof Error?err.message:"Could not search the product master.");}finally{setCatalogueMatchingBusy(false);}}}/></label><div><small>{catalogueFile?.name||"No CSV selected"}</small><small>Required: product_name</small><small>company_name is optional and used as a cross-check only.</small><small>Composition and strength here are matching hints only; they do not fill structured active ingredients. Use Composition Import to load each ingredient and its strength into the product master.</small><small>Optional: strength, dosage_form, release_type, composition, product_variant, pack_size, MRP, distributor_price, stock_status, scheme</small><small>Maximum 10,000 rows per upload.</small></div></div>
          {catalogueMatchingBusy&&<p className="search-feedback">Searching the existing product master…</p>}
          {cataloguePreview.length>0&&<><p className="muted">{cataloguePreview.length} CSV rows searched. Select the correct master product for each row. Company mismatch does not hide a product candidate; the master company remains canonical.</p><div className="d360-table-wrap"><table className="data-table"><thead><tr><th>CSV row</th><th>Uploaded product</th><th>CSV company</th><th>Matching product in master</th><th>Master company</th><th>Company check</th></tr></thead><tbody>{cataloguePreview.map((row:any,index:number)=>{const selected=row.candidates.find((c:any)=>c.product_id===row.selected_product_id);const sameCompany=selected&&normaliseCatalogueMatch(selected.company_name)===normaliseCatalogueMatch(row.edited_company_name);return <tr key={row.row_number}><td>{row.row_number}</td><td><input aria-label={"Edit product name row "+row.row_number} value={row.edited_product_name} onChange={e=>setCataloguePreview(old=>old.map((item:any,i:number)=>i===index?{...item,edited_product_name:e.target.value,selected_product_id:"",selected_product_name:"",selected_company_name:"",candidates:[],needs_rematch:true}:item))}/><small>Original: {row.product_name}</small></td><td><input aria-label={"Edit company name row "+row.row_number} value={row.edited_company_name} onChange={e=>setCataloguePreview(old=>old.map((item:any,i:number)=>i===index?{...item,edited_company_name:e.target.value,selected_company_id:""}:item))}/><button type="button" className="outline-button" onClick={async()=>{try{const matches=await searchAdminCatalogueCompanies(session,row.edited_company_name);setCatalogueCompanyResults(old=>({...old,[row.row_number]:matches}));}catch(err){setCatalogueMessage(err instanceof Error?err.message:"Company search failed.");}}}>Find company</button>{(catalogueCompanyResults[row.row_number]||[]).map((c:any)=><button type="button" className="outline-button" key={c.id} onClick={()=>setCataloguePreview(old=>old.map((item:any,i:number)=>i===index?{...item,edited_company_name:c.name,selected_company_id:c.id}:item))}>{c.name} · Select</button>)}</td><td><select value={row.action==="existing"?row.selected_product_id:""} disabled={row.action!=="existing"} onChange={e=>setCataloguePreview(old=>old.map((item:any,i:number)=>i===index?{...item,selected_product_id:e.target.value,selected_product_name:item.candidates.find((c:any)=>c.product_id===e.target.value)?.product_name||"",selected_company_name:item.candidates.find((c:any)=>c.product_id===e.target.value)?.company_name||""}:item))}><option value="">Select matching product…</option>{row.candidates.map((c:any)=><option key={c.product_id} value={c.product_id}>{[c.product_name,c.strength_text,c.dosage_form,c.release_type,c.company_name].filter(Boolean).join(" · ")}</option>)}</select><button type="button" className="outline-button" disabled={catalogueMatchingBusy||row.action!=="existing"||!row.edited_product_name.trim()} onClick={async()=>{setCatalogueMatchingBusy(true);try{const found=(await matchAdminDistributorCatalogueRows(session,[{row_number:row.row_number,product_name:row.edited_product_name,company_name:row.edited_company_name,strength:row.strength,dosage_form:row.dosage_form,release_type:row.release_type,composition:row.composition,product_variant:row.product_variant,pack_size:row.pack_size}],true))[0];const rawCandidates=found?.candidates||[];const candidates=rawCandidates.filter((c:any)=>distributorCatalogueIdentityConflicts({...row,edited_product_name:row.edited_product_name},c).length===0);const exactMatches=candidates.filter((c:any)=>normaliseCatalogueMatch(c.product_name)===normaliseCatalogueMatch(row.edited_product_name)&&(!row.edited_company_name||normaliseCatalogueMatch(c.company_name)===normaliseCatalogueMatch(row.edited_company_name)));const exact=exactMatches.length===1?exactMatches[0]:null;setCataloguePreview(old=>old.map((item:any,i:number)=>i===index?{...item,candidates,excluded_identity_candidates:rawCandidates.length-candidates.length,selected_product_id:exact?.product_id||"",selected_product_name:exact?.product_name||"",selected_company_name:exact?.company_name||"",needs_rematch:false}:item));}catch(err){setCatalogueMessage(err instanceof Error?err.message:"Updated product search failed.");}finally{setCatalogueMatchingBusy(false);}}}>Search updated product</button><label className="catalogue-match-select">Row action<select value={row.action} onChange={e=>setCataloguePreview(old=>old.map((item:any,i:number)=>i===index?{...item,action:e.target.value,selected_product_id:e.target.value==="existing"?item.selected_product_id:""}:item))}><option value="existing">Use existing master product</option><option value="new_product">Propose new product under existing company</option><option value="new_company_product">Propose new company + product</option><option value="skip">Skip this row</option></select></label></td><td>{selected?.company_name||"—"}</td><td>{row.action==="skip"?"Will be skipped":row.action==="new_company_product"?"New company + product · pending approval":row.action==="new_product"?"New product · pending approval":!selected?"Awaiting product selection":!row.edited_company_name?"Company taken from master":sameCompany?<span className="status-pill verified">Company matches</span>:<span className="status-pill pending">Company differs — master company will be used</span>}{row.excluded_identity_candidates>0&&<small>{row.excluded_identity_candidates} candidate(s) hidden due to strength/form/release/composition/pack conflicts.</small>}{row.needs_rematch&&<small>Product name edited. Search updated product before importing.</small>}</td></tr>})}</tbody></table></div><div className="portal-actions"><button className="outline-button" onClick={()=>{setCatalogueFile(null);setCataloguePreview([]);setCatalogueMessage("");setCatalogueCompanyResults({});}}>Clear file</button><button className="outline-button" disabled={catalogueProposalBusy||!cataloguePreview.some((r:any)=>r.action==="new_product"||r.action==="new_company_product")} onClick={async()=>{setCatalogueProposalBusy(true);setCatalogueMessage("");try{const proposals:any[]=[];const missingCompany=cataloguePreview.find((r:any)=>r.action==="new_product"&&!r.selected_company_id);if(missingCompany)throw new Error("Row "+missingCompany.row_number+": search for the company and select an existing master company, or choose “new company + product”.");for(const r of cataloguePreview){if(r.action==="new_company_product"){proposals.push({entity_type:"company",name:r.edited_company_name,parent_name:"",details:{source:"distributor_catalogue_csv",row_number:r.row_number,source_company_name:r.company_name,edited_product_name:r.edited_product_name}});proposals.push({entity_type:"product",name:r.edited_product_name,parent_name:r.edited_company_name,details:{source:"distributor_catalogue_csv",row_number:r.row_number,source_product_name:r.product_name,source_company_name:r.company_name,new_company:true,mrp:r.mrp,scheme:r.scheme}});}else if(r.action==="new_product"){proposals.push({entity_type:"product",name:r.edited_product_name,parent_name:r.edited_company_name,details:{source:"distributor_catalogue_csv",row_number:r.row_number,source_product_name:r.product_name,source_company_name:r.company_name,selected_company_id:r.selected_company_id||null,mrp:r.mrp,scheme:r.scheme}});}}const result=await submitAdminDistributorCatalogueProposals(session,accountId,proposals);setCatalogueMessage("Submitted "+result.created+" new directory proposal(s) for administrator review. These records are pending and are not yet in the master directory or distributor catalogue.");setCataloguePreview(old=>old.filter((r:any)=>r.action!=="new_product"&&r.action!=="new_company_product"));}catch(err){setCatalogueMessage(err instanceof Error?err.message:"Could not submit new company/product proposals.");}finally{setCatalogueProposalBusy(false);}}}>{catalogueProposalBusy?"Submitting proposals…":"Submit new company / product proposals for review"}</button><button className="primary-button" disabled={catalogueBusy||cataloguePreview.some((r:any)=>r.action==="existing"&&!r.selected_product_id)||!cataloguePreview.some((r:any)=>r.action==="existing")} onClick={async()=>{const selectedRows=cataloguePreview.filter((r:any)=>r.action==="existing").map((r:any)=>({...r,product_name:r.edited_product_name,company_name:r.edited_company_name,product_id:r.selected_product_id}));const ids=selectedRows.map((r:any)=>r.product_id);const duplicateIds=ids.filter((id:string,index:number)=>id&&ids.indexOf(id)!==index);if(duplicateIds.length){const duplicateRows=selectedRows.filter((r:any)=>duplicateIds.includes(r.product_id)).map((r:any)=>r.row_number);setCatalogueMessage("Import paused: CSV rows "+[...new Set(duplicateRows)].join(", ")+" select the same master product. Keep one row or correct the mapping before importing.");return;}setCatalogueBusy(true);setCatalogueMessage("");try{const result=await importAdminDistributorCatalogue(session,accountId,selectedRows);setCatalogueMessage("Processed "+result.processed+" rows. Added/updated: "+result.inserted_or_updated+". Unmatched or invalid: "+result.unmatched.length+".");setCatalogueIssues(result.unmatched||[]);if(result.unmatched.length)setCatalogueMessage(prev=>prev+" Review the row-level issues below.");setCataloguePreview(old=>old.filter((r:any)=>r.action!=="existing"));await load();}catch(err){setCatalogueMessage(err instanceof Error?err.message:"Catalogue import failed.");}finally{setCatalogueBusy(false);}}}>Import selected existing products ({cataloguePreview.filter((r:any)=>r.action==="existing"&&r.selected_product_id).length})</button></div></>}
          {catalogueMessage&&<p className="search-feedback">{catalogueMessage}</p>}
          {catalogueIssues.length>0&&<div className="d360-notice"><strong>Rows requiring correction ({catalogueIssues.length})</strong><div className="d360-table-wrap"><table className="data-table"><thead><tr><th>CSV row</th><th>Product</th><th>Company</th><th>Reason</th></tr></thead><tbody>{catalogueIssues.map((row:any,index:number)=><tr key={index}><td>{row.row_number}</td><td>{row.product_name||"—"}</td><td>{row.company_name||"—"}</td><td>{row.reason}</td></tr>)}</tbody></table></div></div>}
          {catalogueRows.length>0?<div className="d360-table-wrap"><table className="data-table"><thead><tr><th>Source row</th><th>Product</th><th>Company</th><th>MRP</th><th>Distributor price</th><th>Stock</th><th>Stock qty</th><th>Scheme</th></tr></thead><tbody>{catalogueRows.map((row:any)=><tr key={row.id}><td>{row.source_row_number??"—"}</td><td><strong>{row.product_name}</strong>{row.source_product_name&&normaliseCatalogueMatch(row.source_product_name)!==normaliseCatalogueMatch(row.product_name)&&<small>CSV name: {row.source_product_name}</small>}</td><td>{row.company_name}{row.source_company_name&&normaliseCatalogueMatch(row.source_company_name)!==normaliseCatalogueMatch(row.company_name)&&<small>CSV company: {row.source_company_name}</small>}</td><td>{row.mrp??"—"}</td><td>{row.distributor_price??"—"}</td><td>{String(row.stock_status||"").replace(/_/g," ")}</td><td>{row.stock_quantity??"—"}</td><td>{row.scheme||"—"}</td></tr>)}</tbody></table></div>:<p className="muted">No distributor catalogue products uploaded yet.</p>}
        </div>
        <div className="d360-card"><h3>Product-level authorisations ({productClaims.length})</h3>{productClaims.length?productClaims.map((row:any)=><article className="d360-list-row" key={row.id}><div><strong>{row.product_name||row.requested_name}</strong><small>{[row.company_name,row.division_name,row.brand_name].filter(Boolean).join(" · ")||row.requested_parent_name||"Company context not linked"}</small><small>Submitted {date(row.submitted_at)}</small></div><span className={"status-pill "+row.status}>{row.status}</span></article>):<p className="muted">No product-level claims found. Company, division and brand claims are shown under Distributorships.</p>}</div>
      </div>}
      {tab==="Service Areas"&&<div className="d360-content"><div className="d360-card"><h3>Add district-wide delivery coverage</h3><p className="muted">Choose a district from the verified postal directory. All unambiguously mapped PIN codes in that district will be included. Admin-added districts are approved immediately.</p><div className="service-area-add service-area-district-add"><select value={adminServiceDistrict} onChange={e=>setAdminServiceDistrict(e.target.value)}><option value="">Select district and state</option>{adminServiceDistricts.map((d:any)=><option key={d.state_name+"|"+d.district_name} value={d.district_name+"|"+d.state_name}>{d.district_name}, {d.state_name} · {d.pincode_count} PINs</option>)}</select><button className="primary-button" disabled={adminServicePinBusy||!adminServiceDistrict} onClick={async()=>{setAdminServicePinBusy(true);setAdminServicePinMessage("");try{const [district,state]=adminServiceDistrict.split("|");await addAdminDistributorServiceDistrict(session,accountId,district,state);const selected=adminServiceDistricts.find((item:any)=>item.district_name===district&&item.state_name===state);setAdminServicePinMessage(district+", "+state+" added for "+(selected?.pincode_count??"all") +" verified PIN codes and approved.");setAdminServiceDistrict("");await load();}catch(err){setAdminServicePinMessage(err instanceof Error?err.message:"Could not add this district.");}finally{setAdminServicePinBusy(false);}}}>{adminServicePinBusy?"Adding…":"Add district"}</button></div>{adminServicePinMessage&&<p className="search-feedback">{adminServicePinMessage}</p>}</div><div className="d360-card"><h3>Approved service coverage · {(data.serviceAreas||[]).filter((x:any)=>x.verification_status==="approved").length} areas</h3>{(data.serviceAreas||[]).length?(data.serviceAreas||[]).map((row:any)=><article className="d360-list-row" key={row.id}><div><strong>{row.coverage_scope==="district"?row.district_name:row.pincode}</strong><small>{[row.district_name,row.state_name].filter(Boolean).join(", ")}</small><small>{row.coverage_scope==="district"?"All verified PINs in district":"Exact PIN coverage"} · Added {date(row.created_at)}</small></div><span className={"status-pill "+row.verification_status}>{row.verification_status}</span></article>):<p className="muted">No service areas are registered.</p>}</div></div>}
      {tab==="Activity & Analytics"&&<div className="d360-content"><div className="d360-card"><h3>Activity summary · last 30 days</h3>{Object.keys(counts).length?<div className="d360-metrics">{Object.entries(counts).map(([key,value]:any)=><article key={key}><small>{key.replace(/_/g," ")}</small><strong>{value}</strong></article>)}</div>:<p className="muted">No distributor activity events recorded in the last 30 days.</p>}</div><div className="d360-card"><h3>Recent activity events</h3>{events.length?events.slice(0,30).map((row:any,index:number)=><article className="d360-list-row" key={index}><div><strong>{String(row.event_type||"Activity").replace(/_/g," ")}</strong><small>{date(row.created_at)}</small></div></article>):<p className="muted">No recent events.</p>}</div></div>}
      {tab==="Communication History"&&<div className="d360-content"><div className="d360-card"><h3>Email delivery history ({(data.communications||[]).length})</h3>{(data.communications||[]).length?(data.communications||[]).map((row:any)=><article className="d360-list-row" key={row.id}><div><strong>{row.subject||row.event_type.replace(/_/g," ")}</strong><small>{row.event_type.replace(/_/g," ")} · {row.recipient_email} · {row.provider||"Email provider not recorded"}</small><small>{date(row.created_at)}{row.error_message?" · "+row.error_message:""}</small></div><span className={"status-pill "+row.delivery_status}>{row.delivery_status}</span></article>):<p className="muted">No distributor account emails have been logged yet. Review notes remain available under Distributorships.</p>}</div></div>}
      {tab==="Account & Security"&&<div className="d360-content"><div className="d360-card"><h3>Portal account access</h3><div className="d360-grid">{field("Account status",account.account_status)}{field("Login email",account.login_email)}{field("Created by user ID",account.created_by)}{field("Created",date(account.created_at))}{field("Last updated",date(account.updated_at))}</div><h3>Account members</h3>{(data.memberships||[]).length?(data.memberships||[]).map((row:any,index:number)=><article className="d360-list-row" key={index}><div><strong>{row.member_role}</strong><small>Added {date(row.created_at)}</small></div><span className={"status-pill "+row.membership_status}>{row.membership_status}</span></article>):<p className="muted">No membership records returned.</p>}<p className="muted">Passwords are never displayed or stored in this management view. Use the secure account invitation or recovery process for access assistance.</p></div></div>}
      {tab==="Admin Audit History"&&<div className="d360-content"><div className="d360-card"><h3>Recorded administrator events ({(data.auditEvents||[]).length})</h3>{(data.auditEvents||[]).length?(data.auditEvents||[]).map((row:any)=><article className="d360-list-row" key={row.id}><div><strong>{String(row.action).replace(/_/g," ")}</strong><small>{row.entity_type} · {date(row.created_at)}</small><small>Actor: {row.actor_user_id||"System / not recorded"}</small>{row.details&&<pre className="d360-json">{JSON.stringify(row.details,null,2)}</pre>}</div></article>):<p className="muted">No audit events are linked to this distributor account yet.</p>}</div></div>}
    </>}
  </section>;
}

function TerritoryPage({session,onNotice}:{session:AuthSession;onNotice:(message:string)=>void}){
  const [rows,setRows]=useState<any[]>([]);
  const [query,setQuery]=useState("");
  const [statusFilter,setStatusFilter]=useState("");
  const [selectedId,setSelectedId]=useState("");
  const [editStatus,setEditStatus]=useState("approved");
  const [reviewNote,setReviewNote]=useState("");
  const [formOpen,setFormOpen]=useState(false);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [verifyingPinId,setVerifyingPinId]=useState("");
  const [error,setError]=useState("");
  const load=async()=>{
    setLoading(true);setError("");
    try{setRows(await fetchAdminServiceAreas(session));}
    catch(e){setError(e instanceof Error?e.message:"Could not load distributor delivery areas.");}
    finally{setLoading(false);}
  };
  useEffect(()=>{void load();},[session]);
  const edit=(row:any)=>{
    setSelectedId(row.id);setEditStatus(row.verification_status||"self_declared");setReviewNote(row.review_note||"");setFormOpen(true);setError("");
  };
  const save=async()=>{
    if(!selectedId)return;
    setSaving(true);setError("");
    try{
      await updateAdminServiceArea(session,selectedId,editStatus,reviewNote);
      await load();setFormOpen(false);setSelectedId("");onNotice("Distributor delivery area review saved.");
    }catch(e){setError(e instanceof Error?e.message:"Could not update delivery area.");}
    finally{setSaving(false);}
  };
  const verifyPin=async(row:any)=>{
    setVerifyingPinId(row.id);setError("");
    try{
      const result=await verifyAndSaveAdminPincode(session,row.pincode);
      onNotice("PIN "+result.pincode+" verified against the postal directory: "+result.districtName+", "+result.stateName+". You can now review and approve this service area.");
      await load();
    }catch(e){setError(e instanceof Error?e.message:"Could not verify this PIN code.");}
    finally{setVerifyingPinId("");}
  };
  const filtered=rows.filter(row=>{
    const haystack=[row.distributor_accounts?.legal_business_name,row.pincode,row.district_name,row.state_name,row.verification_status].filter(Boolean).join(" ").toLowerCase();
    return haystack.includes(query.toLowerCase())&&(!statusFilter||row.verification_status===statusFilter);
  });
  const statusOptions=["self_declared","pending","approved","rejected","correction_requested"];
  return <>
    <div className="page-intro"><p className="eyebrow">DISTRIBUTOR TERRITORIES</p><h2>Distributor delivery areas</h2><p className="muted">A distributor’s approved distributorships determine which products they can supply. Each approved service-area record covers only its exact verified PIN code. Distributors can add multiple PIN codes independently.</p></div>
    <div className="how-card"><b>How product availability works</b><p>There are no product-by-product coverage records here. Every product covered by a distributor’s approved company, division, brand or product authorisations is available only for each exact approved PIN code on that distributor’s service-area list. Adding a PIN adds only that PIN after review.</p></div>
    <div className="product-admin-toolbar"><div className="product-admin-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search distributor, PIN, district or state…"/></div><button className="outline-button" onClick={()=>void load()}><RefreshCw size={14}/> Refresh</button></div>
    <div className="product-admin-filters"><label>Status<select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="">All statuses</option>{statusOptions.map(x=><option key={x} value={x}>{x.replace(/_/g," ")}</option>)}</select></label><span className="muted">{filtered.length} delivery-area records</span></div>
    {error&&<div className="auth-error">{error}</div>}
    {formOpen&&<section className="product-form-section distributor-create-card"><div className="section-heading"><div><h3>Review delivery area</h3><p>Approving activates delivery coverage for the verified district shown below.</p></div></div>
      <div className="product-form-grid">
        <label>Status<select value={editStatus} onChange={e=>setEditStatus(e.target.value)}>{statusOptions.map(x=><option key={x} value={x}>{x.replace(/_/g," ")}</option>)}</select></label>
        <label className="wide-field">Admin review note<textarea value={reviewNote} onChange={e=>setReviewNote(e.target.value)} placeholder="Optional note for the distributor"/></label>
      </div><div className="portal-actions"><button className="outline-button" onClick={()=>setFormOpen(false)}>Cancel</button><button className="primary-button" disabled={saving} onClick={()=>void save()}>{saving?"Saving…":"Save review"}</button></div>
    </section>}
    {loading?<p className="muted">Loading delivery areas…</p>:filtered.length===0?<div className="distributor-directory-empty"><MapPin/><h3>No delivery areas found</h3><p>Distributor-selected districts will appear here. Product authorisations are managed separately under Distributorship Review.</p></div>:<div className="csv-table-wrap"><table className="distributor-directory-table"><thead><tr><th>Distributor</th><th>Coverage reference</th><th>District</th><th>State</th><th>Coverage area</th><th>Status</th><th>Action</th></tr></thead><tbody>{filtered.map(row=><tr key={row.id}><td><b>{row.distributor_accounts?.legal_business_name||"Distributor"}</b></td><td>{row.coverage_scope==="district"?(row.district_name||"District coverage"):row.pincode}<small>{row.coverage_scope==="district"?"District-wide coverage":"Exact service PIN"}</small></td><td>{row.district_name||"—"}</td><td>{row.state_name||"—"}</td><td>{row.coverage_scope==="district"&&row.verification_status==="approved"?<span className="status-pill approved"><ShieldCheck size={13}/> All verified PINs in district</span>:row.coverage_scope==="district"?<span className="status-pill pending">District-wide after approval</span>:row.verification_status==="approved"?<span className="status-pill approved"><ShieldCheck size={13}/> This PIN only</span>:<span className="status-pill">This PIN after approval</span>}</td><td><span className={"status-pill "+row.verification_status}>{row.verification_status==="self_declared"?"distributor declared":row.verification_status.replace(/_/g," ")}</span></td><td><div className="directory-entity-actions">{row.coverage_scope==="district"?<span className="status-pill approved"><ShieldCheck size={13}/> Postal district verified</span>:row.pin_verified?<span className="status-pill approved"><ShieldCheck size={13}/> PIN verified</span>:<button className="outline-button" disabled={verifyingPinId===row.id} onClick={()=>void verifyPin(row)}><MapPin size={14}/>{verifyingPinId===row.id?"Verifying…":"Verify PIN"}</button>}<button className="outline-button" onClick={()=>edit(row)}><Pencil size={14}/> Review</button></div></td></tr>)}</tbody></table></div>}
  </>;
}
function DistributorshipDirectoryPage({session,onNotice}:{session:AuthSession;onNotice:(message:string)=>void}){
  const [rows,setRows]=useState<any[]>([]);
  const [query,setQuery]=useState("");
  const [loading,setLoading]=useState(false);
  const [saving,setSaving]=useState<string|null>(null);
  const [offset,setOffset]=useState(0);
  const [hasMore,setHasMore]=useState(true);
  const [drafts,setDrafts]=useState<Record<string,{status:string;verification_status:string}>>({});
  const load=async(reset=true)=>{
    setLoading(true);
    try{
      const next=reset?0:offset;
      const data=await fetchAdminDistributorshipDirectory(session,query,next);
      const list=Array.isArray(data)?data:[];
      setRows(current=>reset?list:[...current,...list]);
      setOffset(next+list.length);
      setHasMore(list.length===200);
    }catch(e){onNotice(e instanceof Error?e.message:"Could not load distributorship directory.");}
    finally{setLoading(false);}
  };
  useEffect(()=>{void load(true);},[]);
  const save=async(row:any)=>{
    const draft=drafts[row.id]||{status:row.status,verification_status:row.verification_status};
    setSaving(row.id);
    try{
      await updateAdminDistributorshipDirectory(session,row.id,{status:draft.status,verification_status:draft.verification_status,updated_at:new Date().toISOString()});
      setRows(current=>current.map(item=>item.id===row.id?{...item,...draft}:item));
      setDrafts(current=>{const next={...current};delete next[row.id];return next;});
      onNotice("Distributorship record updated.");
    }catch(e){onNotice(e instanceof Error?e.message:"Could not update this record.");}
    finally{setSaving(null);}
  };
  const updateDraft=(row:any,key:"status"|"verification_status",value:string)=>{
    setDrafts(current=>({...current,[row.id]:{status:current[row.id]?.status||row.status,verification_status:current[row.id]?.verification_status||row.verification_status,[key]:value}}));
  };
  return <div className="admin-page-content">
    <div className="page-intro"><p className="eyebrow">DISTRIBUTOR NETWORK DATA</p><h2>Distributorship directory</h2><p className="muted">Imported source relationships, separate from distributor login accounts and account approval. Review company matches and verification before changing public eligibility.</p></div>
    <div className="metric-grid"><Metric title="Loaded records" value={rows.length.toLocaleString()} note="Current page" icon={<Building2 size={16}/>}/><Metric title="Company linked" value={rows.filter(x=>x.company_id).length.toLocaleString()} note="Exact unique matches" icon={<Layers size={16}/>}/><Metric title="Needs company match" value={rows.filter(x=>!x.company_id).length.toLocaleString()} note="Manual reconciliation" icon={<ClipboardList size={16}/>}/><Metric title="Needs verification review" value={rows.filter(x=>x.verification_status!=="verified").length.toLocaleString()} note="Unverified or flagged" icon={<ClipboardList size={16}/>}/></div>
    <div className="directory-toolbar"><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search distributor, company or location"/><button className="primary-button" disabled={loading} onClick={()=>{setOffset(0);void load(true);}}>Search directory</button><button className="outline-button" disabled={loading} onClick={()=>{setQuery("");setOffset(0);void load(true);}}>Clear</button></div>
    {loading&&rows.length===0?<p className="muted">Loading distributorship records…</p>:<div className="csv-table-wrap"><table className="distributor-directory-table"><thead><tr><th>Distributor</th><th>Company / Division</th><th>Location</th><th>Company match</th><th>Record status</th><th>Verification</th><th>Action</th></tr></thead><tbody>{rows.map(row=>{const draft=drafts[row.id]||{status:row.status,verification_status:row.verification_status};return <tr key={row.id}><td><b>{row.distributor_name}</b><small>Source row {row.source_row_number}</small></td><td>{row.company_name}<small>{row.division_name||row.category||"—"}</small></td><td>{[row.location_city,row.location_district,row.territory].filter(Boolean).join(" · ")||"—"}</td><td><span className={"status-pill "+(row.company_id?"approved":"pending")}>{row.company_id?"Linked":"Unmatched"}</span></td><td><select value={draft.status} onChange={e=>updateDraft(row,"status",e.target.value)}><option value="active">Active</option><option value="inactive">Inactive</option></select></td><td><select value={draft.verification_status} onChange={e=>updateDraft(row,"verification_status",e.target.value)}><option value="verified">Verified</option><option value="unverified">Unverified</option><option value="needs_review">Needs review</option><option value="rejected">Rejected</option></select></td><td><button className="outline-button" disabled={saving===row.id||!drafts[row.id]} onClick={()=>void save(row)}>{saving===row.id?"Saving…":"Save"}</button></td></tr>;})}</tbody></table></div>}
    {hasMore&&<div className="portal-actions"><button className="outline-button" disabled={loading} onClick={()=>void load(false)}>{loading?"Loading…":"Load more records"}</button></div>}
  </div>;
}

function AnalyticsPage({session}:{session:AuthSession}){
  const [searchData,setSearchData]=useState<any>(null);
  const [platformData,setPlatformData]=useState<any>(null);
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState("");
  const load=async()=>{
    setBusy(true);setError("");
    try{
      const [search,platform]=await Promise.all([fetchSearchDemandSummary(session),fetchAdminDashboardSummary(session)]);
      setSearchData(search);setPlatformData(platform);
    }catch(e){setError(e instanceof Error?e.message:"Could not load live analytics.");}
    finally{setBusy(false);}
  };
  useEffect(()=>{void load();},[session.user.id]);
  const metric=(value:any)=>busy?"—":Number(value||0).toLocaleString("en-IN");
  const demand=Array.isArray(searchData?.top_demand)?searchData.top_demand:[];
  const missing=Array.isArray(searchData?.top_missing)?searchData.top_missing:[];
  return <div>
    <div className="page-intro"><p className="eyebrow">NETWORK PERFORMANCE · LAST 30 DAYS</p><h2>Platform analytics</h2><p className="muted">Live search demand, distributor visibility and recorded platform activity. Refresh to load the latest database values.</p></div>
    <div className="section-heading"><span className="muted">Live database metrics</span><button className="outline-button" disabled={busy} onClick={()=>void load()}><RefreshCw size={14}/> Refresh analytics</button></div>
    {error&&<div className="auth-error">{error}</div>}
    {busy?<p className="muted">Loading platform analytics…</p>:<>
      <div className="metric-grid">
        <Metric title="Total searches" value={metric(searchData?.total_searches)} note="Recorded search events" icon={<Search/>}/>
        <Metric title="Zero-result searches" value={metric(searchData?.zero_result_searches)} note="Searches with no directory results" icon={<Activity/>}/>
        <Metric title="Searches without distributors" value={metric(searchData?.no_distributor_searches)} note="Searches with records but no listed distributor" icon={<MapPin/>}/>
        <Metric title="Approved distributor accounts" value={metric(platformData?.approvedAccounts)} note="Account verification completed" icon={<Building2/>}/>
        <Metric title="Public distributor listings" value={metric(platformData?.publicListings)} note="Approved and opted into public listing" icon={<Eye/>}/>
        <Metric title="Distributor activity events" value={metric(platformData?.activity30d)} note="Recorded public activity events" icon={<Activity/>}/>
        <Metric title="Directory proposals pending" value={metric(platformData?.pendingProposals)} note="Awaiting directory review" icon={<Layers/>}/>
        <Metric title="Source duplicate rows" value={metric(platformData?.sourceDuplicates)} note="Held out by product import safeguards" icon={<FileSpreadsheet/>}/>
      </div>
      <div className="directory-grid">
        <section className="queue-card">
          <div className="section-heading" style={{padding:"14px 15px 0",margin:"0 0 10px"}}><div><h3>Top search demand</h3><p className="muted">Most frequently requested directory terms.</p></div></div>
          {demand.length?demand.slice(0,10).map((row:any,index:number)=><div className="queue-item" key={row.search_type+"-"+row.search_term}><span className="queue-number">{index+1}</span><div className="queue-main"><b>{row.search_term}</b><small>{row.search_type}</small></div><span className="status-tag">{Number(row.searches||0).toLocaleString("en-IN")} searches</span></div>):<div className="empty-list">No search demand has been recorded in this period.</div>}
        </section>
        <section className="queue-card">
          <div className="section-heading" style={{padding:"14px 15px 0",margin:"0 0 10px"}}><div><h3>Missing directory demand</h3><p className="muted">Searches that returned no results.</p></div></div>
          {missing.length?missing.slice(0,10).map((row:any,index:number)=><div className="queue-item" key={row.search_type+"-"+row.search_term}><span className="queue-number">{index+1}</span><div className="queue-main"><b>{row.search_term}</b><small>{row.search_type}</small></div><span className="status-tag">{Number(row.searches||0).toLocaleString("en-IN")} searches</span></div>):<div className="empty-list">No zero-result terms were recorded in this period.</div>}
        </section>
      </div>
      <div className="how-card"><b>Analytics still requiring a proper data model</b><p>City-wise coverage trends and directory freshness trends are not yet measured as historical time series. They are intentionally not estimated; those reports need verified-location snapshots and last-confirmed timestamps before charts can be trusted.</p></div>
    </>}
  </div>;
}

function PublicWorkspace({search,setSearch,searchType,setSearchType,onSwitch}:{search:string;setSearch:(v:string)=>void;searchType:string;setSearchType:(v:string)=>void;onSwitch:(w:Workspace)=>void}) {
  const [submitted,setSubmitted]=useState(false);
  const [results,setResults]=useState<any[]>([]);
  const [selectedProduct,setSelectedProduct]=useState<any|null>(null);
  const [substitutes,setSubstitutes]=useState<any[]>([]);
  const [loading,setLoading]=useState(false);
  const [substituteLoading,setSubstituteLoading]=useState(false);
  const [searchError,setSearchError]=useState("");
  const [location,setLocation]=useState("");
  const runSearch=async()=>{
    if(!search.trim()&&!location.trim()&&searchType!=="Distributor"&&searchType!=="Everything"){setSearchError("Enter a search term, or choose All / Distributor to browse public records.");setResults([]);return;}
    setLoading(true);setSearchError("");setSubmitted(true);setSelectedProduct(null);setSubstitutes([]);
    try{
      let found=await searchPublicDirectory(searchType,search.trim());
      found=Array.isArray(found)?found:[];
      if(searchType==="Product"||searchType==="Everything"){
        const productIds=found.filter((row:any)=>(row.record_type||"product")==="product").map((row:any)=>row.id).filter(Boolean);
        if(productIds.length){
          const linked=await fetchPublicProductDistributors(productIds);
          const byProduct=new Map<string,any[]>();
          linked.forEach((row:any)=>{const list=byProduct.get(row.product_id)||[];list.push(row);byProduct.set(row.product_id,list);});
          found=found.map((row:any)=>(row.record_type||"product")==="product"?{...row,distributors:byProduct.get(row.id)||[]}:row);
        }
      }
      const locationTerm=location.trim().toLocaleLowerCase();
      if(locationTerm){
        found=found.map((row:any)=>{
          if((row.record_type||"product")==="product"){
            const distributors=(row.distributors||[]).filter((d:any)=>[d.business_city_name,d.business_district_name,d.business_state_name,d.city_name,d.district_name,d.state_name,d.service_pincodes].filter(Boolean).join(" ").toLocaleLowerCase().includes(locationTerm));
            return {...row,distributors};
          }
          const locationText=[row.business_city_name,row.business_district_name,row.business_state_name,row.city_name,row.district_name,row.state_name,row.distributor_accounts?.business_city_name,row.distributor_accounts?.business_district_name,row.distributor_accounts?.business_state_name,row.headquarters_city].filter(Boolean).join(" ").toLocaleLowerCase();
          return locationText.includes(locationTerm)?row:null;
        }).filter((row:any)=>row&&((row.record_type||"product")!=="product"||(row.distributors||[]).length>0));
      }
      setResults(found);
      const distributorCount=found.reduce((count:number,row:any)=>count+(row.record_type==="distributor"?1:(row.distributors||[]).length),0);
      void recordSearchDemand(searchType,search.trim(),found.length,distributorCount).catch(()=>{});
      const impressions:any[]=[];
      found.forEach((row:any)=>{
        if(row.record_type==="distributor"&&row.account_id)impressions.push(trackDistributorEvent(row.account_id,"search_impression"));
        (row.distributors||[]).forEach((d:any)=>{if(d.account_id)impressions.push(trackDistributorEvent(d.account_id,"search_impression",row.id));});
      });
      void Promise.allSettled(impressions);
    }
    catch(e){setSearchError(e instanceof Error?e.message:"Product search is temporarily unavailable.");setResults([]);}
    finally{setLoading(false);}
  };
  const showSubstitutes=async(product:any)=>{
    setSelectedProduct(product);setSubstitutes([]);setSubstituteLoading(true);
    try{const found=await fetchPublicProductSubstitutes(product.id);setSubstitutes(Array.isArray(found)?found:[]);}
    catch(e){setSearchError(e instanceof Error?e.message:"Could not load composition substitutes.");}
    finally{setSubstituteLoading(false);}
  };
  return <div className="public-shell"><header className="public-header"><a className="public-brand" href="../"><img src="/Pharma%20Grid.png" alt="Pharma Grid"/><b>Pharma Grid</b></a><div className="public-links"><button onClick={()=>onSwitch("distributor")}>Distributor portal</button><button className="outline-button" onClick={()=>onSwitch("admin")}>Admin</button></div></header><main className="public-content"><p className="eyebrow">PHARMACEUTICAL DISTRIBUTION DIRECTORY</p><h1>Find the right distributor.<br/><em>Without the guesswork.</em></h1><p className="public-lead">Search the published medicine catalogue by product name or active composition. Product verification status is shown clearly on every result.</p><div className="public-search"><div className="search-tabs">{["All","Company","Division","Brand","Product","Distributor"].map(t=><button className={searchType===(t==="All"?"Everything":t)?"chosen":""} onClick={()=>setSearchType(t==="All"?"Everything":t)} key={t}>{t}</button>)}</div><div className="search-entry"><Search/><input className="product-search-input" value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")runSearch();}} placeholder={searchType==="Distributor"?"Distributor name (optional)":"Search "+(searchType==="Everything"?"products, companies, divisions, brands":searchType.toLowerCase())+" (optional for All)"}/><input className="location-search-input" aria-label="Optional location" value={location} onChange={e=>setLocation(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")runSearch();}} placeholder="Filter by city, district or state (optional)"/>{(search.trim()||location.trim())&&<button type="button" className="search-clear-button" onClick={()=>{setSearch("");setLocation("");setResults([]);setSubmitted(false);setSearchError("");}}>Clear</button>}<button onClick={runSearch} disabled={loading}>{loading?"Searching…":!search.trim()?"Browse public directory":"Search directory"}</button></div><div className="search-helper"><span><ShieldCheck size={14}/> Public directory</span><p>Browse published companies, divisions, brands, products and distributor listings. Product verification status is shown on each result; substitutes are limited to verified exact matches.</p></div>{searchError&&<div className="search-feedback">{searchError}</div>}</div>
    {submitted&&<section className="public-product-results"><div className="public-results-heading"><div><p className="eyebrow">PUBLIC DIRECTORY</p><h2>{loading?"Searching…":results.length.toLocaleString()+" "+(results.length===1?"record":"records")+" found"}</h2></div><span>{searchType==="Everything"?"All categories":searchType}</span></div>{loading?<p className="public-results-empty">Searching published directory records…</p>:results.length===0?<div className="public-results-empty"><Search size={24}/><h3>{searchType==="Distributor"?"No public distributor listings yet":"No matching public records found"}</h3><p>{searchType==="Distributor"?"Distributor accounts will appear here when their public listing is enabled. An account may exist without being publicly listed.":"Try a shorter name, a different category, or remove the location filter. Published catalogue records can be unverified; their status is shown on each result."}</p><button className="outline-button" onClick={()=>{setSearch("");setLocation("");setSearchType("Everything");setResults([]);setSubmitted(false);setSearchError("");}}>Browse all public records</button></div>:results.map((p:any)=>{const kind=p.record_type||"product";const name=p.name||p.legal_business_name||"Directory record";const distributorAccount=p.distributor_accounts||p;const meta=kind==="product"?[p.company_name,p.strength_text||([p.strength_value,p.strength_unit].filter(Boolean).join(" ")||""),p.dosage_form,p.release_type].filter(Boolean).join(" · "):kind==="distributor"?[distributorAccount.business_city_name||distributorAccount.city_name,distributorAccount.business_district_name||distributorAccount.district_name,distributorAccount.business_state_name||distributorAccount.state_name].filter(Boolean).join(", "):kind==="distributorship"?[p.company_name,p.division_name,p.category,p.business_city_name,p.business_district_name].filter(Boolean).join(" · "):kind==="distributor"?[p.companies?.length?p.companies.length+" companies represented":"Distributor profile"].filter(Boolean).join(" · "):[p.headquarters_city,p.headquarters_country,p.company_name].filter(Boolean).join(" · ");const detail=kind==="product"?(Array.isArray(p.structured_composition)&&p.structured_composition.length?p.structured_composition.map((x:any)=>`${x.ingredient_name} ${x.strength_value??""} ${x.strength_unit||""}${x.salt_form?" ("+x.salt_form+")":""}`).join(" + "):p.composition||"Composition not yet supplied"):kind==="distributorship"?[p.division_name?"Division: "+p.division_name:"",p.territory?"Territory: "+p.territory:"",p.company_match_status==="matched_exact"?"Company linked to directory":"Company name retained for admin matching"].filter(Boolean).join(" · "):kind==="distributor"?p.companies?.length?"Open profile to view all "+p.companies.length+" represented companies.":"Open this distributor profile for available details.":p.description||p.official_website_url||"Open this directory profile for available details.";return <article className={"public-product-card "+(selectedProduct?.id===p.id?"selected":"")} key={p.id||kind+"-"+name}><div><a className="public-product-title-link" href={"/"+(kind==="distributorship"?"distributor":kind)+"/"+publicSlug(name)+"/"} onClick={()=>{(p.distributors||[]).forEach((d:any)=>{void trackDistributorEvent(d.account_id,"product_click",p.id).catch(()=>{});});}}>{name}</a><small>{meta||kind.charAt(0).toUpperCase()+kind.slice(1)}</small><p>{detail}</p></div>{p.verification_status&&<span className={p.verification_status==="verified"?"public-verified-label":"public-unverified-label"}>{p.verification_status==="verified"?"Verified":"Unverified"}</span>}{p.is_sponsored&&<span className="public-sponsored-label">Sponsored</span>}{kind==="distributor"&&<div className="product-distributor-actions">{(p.public_phone||p.contact_mobile||distributorAccount.contact_mobile)&&<a href={"tel:"+(p.public_phone||p.contact_mobile||distributorAccount.contact_mobile)} onClick={()=>{void trackDistributorEvent(p.account_id,"call_click").catch(()=>{});}}>Call</a>}{(p.public_whatsapp||p.public_phone||p.contact_mobile||distributorAccount.contact_mobile)&&<a target="_blank" rel="noreferrer" href={"https://wa.me/"+String(p.public_whatsapp||p.public_phone||p.contact_mobile||distributorAccount.contact_mobile).replace(/\D/g,"")} onClick={()=>{void trackDistributorEvent(p.account_id,"whatsapp_click").catch(()=>{});}}>WhatsApp</a>}<button type="button" onClick={async()=>{const number=p.public_phone||p.contact_mobile||distributorAccount.contact_mobile;if(number){try{await navigator.clipboard.writeText(number);await trackDistributorEvent(p.account_id,"copy_click");}catch{}}}}>Copy number</button></div>}{kind==="product"&&p.verification_status==="verified"&&<button className="outline-button" onClick={()=>showSubstitutes(p)} disabled={!Array.isArray(p.structured_composition)||p.structured_composition.length===0||p.structured_composition.some((x:any)=>x.strength_value===null||!x.strength_unit)||substituteLoading}>Find substitutes</button>}
      {kind==="product"&&Array.isArray(p.distributors)&&p.distributors.length>0&&<div className="product-distributor-list"><b>Distributors for this product</b>{p.distributors.map((d:any)=><div className="product-distributor-row" key={d.account_id}><div className="product-distributor-identity">{d.logo_url?<img src={d.logo_url} alt=""/>:<span>{String(d.display_name||d.legal_business_name||"D").slice(0,1)}</span>}<div><strong>{d.display_name||d.legal_business_name}</strong>{d.is_sponsored&&<span className="public-sponsored-label">Sponsored</span>}<small>{[d.business_city_name,d.business_district_name,d.business_state_name].filter(Boolean).join(", ")+(d.service_districts?" · District coverage: "+d.service_districts:(d.service_pincodes?" · Service PINs "+d.service_pincodes:""))||"Location not listed"}</small></div></div><div className="product-distributor-actions">{(d.public_phone||d.contact_mobile)&&<a href={"tel:"+(d.public_phone||d.contact_mobile)} onClick={()=>{void trackDistributorEvent(d.account_id,"call_click",p.id);}}>Call</a>}{(d.public_whatsapp||d.public_phone||d.contact_mobile)&&<a target="_blank" rel="noreferrer" href={"https://wa.me/"+String(d.public_whatsapp||d.public_phone||d.contact_mobile).replace(/\D/g,"")} onClick={()=>{void trackDistributorEvent(d.account_id,"whatsapp_click",p.id);}}>WhatsApp</a>}<button type="button" onClick={async()=>{const number=d.public_phone||d.contact_mobile;if(number){try{await navigator.clipboard.writeText(number);await trackDistributorEvent(d.account_id,"copy_click",p.id);}catch{}}}}>Copy number</button><button type="button" onClick={async()=>{const explanation=window.prompt("Why is this distributor-to-product relationship incorrect? (Optional details)");if(explanation===null)return;try{await submitDirectoryDispute(null,{entity_type:"distributor_mapping",reason:"not_authorised",product_id:p.id,account_id:d.account_id,explanation});setSearchError("Report submitted for review. The distributor listing remains unchanged until an administrator reviews it.");}catch(e){setSearchError(e instanceof Error?e.message:"Could not submit the report.");}}}>Report</button></div></div>)}</div>}
      </article>})}</section>}
    {selectedProduct&&<section className="public-substitute-panel"><p className="eyebrow">COMPOSITION MATCH</p><h2>Substitutes for {selectedProduct.name}</h2><p>{Array.isArray(selectedProduct.structured_composition)&&selectedProduct.structured_composition.length?selectedProduct.structured_composition.map((x:any)=>`${x.ingredient_name} ${x.strength_value??""} ${x.strength_unit||""}`).join(" + "):selectedProduct.composition||"Structured composition is not available."}</p>{substituteLoading?<p>Checking exact composition matches…</p>:substitutes.length===0?<p>No verified substitute with the same complete composition and exact strengths is currently listed.</p>:substitutes.map((p:any)=><article className="public-product-card" key={p.product_id}><div><b>{p.product_name}</b><small>{p.company_name}</small><p>{p.composition}</p></div><span className="public-verified-label">Verified</span></article>)}</section>}
</main><footer className="public-footer">Pharma Grid · Gujarat first, designed to expand across India</footer></div>;
}

const normalizeStateName = (value:string) => value.toLowerCase().replace(/&/g,"and").replace(/[^a-z]/g,"");
const INDIA_CITIES_BY_STATE: Record<string,string[]> = {
  "Andaman and Nicobar Islands":["Port Blair","Diglipur","Mayabunder","Rangat","Car Nicobar"],
  "Andhra Pradesh":["Visakhapatnam","Vijayawada","Guntur","Nellore","Kurnool","Tirupati","Rajahmundry","Kakinada","Anantapur","Kadapa","Eluru","Ongole","Srikakulam","Vizianagaram","Machilipatnam"],
  "Arunachal Pradesh":["Itanagar","Naharlagun","Pasighat","Tawang","Ziro","Bomdila","Tezu","Roing"],
  "Assam":["Guwahati","Silchar","Dibrugarh","Jorhat","Nagaon","Tinsukia","Tezpur","Bongaigaon","Dhubri","Sivasagar","Diphu","North Lakhimpur"],
  "Bihar":["Patna","Gaya","Bhagalpur","Muzaffarpur","Darbhanga","Purnia","Bihar Sharif","Arrah","Begusarai","Katihar","Munger","Chhapra","Samastipur","Hajipur"],
  "Chandigarh":["Chandigarh"],
  "Chhattisgarh":["Raipur","Bhilai","Bilaspur","Korba","Durg","Rajnandgaon","Raigarh","Jagdalpur","Ambikapur","Dhamtari"],
  "Dadra and Nagar Haveli and Daman and Diu":["Daman","Diu","Silvassa"],
  "Delhi":["New Delhi","Delhi","Dwarka","Rohini","Narela","Najafgarh"],
  "Goa":["Panaji","Margao","Vasco da Gama","Mapusa","Ponda","Bicholim","Curchorem","Canacona"],
  "Gujarat":["Ahmedabad","Surat","Vadodara","Rajkot","Bhavnagar","Jamnagar","Junagadh","Gandhinagar","Anand","Nadiad","Mehsana","Morbi","Surendranagar","Bharuch","Navsari","Valsad","Vapi","Godhra","Palanpur","Patan","Himmatnagar","Amreli","Porbandar","Veraval","Dwarka","Bhuj","Gandhidham","Anjar","Mundra","Mandvi","Nakhatrana","Bhachau","Rapar","Kutch","Keshod","Jetpur","Gondal","Dhoraji","Kalol","Sanand","Dholka","Bavla","Deesa","Dahod","Modasa","Botad","Wadhwan","Una","Sidhpur","Visnagar","Unjha","Chhota Udepur","Vyara","Songadh","Ahwa"],
  "Haryana":["Gurugram","Faridabad","Panipat","Ambala","Hisar","Rohtak","Karnal","Sonipat","Yamunanagar","Panchkula","Rewari","Bhiwani","Sirsa","Kurukshetra"],
  "Himachal Pradesh":["Shimla","Dharamshala","Mandi","Solan","Kullu","Manali","Hamirpur","Una","Bilaspur","Chamba","Nahan"],
  "Jammu and Kashmir":["Srinagar","Jammu","Anantnag","Baramulla","Udhampur","Kathua","Sopore","Rajouri","Pulwama","Kupwara"],
  "Jharkhand":["Ranchi","Jamshedpur","Dhanbad","Bokaro","Deoghar","Hazaribagh","Giridih","Ramgarh","Medininagar","Phusro","Chaibasa"],
  "Karnataka":["Bengaluru","Mysuru","Mangaluru","Hubballi","Dharwad","Belagavi","Kalaburagi","Davangere","Ballari","Vijayapura","Shivamogga","Tumakuru","Udupi","Hassan","Bidar","Raichur","Kolar","Chitradurga"],
  "Kerala":["Thiruvananthapuram","Kochi","Kozhikode","Thrissur","Kollam","Kannur","Alappuzha","Kottayam","Palakkad","Malappuram","Kasaragod","Pathanamthitta","Thalassery"],
  "Ladakh":["Leh","Kargil"],
  "Lakshadweep":["Kavaratti","Agatti","Amini","Andrott","Minicoy"],
  "Madhya Pradesh":["Bhopal","Indore","Jabalpur","Gwalior","Ujjain","Sagar","Dewas","Satna","Ratlam","Rewa","Burhanpur","Khandwa","Chhindwara","Shivpuri","Vidisha","Mandsaur"],
  "Maharashtra":["Mumbai","Pune","Nagpur","Nashik","Thane","Navi Mumbai","Chhatrapati Sambhajinagar","Solapur","Kolhapur","Amravati","Nanded","Sangli","Jalgaon","Akola","Latur","Dhule","Ahmednagar","Satara","Ratnagiri","Panvel","Malegaon","Ichalkaranji"],
  "Manipur":["Imphal","Thoubal","Bishnupur","Churachandpur","Kakching","Ukhrul"],
  "Meghalaya":["Shillong","Tura","Jowai","Nongstoin","Williamnagar","Baghmara"],
  "Mizoram":["Aizawl","Lunglei","Saiha","Champhai","Kolasib","Serchhip"],
  "Nagaland":["Kohima","Dimapur","Mokokchung","Tuensang","Wokha","Mon","Zunheboto"],
  "Odisha":["Bhubaneswar","Cuttack","Rourkela","Berhampur","Sambalpur","Puri","Balasore","Baripada","Bhadrak","Jharsuguda","Angul","Jeypore","Rayagada"],
  "Puducherry":["Puducherry","Karaikal","Mahe","Yanam"],
  "Punjab":["Ludhiana","Amritsar","Jalandhar","Patiala","Bathinda","Mohali","Pathankot","Hoshiarpur","Moga","Batala","Kapurthala","Firozpur","Sangrur"],
  "Rajasthan":["Jaipur","Jodhpur","Udaipur","Kota","Ajmer","Bikaner","Alwar","Bhilwara","Sikar","Bharatpur","Sri Ganganagar","Pali","Barmer","Chittorgarh","Kishangarh","Tonk"],
  "Sikkim":["Gangtok","Namchi","Gyalshing","Mangan","Rangpo","Jorethang"],
  "Tamil Nadu":["Chennai","Coimbatore","Madurai","Tiruchirappalli","Salem","Tiruppur","Erode","Vellore","Thoothukudi","Tirunelveli","Dindigul","Thanjavur","Hosur","Nagercoil","Kanchipuram","Karur"],
  "Telangana":["Hyderabad","Warangal","Karimnagar","Nizamabad","Khammam","Ramagundam","Mahbubnagar","Siddipet","Suryapet","Adilabad","Nalgonda"],
  "Tripura":["Agartala","Udaipur","Dharmanagar","Kailasahar","Belonia","Ambassa"],
  "Uttar Pradesh":["Lucknow","Kanpur","Ghaziabad","Agra","Varanasi","Meerut","Prayagraj","Bareilly","Aligarh","Moradabad","Gorakhpur","Noida","Firozabad","Jhansi","Mathura","Saharanpur","Ayodhya","Gonda","Etawah","Sitapur"],
  "Uttarakhand":["Dehradun","Haridwar","Roorkee","Haldwani","Rudrapur","Kashipur","Rishikesh","Nainital","Pithoragarh","Almora"],
  "West Bengal":["Kolkata","Howrah","Durgapur","Asansol","Siliguri","Bardhaman","Kharagpur","Haldia","Malda","Jalpaiguri","Darjeeling","Krishnanagar","Berhampore"]
};

function DistributorWorkspace({step,setStep,onSwitch,onNotice,notice,session,onSessionChange,inviteCallbackError}:{step:number;setStep:(n:number)=>void;onSwitch:(w:Workspace)=>void;onNotice:(s:string)=>void;notice:string;session:AuthSession|null;onSessionChange:(session:AuthSession|null)=>void;inviteCallbackError?:string}) {
  const [whatsappSameAsMobile,setWhatsappSameAsMobile] = useState(true);
  const [portalMode,setPortalMode] = useState<"register"|"login">("register");
  const [authEmail,setAuthEmail] = useState("");
  const [authPassword,setAuthPassword] = useState("");
  const [authPasswordConfirm,setAuthPasswordConfirm] = useState("");
  const [showAuthPassword,setShowAuthPassword] = useState(false);
  const [showAuthConfirm,setShowAuthConfirm] = useState(false);
  const [showInvitePassword,setShowInvitePassword] = useState(false);
  const [showInviteConfirm,setShowInviteConfirm] = useState(false);
  const [authBusy,setAuthBusy] = useState(false);
  const [authMessage,setAuthMessage] = useState("");
  const [authError,setAuthError] = useState("");
  const [invitePassword,setInvitePassword] = useState("");
  const [invitePasswordConfirm,setInvitePasswordConfirm] = useState("");
  const [invitePasswordBusy,setInvitePasswordBusy] = useState(false);
  const [invitePasswordDone,setInvitePasswordDone] = useState(false);
  const [form,setForm] = useState({businessName:"",gstin:"",drugLicence:"",contact:"",mobile:"",whatsapp:"",email:"",address:""});
  const [publicEmail,setPublicEmail] = useState("");
  const updateForm = (key:keyof typeof form,value:string) => setForm(current=>({...current,[key]:value}));
  const [applicationSubmitted,setApplicationSubmitted] = useState(false);
  const [existingWorkspace,setExistingWorkspace] = useState<any>(null);
  const [workspaceLoading,setWorkspaceLoading] = useState(false);
  const [workspaceCheckedFor,setWorkspaceCheckedFor] = useState<string|null>(null);
  const [workspaceError,setWorkspaceError] = useState("");
  const [dashboardTab,setDashboardTab] = useState<"overview"|"profile"|"documents"|"distributorships"|"catalogue"|"coverage"|"analytics"|"notifications"|"support"|"settings">("overview");
  const [dismissedNotificationIds,setDismissedNotificationIds]=useState<string[]>([]);
  const [readNotificationIds,setReadNotificationIds]=useState<string[]>([]);
  const notificationAccountId=existingWorkspace?.account?.id;
  useEffect(()=>{if(!notificationAccountId)return;const key="pharmagrid-distributor-notifications-"+notificationAccountId;try{setDismissedNotificationIds(JSON.parse(localStorage.getItem(key+":dismissed")||"[]"));setReadNotificationIds(JSON.parse(localStorage.getItem(key+":read")||"[]"));}catch{setDismissedNotificationIds([]);setReadNotificationIds([]);}},[notificationAccountId]);
  useEffect(()=>{if(dashboardTab!=="notifications"||!notificationAccountId||!existingWorkspace?.account)return;const account=existingWorkspace.account;const application=existingWorkspace.application;const claims=existingWorkspace.claims||[];const activityClaims=claims.filter((claim:any)=>["approved","rejected","correction_requested"].includes(claim.status));const duplicate=!!(application?.review_note&&account.review_note&&application.review_note.trim()===account.review_note.trim()&&application.status===account.account_status);const ids=[...(account.review_note?["account-review-"+(account.reviewed_at||account.updated_at||"current")]:[]),...(application?.review_note&&!duplicate?["application-review-"+(application.reviewed_at||application.updated_at||"current")]:[]),...activityClaims.map((claim:any)=>"claim-"+claim.id+"-"+(claim.reviewed_at||claim.updated_at||claim.status))];setReadNotificationIds(current=>{const next=Array.from(new Set([...current,...ids]));try{localStorage.setItem("pharmagrid-distributor-notifications-"+notificationAccountId+":read",JSON.stringify(next));}catch{}return next;});},[dashboardTab,notificationAccountId,existingWorkspace]);
  const [catalogueBusy,setCatalogueBusy]=useState(false);
  const [catalogueMessage,setCatalogueMessage]=useState("");
  const [catalogueSearch,setCatalogueSearch]=useState("");
  const [catalogueAppliedSearch,setCatalogueAppliedSearch]=useState("");
  const [profileDraft,setProfileDraft]=useState<any>({});
  const [profileBusy,setProfileBusy]=useState(false);
  const [myDocuments,setMyDocuments]=useState<any[]>([]);
  const [documentFile,setDocumentFile]=useState<File|null>(null);
  const [documentType,setDocumentType]=useState<"gst_certificate"|"drug_licence"|"other">("gst_certificate");
  const [documentLabel,setDocumentLabel]=useState("");const [documentNumber,setDocumentNumber]=useState("");const [documentExpiry,setDocumentExpiry]=useState("");
  const [documentBusy,setDocumentBusy]=useState(false);const [documentDeleteBusy,setDocumentDeleteBusy]=useState<string|null>(null);const [documentMessage,setDocumentMessage]=useState("");
  const [profileMessage,setProfileMessage]=useState("");
  const [logoBusy,setLogoBusy]=useState(false);
  const [portfolioMode,setPortfolioMode]=useState<"existing"|"new">("existing");
  const [portfolioAddOpen,setPortfolioAddOpen]=useState(false);
  const [proposalRows,setProposalRows]=useState<CsvImportRow[]>([]);
  const [proposalFileName,setProposalFileName]=useState("");
  const [proposalMatchBusy,setProposalMatchBusy]=useState(false);
  const [proposalBatchBusy,setProposalBatchBusy]=useState(false);
  const [proposalMatchMessage,setProposalMatchMessage]=useState("");
  const [myProposals,setMyProposals]=useState<any[]>([]);
  const [portfolioScope,setPortfolioScope]=useState<"company"|"division"|"brand"|"product">("product");
  const [portfolioQuery,setPortfolioQuery]=useState("");
  const [portfolioParent,setPortfolioParent]=useState("");
  const [portfolioResults,setPortfolioResults]=useState<any[]>([]);
  const [portfolioSelected,setPortfolioSelected]=useState<any[]>([]);
  const [portfolioBusy,setPortfolioBusy]=useState(false);
  const [portfolioMessage,setPortfolioMessage]=useState("");
  const [serviceDistricts,setServiceDistricts]=useState<Array<{district_name:string;state_name:string;pincode_count:number}>>([]);
  const [serviceDistrict,setServiceDistrict]=useState("");
  const [serviceBusy,setServiceBusy]=useState(false);
  const [serviceMessage,setServiceMessage]=useState("");
  const [currentPassword,setCurrentPassword]=useState("");
  const [newPassword,setNewPassword]=useState("");
  const [confirmNewPassword,setConfirmNewPassword]=useState("");
  const [passwordBusy,setPasswordBusy]=useState(false);
  const [passwordMessage,setPasswordMessage]=useState("");

  useEffect(()=>{
    let cancelled=false;
    if(!session){setExistingWorkspace(null);setWorkspaceLoading(false);setWorkspaceCheckedFor(null);setWorkspaceError("");return;}
    setWorkspaceLoading(true);setWorkspaceCheckedFor(null);setWorkspaceError("");
    fetchMyDistributorWorkspace(session).then(data=>{if(!cancelled)setExistingWorkspace(data);}).catch(error=>{if(!cancelled)setWorkspaceError(error instanceof Error?error.message:"Could not load your distributor account.");}).finally(()=>{if(!cancelled){setWorkspaceLoading(false);setWorkspaceCheckedFor(session.user.id);}});
    return ()=>{cancelled=true;};
  },[session?.user.id]);

  useEffect(()=>{
    const accountId=existingWorkspace?.account?.id;
    if(!accountId||!session)return;
    fetchMyDirectoryEntryProposals(session,accountId).then(data=>setMyProposals(Array.isArray(data)?data:[])).catch(()=>setMyProposals([]));
  },[existingWorkspace?.account?.id,session?.user.id]);

  useEffect(()=>{const id=existingWorkspace?.account?.id;if(!id||!session){setMyDocuments([]);return;}fetchMyDistributorDocuments(session,id).then(rows=>setMyDocuments(Array.isArray(rows)?rows:[])).catch(()=>setMyDocuments([]));},[existingWorkspace?.account?.id,session?.user.id]);
  useEffect(()=>{if(!session||!existingWorkspace?.account?.id){setServiceDistricts([]);return;}fetchVerifiedServiceAreaDistricts(session).then(rows=>setServiceDistricts(rows)).catch(()=>setServiceDistricts([]));},[session?.user.id,existingWorkspace?.account?.id]);

  useEffect(()=>{
    const account=existingWorkspace?.account;
    const profile=existingWorkspace?.profile||{};
    if(!account)return;
    setProfileDraft({
      businessName:account.legal_business_name||"",gstin:account.gstin||"",drugLicence:account.drug_license_number||"",
      contact:account.contact_person||"",mobile:account.contact_mobile||"",address:account.business_address||"",
      publicPhone:profile.public_phone||account.contact_mobile||"",publicContactPerson:profile.public_contact_person||"",publicContactPersonPhone:profile.public_contact_person_phone||"",whatsapp:profile.public_whatsapp||"",
      publicEmail:profile.public_email||"",publicAddress:profile.public_address||account.business_address||"",
      website:profile.website_url||"",description:profile.business_description||"",
      publicListingEnabled:profile.public_listing_enabled!==false
    });
  },[existingWorkspace?.account?.id,existingWorkspace?.account?.updated_at,existingWorkspace?.profile?.updated_at]);
  const [csvRows,setCsvRows] = useState<CsvImportRow[]>([]);
  const [csvFileName,setCsvFileName] = useState("");
  const [csvStatus,setCsvStatus] = useState("");
  const [csvMatchBusy,setCsvMatchBusy] = useState(false);
  const [claimDirectoryMatches,setClaimDirectoryMatches] = useState<Record<string,{query:string;rows:any[];loading:boolean;error:string}>>({});
  const claimSearchTimers = useRef<Record<string,ReturnType<typeof setTimeout>>>({});
  const csvAddedKeys = useRef<Set<string>>(new Set());
  const [cityQuery,setCityQuery] = useState("");
  const [businessCityOther,setBusinessCityOther] = useState("");
  const [claims,setClaims] = useState<DistributorshipClaim[]>([{id:"claim-1",level:"Product",company:"",division:"",brand:"",product:""}]);
  const [businessPin,setBusinessPin] = useState("");
  const [businessDistrict,setBusinessDistrict] = useState("");
  const [businessState,setBusinessState] = useState("");
  const [pinStatus,setPinStatus] = useState("");
  const updateClaim = (id:string,key:keyof Omit<DistributorshipClaim,"id">,value:string) => setClaims(items=>items.map(item=>item.id===id?{...item,[key]:value}:item));
  const addClaim = () => setClaims(items=>[...items,{id:"claim-"+Date.now(),level:"Product",company:"",division:"",brand:"",product:""}]);
  const applyClaimDirectoryMatch = (claimId:string,scope:"company"|"division"|"brand"|"product",match:any) => {
    setClaims(items=>items.map(item=>{
      if(item.id!==claimId)return item;
      if(scope==="company")return {...item,company:match.name,linkedCompanyId:match.id,linkedDivisionId:undefined,linkedBrandId:undefined,linkedProductId:undefined};
      if(scope==="division")return {...item,division:match.name,company:match.companies?.name||item.company,linkedCompanyId:item.linkedCompanyId||match.company_id||match.subsidiary_company_id||undefined,linkedDivisionId:match.id,linkedBrandId:undefined,linkedProductId:undefined};
      if(scope==="brand")return {...item,brand:match.name,division:match.divisions?.name||item.division,company:match.companies?.name||item.company,linkedCompanyId:item.linkedCompanyId||match.company_id||match.subsidiary_company_id||undefined,linkedDivisionId:item.linkedDivisionId||match.division_id||undefined,linkedBrandId:match.id,linkedProductId:undefined};
      return {...item,product:match.name,company:match.companies?.name||item.company,division:match.divisions?.name||item.division,brand:match.brands?.name||item.brand,linkedCompanyId:match.company_id||match.subsidiary_company_id||undefined,linkedDivisionId:match.division_id||undefined,linkedBrandId:match.brand_id||undefined,linkedProductId:match.id};
    }));
  };
  const searchClaimDirectory = (claimId:string,scope:"company"|"division"|"brand"|"product",term:string) => {
    const key=claimId+":"+scope;
    const clean=term.trim();
    if(claimSearchTimers.current[key])clearTimeout(claimSearchTimers.current[key]);
    if(clean.length<2){setClaimDirectoryMatches(current=>({...current,[key]:{query:clean,rows:[],loading:false,error:""}}));return;}
    setClaimDirectoryMatches(current=>({...current,[key]:{query:clean,rows:[],loading:true,error:""}}));
    claimSearchTimers.current[key]=setTimeout(async()=>{
      try{
        if(!session)throw new Error("Sign in to search the live directory.");
        const rows=await searchDistributorDirectory(session,scope,clean);
        const results=Array.isArray(rows)?rows:[];
        setClaimDirectoryMatches(current=>({...current,[key]:{query:clean,rows:results,loading:false,error:""}}));
        const exact=exactDirectoryMatch(results,clean);
        if(exact)applyClaimDirectoryMatch(claimId,scope,exact);
      }catch(error){
        setClaimDirectoryMatches(current=>({...current,[key]:{query:clean,rows:[],loading:false,error:error instanceof Error?error.message:"Directory search failed."}}));
      }
    },300);
  };
  useEffect(()=>()=>{Object.values(claimSearchTimers.current).forEach(timer=>clearTimeout(timer));},[]);
  const downloadSampleCsv = () => { const content = "Parent Company,Subsidiary Company,Division,Brand,Product Name\r\nExample Pharma Group,Example Pharma Ltd,General Medicines,Example Brand,Example 500 mg Tablet\r\nExample Pharma Group,Example Pharma Ltd,General Medicines,Example Brand,Example 250 mg Syrup\r\nExample Pharma Group,Example Pharma Ltd,Speciality Division,Another Brand,Example Injection"; const blob = new Blob([content],{type:"text/csv;charset=utf-8;"}); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href=url; link.download="pharma-grid-distributorship-template.csv"; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url); };
  const handleCsvFile = async (file?:File) => {
    if(!file)return;
    if(!file.name.toLowerCase().endsWith(".csv")){setCsvStatus("Please select a CSV file. Excel upload will be added separately.");return;}
    try {const parsed=parseDistributorCsv(await file.text());if(!parsed.length){setCsvStatus("No data rows found. Check the five-column CSV format.");return;}setCsvRows(parsed);setCsvFileName(file.name);setClaims(current=>current.filter(claim=>[claim.company,claim.division,claim.brand,claim.product].some(value=>value.trim())));setCsvStatus(parsed.length+" rows loaded. Empty manual-entry cards were cleared automatically. Select Check only — no upload to compare this file.");}
    catch {setCsvStatus("Could not read this file. Save it as UTF-8 CSV and retry.");}
  };
  const fetchCsvRows = async () => {
    if(!csvRows.length||csvMatchBusy)return;
    setCsvMatchBusy(true);setCsvStatus("Checking uploaded rows against the live Pharma Grid directory…");
    try{
      const unique=(values:string[])=>[...new Set(values.map(v=>v.trim()).filter(v=>v.length>=2))];
      const productTerms=unique(csvRows.map(r=>r.product));
      const companyTerms=unique(csvRows.flatMap(r=>[r.parentCompany,r.subsidiaryCompany]));
      const divisionTerms=unique(csvRows.map(r=>r.division));
      const brandTerms=unique(csvRows.map(r=>r.brand));
      const batch=async(scope:"company"|"division"|"brand"|"product",terms:string[])=>{
        const chunks:string[][]=[];for(let i=0;i<terms.length;i+=12)chunks.push(terms.slice(i,i+12));
        const output:any[]=[];
        for(const chunk of chunks){const rows=await searchDistributorDirectoryBatch(session!,scope,chunk);if(Array.isArray(rows))output.push(...rows);}
        return output;
      };
      if(!session)throw new Error("Sign in to check the live directory.");
      const [products,companies,divisions,brands]=await Promise.all([
        batch("product",productTerms),batch("company",companyTerms),batch("division",divisionTerms),batch("brand",brandTerms)
      ]);
      const next=csvRows.map((row,index)=>{
        const companyKey=normaliseDirectoryText(row.subsidiaryCompany||row.parentCompany);
        const productKey=normaliseDirectoryText(row.product);
        const key=companyKey&&productKey?companyKey+"|"+productKey:"";
        const priorIndex=csvRows.slice(0,index).findIndex(item=>key&&normaliseDirectoryText(item.subsidiaryCompany||item.parentCompany)+"|"+normaliseDirectoryText(item.product)===key);
        const duplicate=!!key&&priorIndex>=0;
        const duplicateOf=duplicate?priorIndex+1:undefined;
        const companyText=row.subsidiaryCompany||row.parentCompany;
        const company=exactDirectoryMatch(companies,companyText);
        const division=exactDirectoryMatch(divisions,row.division);
        const brand=exactDirectoryMatch(brands,row.brand);
        const productCandidates=products.map((item:any)=>({...item,matchScore:directorySimilarity(row.product,item.name||"")})).filter((item:any)=>item.matchScore>=0.7).sort((a:any,b:any)=>b.matchScore-a.matchScore);
        const exactProducts=productCandidates.filter((item:any)=>normaliseDirectoryText(item.name)===normaliseDirectoryText(row.product));
        const candidatePool=exactProducts.length?exactProducts:productCandidates;
        const identityConflicts=(candidate:any)=>{
          const submitted=parseProductIdentity(row.product);
          const existing=parseProductIdentity(candidate.name||"",{dosageForm:candidate.dosage_form||null,releaseType:candidate.release_type||null,composition:candidate.composition||null,productVariant:candidate.product_variant||null});
          return (submitted.strengths.length&&existing.strengths.length&&submitted.strengths.join("|")!==existing.strengths.join("|"))
            ||(submitted.dosageForm&&existing.dosageForm&&submitted.dosageForm!==existing.dosageForm)
            ||(submitted.releaseType!==existing.releaseType&&(submitted.releaseType||existing.releaseType))
            ||(submitted.composition&&existing.composition&&submitted.composition!==existing.composition)
            ||(submitted.pack&&existing.pack&&JSON.stringify(submitted.pack)!==JSON.stringify(existing.pack));
        };
        const safeCandidates=candidatePool.filter((item:any)=>!identityConflicts(item)).slice(0,12);
        const soleCandidate=safeCandidates.length===1?safeCandidates[0]:undefined;
        const soleCompany=soleCandidate?.companies?.name||"";
        const soleCompanyMismatch=!!(soleCandidate&&companyText&&soleCompany&&normaliseDirectoryText(companyText)!==normaliseDirectoryText(soleCompany));
        // A product match under another company is a candidate, never an automatic
        // cross-company link. The user must explicitly select the master record.
        const autoLink=!!(soleCandidate&&!soleCompanyMismatch);
        const product=autoLink?soleCandidate:undefined;
        const productCompany=product?.companies?.name||"";
        const companyMismatch=!!(soleCandidate&&soleCompanyMismatch);
        const hierarchyConflict=safeCandidates.length>1;
        const matchStatus=product
          ?"Master product matched · "+product.name+(productCompany?" · canonical company: "+productCompany:"")
          :companyMismatch?"Product candidate found under "+soleCompany+"; select the master product to use its canonical company"
          :hierarchyConflict?"Multiple matching products — select the correct master product and canonical company"
          :row.product?"No suitable master product match"+(company?" · company found: "+company.name:"")+" — new product review required"
          :company?"Existing live company · "+company.name
          :division?"Existing live division · "+division.name
          :brand?"Existing live brand · "+brand.name
          :"New / not matched · administrator review required";
        const canLinkProduct=!!product;
        return {
          ...row,duplicate,duplicateOf,productCandidates:safeCandidates,
          selectedProductId:product?String(product.id):"",
          selectedProductName:product?.name||"",
          matchedProduct:canLinkProduct,directoryMatch:product?.name,
          matchedProductId:canLinkProduct?product.id:undefined,
          matchedCompanyId:canLinkProduct?(product.company_id||product.subsidiary_company_id):company?.id,
          matchedDivisionId:canLinkProduct?product.division_id:division?.id,
          matchedBrandId:canLinkProduct?product.brand_id:brand?.id,
          matchedCompanyName:productCompany||company?.name||row.subsidiaryCompany||row.parentCompany,
          matchedDivisionName:product?.divisions?.name||division?.name||row.division,
          matchedBrandName:product?.brands?.name||brand?.name||row.brand,
          matchStatus:duplicate?"Repeated upload row — same product as row "+duplicateOf:matchStatus
        };
      });
      const duplicateCount=next.filter(row=>row.duplicate).length;
      const matchedCount=next.filter(row=>!row.duplicate&&row.matchedProduct).length;
      const conflicts=next.filter(row=>!row.duplicate&&row.matchStatus?.includes("company differs")).length;
      setCsvRows(next);
      setCsvStatus("Checked "+next.length+" rows against the live published directory: "+matchedCount+" exact product match(es), "+conflicts+" company conflict(s), "+duplicateCount+" repeated upload row(s). Other rows need administrator review.");
    }catch(error){
      setCsvStatus(error instanceof Error?error.message:"Could not check the live directory. Retry the check.");
    }finally{setCsvMatchBusy(false);}
  };
  const stageCsvRows = () => {
    const checked=csvRows.some(row=>row.matchStatus);
    if(!checked){setCsvStatus("Check the CSV against the live directory before adding rows.");return;}
    const usable=csvRows.filter(r=>!r.duplicate&&(r.parentCompany||r.subsidiaryCompany||r.division||r.brand||r.product));
    const skipped=csvRows.filter(r=>r.duplicate).length;
    const keyFor=(r:CsvImportRow)=>[r.parentCompany,r.subsidiaryCompany,r.division,r.brand,r.product].map(normaliseDirectoryText).join("|");
    const existingClaimKeys=new Set(claims.map(c=>[c.company,c.division,c.brand,c.product].map(normaliseDirectoryText).join("|")));
    const valid=usable.filter(r=>!csvAddedKeys.current.has(keyFor(r))&&!existingClaimKeys.has([r.subsidiaryCompany||r.parentCompany,r.division,r.brand,r.product].map(normaliseDirectoryText).join("|")));
    const alreadyAdded=usable.length-valid.length;
    if(!valid.length){setCsvStatus(alreadyAdded+" row(s) were already added; nothing new was added. "+skipped+" repeated upload row(s) skipped.");return;}
    valid.forEach(r=>csvAddedKeys.current.add(keyFor(r)));
    const matched=valid.filter(r=>r.matchedProduct).length;
    const needsChoice=valid.filter(r=>r.productCandidates?.length&&!r.matchedProduct).length;
    setClaims(current=>[...current,...valid.map((r,i)=>({
      id:"csv-claim-"+Date.now()+"-"+i,
      level:(r.product?"Product":r.brand?"Brand":r.division?"Division":"Company") as DistributorshipClaim["level"],
      company:r.matchedProduct?(r.matchedCompanyName||r.subsidiaryCompany||r.parentCompany):(r.subsidiaryCompany||r.parentCompany),
      division:r.matchedProduct?(r.matchedDivisionName||r.division):(r.division),
      brand:r.matchedProduct?(r.matchedBrandName||r.brand):(r.brand),
      product:r.matchedProduct?(r.directoryMatch||r.product):r.product,
      linkedCompanyId:r.matchedProduct?r.matchedCompanyId:undefined,
      linkedDivisionId:r.matchedProduct?r.matchedDivisionId:undefined,
      linkedBrandId:r.matchedProduct?r.matchedBrandId:undefined,
      linkedProductId:r.matchedProduct?r.matchedProductId:undefined
    }))]);
    setCsvStatus(valid.length+" new distributorship claim(s) added: "+matched+" linked to existing live products; "+needsChoice+" row(s) have product candidates for manual selection; "+(valid.length-matched)+" unmatched or unconfirmed claim(s) remain for administrator review. "+alreadyAdded+" previously added row(s) skipped; "+skipped+" repeated upload row(s) skipped.");
  };
  const businessCityOptions = Object.entries(INDIA_CITIES_BY_STATE).filter(([state])=>!businessState || normalizeStateName(state)===normalizeStateName(businessState)).flatMap(([,cities])=>cities).sort((a,b)=>a.localeCompare(b));
  const lookupPin = async (pin:string, apply:(district:string,state:string)=>void, status:(message:string)=>void) => {
    if (!/^\d{6}$/.test(pin)) { status("Enter a valid 6-digit PIN code."); return; }
    status("Checking PIN code…");
    try {
      const result=await lookupPostalPincode(pin);
      apply(result.districtName,result.stateName);
      status("PIN verified. "+result.districtName+", "+result.stateName+".");
    } catch(error) {
      apply("","");
      status(error instanceof Error?error.message:"PIN lookup failed. Please retry.");
    }
  };
  const isInvitationActivation=new URLSearchParams(window.location.search).get("invite")==="1";
  if(session&&isInvitationActivation&&!invitePasswordDone) return <div className="portal-shell"><header className="public-header"><a className="public-brand" href="../"><img src="/Pharma%20Grid.png" alt="Pharma Grid"/><b>Pharma Grid</b></a></header><main className="portal-content"><p className="eyebrow">DISTRIBUTOR ACCOUNT ACTIVATION</p><h1>Create your Pharma Grid password</h1><p className="public-lead">Your invitation is verified. Set a private password to activate your distributor login.</p><div className="portal-card auth-card"><label>New password<div className="password-input-wrap"><input type={showInvitePassword?"text":"password"} value={invitePassword} onChange={e=>setInvitePassword(e.target.value)} autoComplete="new-password" placeholder="At least 8 characters"/><button type="button" className="password-toggle" onClick={()=>setShowInvitePassword(v=>!v)} aria-label="Toggle password visibility">{showInvitePassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label><label>Confirm new password<div className="password-input-wrap"><input type={showInviteConfirm?"text":"password"} value={invitePasswordConfirm} onChange={e=>setInvitePasswordConfirm(e.target.value)} autoComplete="new-password" placeholder="Enter the same password again"/><button type="button" className="password-toggle" onClick={()=>setShowInviteConfirm(v=>!v)} aria-label="Toggle confirmation visibility">{showInviteConfirm?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label>{authError&&<div className="auth-error">{authError}</div>}<button className="primary-button login-submit" disabled={invitePasswordBusy||invitePassword.length<8||invitePassword!==invitePasswordConfirm} onClick={async()=>{setInvitePasswordBusy(true);setAuthError("");try{await updateAccountPassword(session,invitePassword);await acceptDistributorInvitation(session);setInvitePasswordDone(true);window.history.replaceState({},document.title,window.location.pathname);setAuthMessage("Your password is set. Your distributor login is now activated.");}catch(e){setAuthError(e instanceof Error?e.message:"Could not set your password.");}finally{setInvitePasswordBusy(false);}}}>{invitePasswordBusy?"Saving password…":"Activate distributor login"} <ArrowRight size={16}/></button></div></main></div>;
  if(session&&isInvitationActivation&&invitePasswordDone) return <div className="portal-shell"><header className="public-header"><a className="public-brand" href="../"><img src="/Pharma%20Grid.png" alt="Pharma Grid"/><b>Pharma Grid</b></a></header><main className="portal-content"><p className="eyebrow">ACCOUNT ACTIVATED</p><h1>Your distributor login is ready</h1><p className="public-lead">Your email has been verified and your password has been created. You can now sign in to Pharma Grid using your registered email address.</p><div className="portal-card auth-card"><p>Signed in as <b>{session.user.email}</b></p><p>The distributor workspace is being prepared. Your business profile and distributorship approvals remain managed separately.</p><button className="primary-button login-submit" onClick={async()=>{setPortalMode("login");await signOut(session);onSessionChange(null);window.history.replaceState({},document.title,window.location.pathname+"?workspace=distributor");}}>Continue to distributor login <ArrowRight size={16}/></button></div></main></div>;
  if(!session && isInvitationActivation && inviteCallbackError) return <div className="portal-shell"><header className="public-header"><a className="public-brand" href="../"><img src="/Pharma%20Grid.png" alt="Pharma Grid"/><b>Pharma Grid</b></a></header><main className="portal-content"><p className="eyebrow">DISTRIBUTOR ACCOUNT INVITATION</p><h1>Invitation link could not be verified</h1><div className="portal-card auth-card"><div className="auth-error">{inviteCallbackError}</div><p>Ask the Pharma Grid administrator to send a fresh invitation. Do not reuse an older invitation link.</p><button className="primary-button login-submit" onClick={()=>{window.history.replaceState({},document.title,window.location.pathname);window.location.reload();}}>Return to distributor sign in</button></div></main></div>;
  if(!session) return <div className="portal-shell"><header className="public-header"><a className="public-brand" href="../"><img src="/Pharma%20Grid.png" alt="Pharma Grid"/><b>Pharma Grid</b></a><div className="public-links"><button onClick={()=>onSwitch("retailer")}>Retailer search</button><button className="outline-button" onClick={()=>onSwitch("admin")}>Admin sign in</button></div></header><main className="portal-content"><p className="eyebrow">DISTRIBUTOR PORTAL</p><h1>{portalMode==="register"?"Create your distributor login":"Welcome back"}</h1><p className="public-lead">Create one secure account to list your distribution business, submit authorised company or product relationships, and track review status.</p><section className="distributor-onboarding-intro" aria-label="Distributor registration overview"><div><b>One account. One business profile.</b><span>Register your business once, then manage distributorships and service areas from your dashboard.</span></div><div><b>What you will need</b><span>Business name, GSTIN or drug licence, contact details and business PIN code.</span></div><div><b>Clear review process</b><span>Account approval and distributorship verification are reviewed separately. You can track both after submission.</span></div></section><div className="portal-card auth-card"><div className="portal-mode-switch"><button className={portalMode==="register"?"active":""} onClick={()=>{setPortalMode("register");setAuthError("");setAuthMessage("");}}>Create account</button><button className={portalMode==="login"?"active":""} onClick={()=>{setPortalMode("login");setAuthError("");setAuthMessage("");}}>Already registered? Log in</button></div><label>Business login email *<input type="email" value={authEmail} onChange={e=>setAuthEmail(e.target.value)} autoComplete="email" placeholder="Enter your email address"/></label><label>Password *<div className="password-input-wrap"><input type={showAuthPassword?"text":"password"} value={authPassword} onChange={e=>setAuthPassword(e.target.value)} autoComplete={portalMode==="register"?"new-password":"current-password"} placeholder={portalMode==="register"?"Create a strong password":"Enter your password"}/><button type="button" className="password-toggle" onClick={()=>setShowAuthPassword(v=>!v)} aria-label="Toggle password visibility">{showAuthPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label>{portalMode==="register"&&<label>Confirm password *<div className="password-input-wrap"><input type={showAuthConfirm?"text":"password"} value={authPasswordConfirm} onChange={e=>setAuthPasswordConfirm(e.target.value)} autoComplete="new-password" placeholder="Re-enter your password"/><button type="button" className="password-toggle" onClick={()=>setShowAuthConfirm(v=>!v)} aria-label="Toggle confirmation visibility">{showAuthConfirm?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label>}{authError&&<div className="auth-error">{authError}</div>}{authMessage&&<div className="auth-message">{authMessage}</div>}<button className="primary-button login-submit" disabled={authBusy||!authEmail.trim()||authPassword.length<8||(portalMode==="register"&&authPassword!==authPasswordConfirm)} onClick={async()=>{setAuthBusy(true);setAuthError("");setAuthMessage("");try{if(portalMode==="register"){const result=await signUpWithEmail(authEmail,authPassword);if(result.session){onSessionChange(result.session);setForm(current=>({...current,email:result.session!.user.email||authEmail}));setAuthMessage("Account created. Continue with your distributor business registration.");}else{setPortalMode("login");setAuthMessage("Account created. Check your email for the confirmation link, then return here and log in.");}}else{const next=await signInWithEmail(authEmail,authPassword);onSessionChange(next);setForm(current=>({...current,email:next.user.email||authEmail}));}}catch(e){setAuthError(e instanceof Error?e.message:"Authentication failed. Please try again.");}finally{setAuthBusy(false);}}}>{authBusy?"Please wait…":portalMode==="register"?"Create secure account":"Log in"} <ArrowRight size={16}/></button>{portalMode==="login"&&<button className="text-button" disabled={authBusy||!authEmail.trim()} onClick={async()=>{setAuthBusy(true);setAuthError("");setAuthMessage("");try{await sendPasswordRecoveryEmail(authEmail,"https://pharmagrid.online/distributor/");setAuthMessage("Password reset email sent. Check your inbox and spam folder, then open the newest reset link.");}catch(e){setAuthError(e instanceof Error?e.message:"Could not send the password reset email.");}finally{setAuthBusy(false);}}}>Forgot password?</button>}{portalMode==="register"&&authPasswordConfirm.length>0&&authPassword!==authPasswordConfirm&&<div className="auth-error">The passwords do not match.</div>}<p className="login-footnote">Use an email address you can access. If email confirmation is enabled, verify your inbox before logging in. Your account and distributorship claims are reviewed separately.</p></div></main></div>;
  if(session&&(workspaceLoading||workspaceCheckedFor!==session.user.id))return <div className="portal-shell"><header className="public-header"><a className="public-brand" href="../"><img src="/Pharma%20Grid.png" alt="Pharma Grid"/><b>Pharma Grid</b></a></header><main className="portal-content"><p className="eyebrow">DISTRIBUTOR PORTAL</p><h1>Loading your business workspace</h1><p className="public-lead">Checking your existing registration and distributorship submissions…</p></main></div>;
  if(session&&workspaceError)return <div className="portal-shell"><header className="public-header"><a className="public-brand" href="../"><img src="/Pharma%20Grid.png" alt="Pharma Grid"/><b>Pharma Grid</b></a></header><main className="portal-content"><p className="eyebrow">DISTRIBUTOR PORTAL</p><h1>We could not load your business workspace</h1><div className="portal-card"><div className="auth-error">{workspaceError}</div><button className="outline-button" onClick={()=>window.location.reload()}>Retry</button></div></main></div>;
  if(session&&existingWorkspace?.account){
    const account=existingWorkspace.account;
    const application=existingWorkspace.application;
    const claims=existingWorkspace.claims||[];
    const profile=existingWorkspace.profile||{};
    const statusLabel=(value:string)=>String(value||"pending").replace(/_/g," ").replace(/\\b\\w/g,(c:string)=>c.toUpperCase());
    const excludedProductIds=new Set<string>((existingWorkspace.excludedProductIds||[]).map((id:any)=>String(id)));
    const approvedCatalogueClaims=claims.filter((claim:any)=>claim.status==="approved"&&(claim.covered_products||[]).length>0);
    const saveCatalogueProducts=async(productIds:string[],isAvailable:boolean)=>{
      const uniqueIds=[...new Set(productIds.filter(Boolean))];
      if(!uniqueIds.length)return;
      setCatalogueBusy(true);setCatalogueMessage("");
      try{
        await setMyDistributorProductAvailability(session,account.id,uniqueIds,isAvailable);
        const fresh=await fetchMyDistributorWorkspace(session);
        setExistingWorkspace(fresh);
        setCatalogueMessage(isAvailable?"Selected products are now included in your catalogue.":"Selected products are now excluded from your catalogue.");
      }catch(error){setCatalogueMessage(error instanceof Error?error.message:"Could not update product availability.");}
      finally{setCatalogueBusy(false);}
    };
    const approvedClaims=claims.filter((claim:any)=>claim.status==="approved").length;
    const pendingClaims=claims.filter((claim:any)=>claim.status==="pending").length;
    const activityClaims=claims.filter((claim:any)=>["approved","rejected","correction_requested"].includes(claim.status));
    const duplicateApplicationReview=!!(application?.review_note&&account.review_note&&application.review_note.trim()===account.review_note.trim()&&application.status===account.account_status);
    const showApplicationReview=!!application?.review_note&&!duplicateApplicationReview;
    const notificationEntries=[...(account.review_note?[{id:"account-review-"+(account.reviewed_at||account.updated_at||"current")}]:[]),...(showApplicationReview?[{id:"application-review-"+(application.reviewed_at||application.updated_at||"current")}]:[]),...activityClaims.map((claim:any)=>({id:"claim-"+claim.id+"-"+(claim.reviewed_at||claim.updated_at||claim.status)}))];
    const visibleNotificationIds=notificationEntries.map(item=>item.id).filter(id=>!dismissedNotificationIds.includes(id));
    const notificationCount=visibleNotificationIds.filter(id=>!readNotificationIds.includes(id)).length;
    const visibleActivityClaims=activityClaims.filter((claim:any)=>!dismissedNotificationIds.includes("claim-"+claim.id+"-"+(claim.reviewed_at||claim.updated_at||claim.status)));
    const showAccountReview=!!account.review_note&&!dismissedNotificationIds.includes("account-review-"+(account.reviewed_at||account.updated_at||"current"));
    const showVisibleApplicationReview=showApplicationReview&&!dismissedNotificationIds.includes("application-review-"+(application.reviewed_at||application.updated_at||"current"));
    const dismissNotification=(id:string)=>setDismissedNotificationIds(current=>{const next=Array.from(new Set([...current,id]));try{localStorage.setItem("pharmagrid-distributor-notifications-"+account.id+":dismissed",JSON.stringify(next));}catch{}return next;});
    const clearAllNotifications=()=>{const ids=notificationEntries.map(item=>item.id);setDismissedNotificationIds(current=>{const next=Array.from(new Set([...current,...ids]));try{localStorage.setItem("pharmagrid-distributor-notifications-"+account.id+":dismissed",JSON.stringify(next));}catch{}return next;});};
    const navItems:[typeof dashboardTab,string,string][]=[["overview","Overview","⌂"],["profile","Business profile","▤"],["documents","GST & Licences","▣"],["distributorships","My distributorships","✓"],["catalogue","Product catalogue","▦"],["coverage","Service areas","⌖"],["analytics","Analytics","▥"],["notifications","Notifications","♧"],["support","Help & support","?"],["settings","Account & security","⚙"]];
    const logout=async()=>{await signOut(session);onSessionChange(null);onSwitch("retailer");};
    return <div className="portal-shell distributor-dashboard-shell">
      <header className="public-header"><a className="public-brand" href="/"><img src="/Pharma%20Grid.png" alt="Pharma Grid"/><b>Pharma Grid</b></a><div className="public-links"><a className="primary-button distributor-product-search" href="/"><Search size={16}/> Search products</a><button className="outline-button" onClick={logout}>Sign out</button></div></header>
      <main className="portal-content distributor-dashboard">
        <div className="distributor-dashboard-heading"><div><p className="eyebrow">DISTRIBUTOR PORTAL</p><h1>{account.legal_business_name}</h1><p className="public-lead">Manage your business information and distributorship submissions.</p></div><span className={"dashboard-status "+(account.account_status==="approved"?"is-approved":"")}>{statusLabel(account.account_status)}</span></div>
        {account.documents_pending&&<div className="verification-override-card" role="status"><b>Account approved — documents still required</b><p>Your account access is active based on independent verification of the business details. Your GST certificate and drug licence are not yet verified. Please upload both documents by <strong>{account.documents_due_at?new Date(account.documents_due_at+"T00:00:00").toLocaleDateString("en-IN",{day:"numeric",month:"long",year:"numeric"}):"the stated deadline"}</strong>.</p><p>Open <strong>GST & Licences</strong> to upload the documents. Your account remains subject to document review.</p></div>}
        <div className="distributor-dashboard-layout">
          <aside className="distributor-dashboard-nav" aria-label="Distributor dashboard">
            <div className="dashboard-nav-account"><span className="dashboard-avatar">{profile?.logo_url?<img src={profile.logo_url} alt=""/>:String(account.legal_business_name||"D").slice(0,1).toUpperCase()}</span><div><b>{account.legal_business_name}</b><small>{session.user.email}</small></div></div>
            {navItems.map(([id,label,icon])=><button key={id} className={dashboardTab===id?"active":""} onClick={()=>setDashboardTab(id)}><span>{icon}</span>{label}{id==="distributorships"&&claims.length>0?<small>{claims.length}</small>:id==="notifications"&&notificationCount>0?<small>{notificationCount}</small>:null}</button>)}
            <button className="dashboard-logout" onClick={logout}>↗ Sign out</button>
          </aside>
          <section className="distributor-dashboard-main">
            {dashboardTab==="overview"&&<>
              <div className="dashboard-welcome"><div><h2>Welcome back, {account.contact_person||"Distributor"}</h2><p>Here is the current status of your distributor account.</p></div><span>Updated live</span></div>
              <div className="dashboard-metrics"><article><small>Account status</small><b>{statusLabel(account.account_status)}</b><span>Business registration</span></article><article><small>Distributorships</small><b>{claims.length}</b><span>{approvedClaims} approved · {pendingClaims} pending</span></article><article><small>Application</small><b>{statusLabel(application?.status||account.account_status)}</b><span>Registration review</span></article></div>
              <div className="dashboard-panel"><div className="dashboard-panel-heading"><div><h3>Recent distributorship submissions</h3><p>Track each company, division, brand or product request.</p></div><button onClick={()=>setDashboardTab("distributorships")}>View all</button></div>
                {claims.length?claims.slice(0,4).map((claim:any)=><div className="dashboard-claim-row" key={claim.id}><div><b>{claim.requested_name}</b><small>{statusLabel(claim.scope)} · {claim.requested_parent_name||"Company not specified"}</small></div><span className={"claim-status status-"+String(claim.status||"pending")}>{statusLabel(claim.status)}</span></div>):<p className="dashboard-empty">You have not submitted any distributorship claims yet.</p>}
              </div>
              <div className="dashboard-panel dashboard-profile-summary"><h3>Business details</h3><p><b>{account.contact_person}</b> · {account.contact_mobile}</p><p>{[account.business_address,account.business_city_name,account.business_district_name,account.business_state_name,account.business_pincode].filter(Boolean).join(", ")}</p><button onClick={()=>setDashboardTab("profile")}>View business profile</button></div>
            </>}

            {dashboardTab==="profile"&&<div className="dashboard-panel distributor-profile-panel">
              <div className="dashboard-panel-heading profile-panel-heading"><div><p className="eyebrow">YOUR BUSINESS IDENTITY</p><h2>Business profile</h2><p>Present a complete, professional distributor profile to retailers and keep your business information current.</p></div><span className="dashboard-status is-approved">Self-service</span></div>
              <div className="profile-identity-card"><div className="distributor-logo-editor">
                <div className="distributor-logo-preview">{profile?.logo_url?<img src={profile.logo_url} alt="Business logo"/>:<span>{String(account.legal_business_name||"D").slice(0,1).toUpperCase()}</span>}</div>
                <div><b>Company logo</b><p>PNG, JPG or WebP · Maximum 2 MB. Your logo appears on your public distributor listing.</p><label className="outline-button logo-upload-label">{logoBusy?"Uploading…":"Upload / replace logo"}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={logoBusy} onChange={async e=>{const file=e.target.files?.[0];if(!file)return;setLogoBusy(true);setProfileMessage("");try{await uploadDistributorLogo(session,account.id,file);const fresh=await fetchMyDistributorWorkspace(session);setExistingWorkspace(fresh);setProfileMessage("Company logo updated.");}catch(err){setProfileMessage(err instanceof Error?err.message:"Logo upload failed.");}finally{setLogoBusy(false);e.currentTarget.value="";}}}/></label></div>
              </div><div className="profile-identity-copy"><b>{profileDraft.businessName||account.legal_business_name}</b><span>{account.business_city_name||"Business location not set"}{account.business_state_name?", "+account.business_state_name:""}</span><small>PUBLIC DIRECTORY IDENTITY</small></div></div>
              <div className="profile-section-heading"><b>Registered business details</b><span>Legal and contact information</span></div><div className="dashboard-form-grid profile-form-grid">
                <label>Business / firm name<input value={profileDraft.businessName||""} onChange={e=>setProfileDraft((v:any)=>({...v,businessName:e.target.value}))}/></label>
                <label>Contact person<input value={profileDraft.contact||""} onChange={e=>setProfileDraft((v:any)=>({...v,contact:e.target.value}))}/></label>
                <label>Mobile number<input value={profileDraft.mobile||""} onChange={e=>setProfileDraft((v:any)=>({...v,mobile:e.target.value.replace(/[^0-9+]/g,"").slice(0,13)}))}/></label>
                <label>GSTIN<input value={profileDraft.gstin||""} maxLength={15} onChange={e=>setProfileDraft((v:any)=>({...v,gstin:e.target.value.toUpperCase().replace(/[^0-9A-Z]/g,"").slice(0,15)}))}/></label>
                <label>Drug licence number(s)<input value={profileDraft.drugLicence||""} onChange={e=>setProfileDraft((v:any)=>({...v,drugLicence:e.target.value}))}/></label>
                <label>Public contact person<input value={profileDraft.publicContactPerson||""} onChange={e=>setProfileDraft((v:any)=>({...v,publicContactPerson:e.target.value}))} placeholder="Name shown to retailers"/></label>\n                <label>Public contact person phone<input value={profileDraft.publicContactPersonPhone||""} onChange={e=>setProfileDraft((v:any)=>({...v,publicContactPersonPhone:e.target.value.replace(/[^0-9+]/g,"").slice(0,13)}))} placeholder="Optional direct number"/></label>\n                <label>Public phone<input value={profileDraft.publicPhone||""} onChange={e=>setProfileDraft((v:any)=>({...v,publicPhone:e.target.value.replace(/[^0-9+]/g,"").slice(0,13)}))}/></label>
                <label>Public WhatsApp<input value={profileDraft.whatsapp||""} onChange={e=>setProfileDraft((v:any)=>({...v,whatsapp:e.target.value.replace(/[^0-9+]/g,"").slice(0,13)}))}/></label>
                <label>Public email<input type="email" value={profileDraft.publicEmail||""} onChange={e=>setProfileDraft((v:any)=>({...v,publicEmail:e.target.value}))}/></label>
                <label>Website<input type="url" value={profileDraft.website||""} onChange={e=>setProfileDraft((v:any)=>({...v,website:e.target.value}))} placeholder="https://"/></label>
                <label className="dashboard-form-wide">Business address<textarea value={profileDraft.address||""} onChange={e=>setProfileDraft((v:any)=>({...v,address:e.target.value}))}/></label>
                <label className="dashboard-form-wide">Public listing address<textarea value={profileDraft.publicAddress||""} onChange={e=>setProfileDraft((v:any)=>({...v,publicAddress:e.target.value}))}/></label>
                <label className="dashboard-form-wide">Business description<textarea value={profileDraft.description||""} onChange={e=>setProfileDraft((v:any)=>({...v,description:e.target.value}))} placeholder="Briefly describe your distribution business"/></label>
              </div>
              <div className="profile-section-heading"><b>Public directory presence</b><span>How retailers can contact and identify your business</span></div><label className="dashboard-toggle"><input type="checkbox" checked={profileDraft.publicListingEnabled!==false} onChange={e=>setProfileDraft((v:any)=>({...v,publicListingEnabled:e.target.checked}))}/> Show my approved business listing in public search</label>
              <p className="dashboard-note">Changes to GSTIN, drug licence or registered business name automatically place the account back into review. Contact details and address changes do not change your approval status. Login email is managed separately through account security.</p>
              {profileMessage&&<p className={profileMessage.toLowerCase().includes("fail")||profileMessage.toLowerCase().includes("error")?"auth-error":"auth-message"}>{profileMessage}</p>}
              <button className="primary-button" disabled={profileBusy||!profileDraft.businessName?.trim()||!profileDraft.contact?.trim()||!profileDraft.mobile?.trim()||!profileDraft.address?.trim()} onClick={async()=>{setProfileBusy(true);setProfileMessage("");try{const fresh=await saveMyDistributorProfile(session,account.id,{legal_business_name:profileDraft.businessName.trim(),gstin:profileDraft.gstin.trim()||null,drug_license_number:profileDraft.drugLicence.trim()||null,contact_person:profileDraft.contact.trim(),contact_mobile:profileDraft.mobile.trim(),business_address:profileDraft.address.trim()},{display_name:profileDraft.businessName.trim(),public_contact_person:profileDraft.publicContactPerson.trim()||null,public_contact_person_phone:profileDraft.publicContactPersonPhone.trim()||null,public_phone:profileDraft.publicPhone.trim()||null,public_whatsapp:profileDraft.whatsapp.trim()||null,public_email:profileDraft.publicEmail.trim()||null,public_address:profileDraft.publicAddress.trim()||null,website_url:profileDraft.website.trim()||null,business_description:profileDraft.description.trim()||null,public_listing_enabled:!!profileDraft.publicListingEnabled});setExistingWorkspace(fresh);setProfileMessage(fresh.account?.account_status==="pending"?"Saved. Legal or licensing changes require administrator re-verification; your public listing is temporarily hidden.":"Business profile saved successfully.");}catch(err){setProfileMessage(err instanceof Error?err.message:"Could not save your profile.");}finally{setProfileBusy(false);}}}>{profileBusy?"Saving…":"Save business profile"}</button>
            </div>}

            {dashboardTab==="documents"&&<div className="dashboard-panel distributor-documents-panel">
<div className="dashboard-panel-heading"><div><h2>GST certificates & licences</h2><p>Upload GST, drug licence and other supporting documents for administrator verification.</p></div><span className="dashboard-status">Private documents</span></div>
<div className="document-upload-form">
<label>Document type<select value={documentType} onChange={e=>setDocumentType(e.target.value as any)}><option value="gst_certificate">GST certificate</option><option value="drug_licence">Drug licence</option><option value="other">Other business document</option></select></label>
<label>Document label<input value={documentLabel} onChange={e=>setDocumentLabel(e.target.value)} placeholder="e.g. Form 20B / Form 21B"/></label>
<label>Document / licence number<input value={documentNumber} onChange={e=>setDocumentNumber(e.target.value)} placeholder="Reference number"/></label>
<label>Expiry date (if applicable)<input type="date" value={documentExpiry} onChange={e=>setDocumentExpiry(e.target.value)}/></label>
<label className="document-file-field">Select file · PDF/JPG/PNG/WebP · max 10 MB<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={e=>setDocumentFile(e.target.files?.[0]||null)}/></label>
<button className="primary-button" disabled={!documentFile||documentBusy} onClick={async()=>{if(!documentFile)return;setDocumentBusy(true);setDocumentMessage("");try{await uploadMyDistributorDocument(session,account.id,documentFile,{documentType,documentLabel,documentNumber,expiresOn:documentExpiry});const rows=await fetchMyDistributorDocuments(session,account.id);setMyDocuments(Array.isArray(rows)?rows:[]);setDocumentFile(null);setDocumentLabel("");setDocumentNumber("");setDocumentExpiry("");setDocumentMessage("Uploaded successfully. Your document is pending administrator verification.");}catch(err){setDocumentMessage(err instanceof Error?err.message:"Document upload failed.");}finally{setDocumentBusy(false);}}}>{documentBusy?"Uploading securely…":"Upload for verification"}</button></div>
{documentMessage&&<p className="auth-message">{documentMessage}</p>}
<div className="document-list-heading"><h3>Your uploaded documents</h3><span>{myDocuments.length} file(s)</span></div>
{myDocuments.length?myDocuments.map((doc:any)=><article className="document-list-row" key={doc.id}><div><b>{doc.document_label||String(doc.document_type).replace(/_/g," ")}</b><small>{doc.original_filename} · {doc.document_number||"Number not provided"}{doc.expires_on?" · Expires "+new Date(doc.expires_on+"T00:00:00").toLocaleDateString("en-IN"):""}</small>{doc.review_note&&<small>Administrator note: {doc.review_note}</small>}</div><div className="document-list-actions"><span className={"claim-status status-"+(doc.verification_status==="verified"?"approved":doc.verification_status==="rejected"?"rejected":"pending")}>{doc.verification_status==="verified"?"Verified":doc.verification_status==="rejected"?"Rejected":doc.verification_status==="expired"?"Expired":"Pending review"}</span><button className="outline-button" onClick={async()=>{try{window.open(await createMyDistributorDocumentUrl(session,doc.id),"_blank","noopener,noreferrer");}catch(err){setDocumentMessage(err instanceof Error?err.message:"Could not open document.");}}}>View</button>{doc.verification_status==="pending"&&doc.uploaded_by===session.user.id&&<button className="outline-button document-delete-button" disabled={documentDeleteBusy===doc.id} onClick={async()=>{if(!window.confirm("Delete this document? This is allowed only before the administrator reviews it."))return;setDocumentDeleteBusy(doc.id);setDocumentMessage("");try{await deleteMyPendingDistributorDocument(session,doc.id);const rows=await fetchMyDistributorDocuments(session,account.id);setMyDocuments(Array.isArray(rows)?rows:[]);setDocumentMessage("Pending document deleted.");}catch(err){setDocumentMessage(err instanceof Error?err.message:"Could not delete document.");}finally{setDocumentDeleteBusy(null);}}}>{documentDeleteBusy===doc.id?"Deleting…":"Delete"}</button>}</div></article>):<p className="dashboard-empty">No documents uploaded yet. Upload your GST certificate and current drug licence here.</p>}
<p className="dashboard-note">Files are private to your distributor account members and Pharma Grid administrators. Uploading does not itself verify your account or distributorships.</p></div>}
            {dashboardTab==="distributorships"&&<div className="dashboard-panel distributor-portfolio-panel distributor-portfolio-v2">
  <section className="portfolio-hero-v2">
    <div className="portfolio-hero-copy">
      <p className="eyebrow">DISTRIBUTION MANAGEMENT</p>
      <h2>My distributorships</h2>
      <p>One place to manage the companies and product ranges your business is authorised to supply.</p>
      <button type="button" className="portfolio-add-cta" onClick={()=>{setPortfolioMode("existing");setPortfolioAddOpen(true);}}><Plus size={16}/> Add distribution rights <ArrowRight size={15}/></button>
    </div>
    <div className="portfolio-hero-art"><Building2 size={34}/><span>YOUR PORTFOLIO</span><b>{approvedClaims}</b><small>approved rights</small></div>
  </section>
  <div className="portfolio-kpi-grid-v2">
    <article className="portfolio-kpi-total"><span><Layers size={17}/></span><div><b>{claims.length}</b><small>Total requests</small></div><em>All submissions</em></article>
    <article className="portfolio-kpi-approved"><span><CheckCircle2 size={17}/></span><div><b>{approvedClaims}</b><small>Approved</small></div><em>Active rights</em></article>
    <article className="portfolio-kpi-pending"><span><Clock3 size={17}/></span><div><b>{pendingClaims}</b><small>Awaiting review</small></div><em>Under review</em></article>
  </div>
  <details className="portfolio-add-panel-v2" open={portfolioAddOpen} onToggle={e=>setPortfolioAddOpen((e.currentTarget as HTMLDetailsElement).open)}>
    <summary><span className="portfolio-add-panel-icon"><Plus size={18}/></span><span><b>Add or update your portfolio</b><small>Search the directory, submit new distributorship requests or suggest missing records.</small></span><ChevronDown size={19}/></summary>
    <div className="portfolio-add-panel-content-v2">
      <div className="portfolio-mode-tabs"><button className={portfolioMode==="existing"?"primary-button":"outline-button"} onClick={()=>setPortfolioMode("existing")}>Existing Directory</button><button className={portfolioMode==="new"?"primary-button":"outline-button"} onClick={()=>setPortfolioMode("new")}>Suggest New Entry</button></div>
      <div className="portfolio-builder" style={{display:portfolioMode==="existing"?"":"none"}}>
                <div className="dashboard-form-grid">
                  <label>What are you authorised to distribute?<select value={portfolioScope} onChange={e=>{setPortfolioScope(e.target.value as any);setPortfolioResults([]);setPortfolioMessage("");}}><option value="company">Company</option><option value="division">Division</option><option value="brand">Brand</option><option value="product">Product</option></select></label>
                  <label>Search Pharma Grid directory<input value={portfolioQuery} onChange={e=>setPortfolioQuery(e.target.value)} placeholder={"Search "+portfolioScope+" name"}/></label>
                  <label className="dashboard-form-wide">Parent company / context (required for new entries)<input value={portfolioParent} onChange={e=>setPortfolioParent(e.target.value)} placeholder="Enter parent company or division where applicable"/></label>
                </div>
                <div className="portfolio-actions"><button className="outline-button" disabled={portfolioBusy||portfolioQuery.trim().length<2} onClick={async()=>{setPortfolioBusy(true);setPortfolioMessage("");try{const rows=await searchDistributorDirectory(session,portfolioScope,portfolioQuery);setPortfolioResults(Array.isArray(rows)?rows:[]);if(!rows?.length)setPortfolioMessage("No exact directory result found. You can submit this as a new record for administrator review.");}catch(err){setPortfolioMessage(err instanceof Error?err.message:"Directory search failed.");}finally{setPortfolioBusy(false);}}}>{portfolioBusy?"Searching…":"Search directory"}</button><button className="primary-button" disabled={!portfolioQuery.trim()||portfolioBusy} onClick={async()=>{setPortfolioBusy(true);setPortfolioMessage("");try{await submitMyDistributorClaim(session,account.id,portfolioScope,portfolioQuery,portfolioParent,{});const fresh=await fetchMyDistributorWorkspace(session);setExistingWorkspace(fresh);setPortfolioMessage("New distributorship request submitted for administrator review.");setPortfolioQuery("");setPortfolioResults([]);}catch(err){setPortfolioMessage(err instanceof Error?err.message:"Could not submit this request.");}finally{setPortfolioBusy(false);}}}>Submit new request</button></div>
                {portfolioMessage&&<p className="dashboard-note">{portfolioMessage}</p>}
                {portfolioResults.length>0&&<div className="portfolio-results"><b>Directory matches · select as many as needed</b>{portfolioResults.map((item:any)=>{const key=portfolioScope+":"+item.id;const selected=portfolioSelected.some((entry:any)=>entry.key===key);return <article key={key}><div><strong>{item.name}</strong><small>{[item.companies?.name,item.divisions?.name,item.verification_status].filter(Boolean).join(" · ")}</small></div><button className={selected?"outline-button":"primary-button"} disabled={portfolioBusy} onClick={()=>{if(selected)setPortfolioSelected(old=>old.filter((entry:any)=>entry.key!==key));else setPortfolioSelected(old=>[...old,{key,scope:portfolioScope,id:item.id,name:item.name,parent:item.companies?.name||portfolioParent,linked:{[portfolioScope+"_id"]:item.id}}]);}}>{selected?"Deselect":"Select"}</button></article>;})}</div>}
                {portfolioSelected.length>0&&<div className="portfolio-selected"><div className="portfolio-selected-heading"><div><b>Selected distributorships</b><small>{portfolioSelected.length} item{portfolioSelected.length===1?"":"s"} ready to submit</small></div><button className="text-button" disabled={portfolioBusy} onClick={()=>setPortfolioSelected([])}>Clear all</button></div>{portfolioSelected.map((entry:any)=><article key={entry.key}><div><strong>{entry.name}</strong><small>{statusLabel(entry.scope)}{entry.parent?" · "+entry.parent:""}</small></div><button className="text-button" disabled={portfolioBusy} onClick={()=>setPortfolioSelected(old=>old.filter((item:any)=>item.key!==entry.key))}>Remove</button></article>)}<button className="primary-button" disabled={portfolioBusy||portfolioSelected.length===0} onClick={async()=>{setPortfolioBusy(true);setPortfolioMessage("");let submitted=0,duplicates=0;const failed:any[]=[];for(const entry of portfolioSelected){try{await submitMyDistributorClaim(session,account.id,entry.scope,entry.name,entry.parent||"",entry.linked||{});submitted++;}catch(err){const message=err instanceof Error?err.message:"Submission failed.";if(message.toLowerCase().includes("already in your list"))duplicates++;else failed.push(entry);}}try{const fresh=await fetchMyDistributorWorkspace(session);setExistingWorkspace(fresh);}catch{}setPortfolioSelected(failed);setPortfolioMessage(submitted+" distributorship request(s) submitted for review."+(duplicates?" "+duplicates+" duplicate selection(s) skipped.":"")+(failed.length?" "+failed.length+" item(s) could not be submitted; they remain selected for retry.":""));setPortfolioBusy(false);}}>{portfolioBusy?"Submitting selections…":"Submit "+portfolioSelected.length+" selected item(s)"}</button></div>}
              </div>
      {portfolioMode==="new"&&<div className="portfolio-builder"><h3>Bulk directory contribution</h3><p className="dashboard-subtitle">Add multiple companies, divisions, brands and products together. Each row represents one product and its complete parent hierarchy. Existing products are matched to the directory; missing entries are submitted as private proposals for administrator review.</p>
                <div className="bulk-contribution-toolbar"><label className="outline-button bulk-file-label"><UploadCloud size={16}/> Upload CSV<input type="file" accept=".csv,text/csv" onChange={async e=>{const file=e.target.files?.[0];if(!file)return;try{const parsed=parseDistributorCsv(await file.text());setProposalRows(parsed);setProposalFileName(file.name);setProposalMatchMessage(parsed.length+" CSV row(s) loaded. Run matching before submitting.");}catch(err){setProposalMatchMessage(err instanceof Error?err.message:"Could not read this CSV.");}e.currentTarget.value="";}}/></label><button className="outline-button" onClick={()=>{const csv="parent_company,subsidiary_company,division,brand,product_name\nABC Pharma,,,ABC Brand,Product 500 mg\n";const blob=new Blob([csv],{type:"text/csv;charset=utf-8"});const url=URL.createObjectURL(blob);const link=document.createElement("a");link.href=url;link.download="pharma-grid-distributor-template.csv";link.click();URL.revokeObjectURL(url);}}>Download CSV template</button><button className="outline-button" onClick={()=>setProposalRows(old=>[...old,{id:"manual-"+Date.now(),parentCompany:"",subsidiaryCompany:"",division:"",brand:"",product:"",duplicate:false}])}><Plus size={16}/> Add product row</button></div>
                {proposalFileName&&<p className="dashboard-note">Loaded: {proposalFileName}</p>}
                {proposalRows.length>0&&<><div className="bulk-contribution-table"><div className="bulk-contribution-head"><span>Parent company</span><span>Subsidiary company</span><span>Division</span><span>Brand</span><span>Product</span><span>Match result</span><span></span></div>{proposalRows.map((row:any,index:number)=><div className="bulk-contribution-row" key={row.id}><input aria-label="Parent company" value={row.parentCompany} placeholder="Parent company" onChange={e=>setProposalRows(old=>old.map((x:any,i:number)=>i===index?{...x,parentCompany:e.target.value,matchStatus:""}:x))}/><input aria-label="Subsidiary company" value={row.subsidiaryCompany} placeholder="Subsidiary" onChange={e=>setProposalRows(old=>old.map((x:any,i:number)=>i===index?{...x,subsidiaryCompany:e.target.value,matchStatus:""}:x))}/><input aria-label="Division" value={row.division} placeholder="Division" onChange={e=>setProposalRows(old=>old.map((x:any,i:number)=>i===index?{...x,division:e.target.value,matchStatus:""}:x))}/><input aria-label="Brand" value={row.brand} placeholder="Brand" onChange={e=>setProposalRows(old=>old.map((x:any,i:number)=>i===index?{...x,brand:e.target.value,matchStatus:""}:x))}/><input aria-label="Product" value={row.product} placeholder="Product name" onChange={e=>setProposalRows(old=>old.map((x:any,i:number)=>i===index?{...x,product:e.target.value,matchStatus:""}:x))}/><small className="bulk-match-status">{row.matchStatus||"Not matched yet"}</small>{row.productCandidates?.length>0&&<div className="bulk-product-match-control"><select aria-label="Choose matching master product" value={row.selectedProductId||""} onChange={e=>{const value=e.target.value;setProposalRows(old=>old.map((x:any,i:number)=>{if(i!==index)return x;const candidate=(x.productCandidates||[]).find((item:any)=>String(item.id)===value);if(!candidate)return {...x,selectedProductId:"",selectedProductName:"",productMatchDecision:"",matchedProduct:false,matchedProductId:undefined,directoryMatch:undefined};const canonicalCompany=candidate.companies?.name||candidate.company_name||"";const sourceCompany=String(x.subsidiaryCompany||x.parentCompany||"").trim();const mismatch=!!(sourceCompany&&canonicalCompany&&normaliseDirectoryText(sourceCompany)!==normaliseDirectoryText(canonicalCompany));return {...x,selectedProductId:String(candidate.id),selectedProductName:candidate.name,productMatchDecision:"linked",matchedProduct:true,matchedProductId:String(candidate.id),directoryMatch:String(candidate.id),matchedCompanyId:candidate.company_id,matchedDivisionId:candidate.division_id,matchedBrandId:candidate.brand_id,matchedCompanyName:canonicalCompany,matchedDivisionName:candidate.divisions?.name||"",matchedBrandName:candidate.brands?.name||"",matchStatus:mismatch?"Selected master product · CSV company differs; canonical company retained: "+canonicalCompany:"Selected master product · "+candidate.name+" · "+canonicalCompany};}));}}><option value="">Select correct master product</option>{(row.productCandidates||[]).map((candidate:any)=><option key={candidate.id} value={String(candidate.id)}>{candidate.name} — {candidate.companies?.name||candidate.company_name||"Company not recorded"}</option>)}</select><button type="button" className="text-button" onClick={()=>setProposalRows(old=>old.map((x:any,i:number)=>i===index?{...x,selectedProductId:"",selectedProductName:"",productMatchDecision:"new",matchedProduct:false,matchedProductId:undefined,directoryMatch:undefined,matchedCompanyId:undefined,matchedDivisionId:undefined,matchedBrandId:undefined,matchStatus:"Marked as a separate new product proposal."}:x))}>Not a match — propose new</button></div>}<button className="text-button" aria-label="Remove row" onClick={()=>setProposalRows(old=>old.filter((_:any,i:number)=>i!==index))}><Trash2 size={15}/></button></div>)}</div>
                  <div className="portfolio-actions"><button className="outline-button" disabled={proposalMatchBusy||!proposalRows.some((r:any)=>r.product.trim()||r.parentCompany.trim()||r.subsidiaryCompany.trim())} onClick={async()=>{setProposalMatchBusy(true);setProposalMatchMessage("");try{
                  const updated=[];
                  for(const row of proposalRows){
                    const matchScope=async(scope:"company"|"division"|"brand",name:string)=>{
                      if(!name.trim())return null;
                      const found=await searchDistributorDirectory(session,scope,name.trim());
                      return (found||[]).find((m:any)=>normaliseDirectoryText(m.name)===normaliseDirectoryText(name))||null;
                    };
                    // Product search is deliberately independent of the CSV company.
                    const productRows=row.product.trim()?await searchDistributorDirectory(session,"product",row.product.trim()):[];
                    const sourceIdentity=parseProductIdentity(row.product);
                    const candidates=(productRows||[]).map((candidate:any)=>{
                      const identity=parseProductIdentity(candidate.name||"",{dosageForm:candidate.dosage_form||null,releaseType:candidate.release_type||null,composition:candidate.composition||null,productVariant:candidate.product_variant||null});
                      const conflicts:string[]=[];
                      if(sourceIdentity.strengths.length&&identity.strengths.length&&sourceIdentity.strengths.join("|")!==identity.strengths.join("|"))conflicts.push("strength");
                      if(sourceIdentity.dosageForm&&identity.dosageForm&&sourceIdentity.dosageForm!==identity.dosageForm)conflicts.push("dosage form");
                      if(sourceIdentity.releaseType!==identity.releaseType&&(sourceIdentity.releaseType||identity.releaseType))conflicts.push("release type");
                      if(sourceIdentity.composition&&identity.composition&&sourceIdentity.composition!==identity.composition)conflicts.push("composition");
                      if(sourceIdentity.productVariant&&identity.productVariant&&sourceIdentity.productVariant!==identity.productVariant)conflicts.push("variant");
                      if(sourceIdentity.pack&&identity.pack&&JSON.stringify(sourceIdentity.pack)!==JSON.stringify(identity.pack))conflicts.push("pack");
                      return {...candidate,match_score:directorySimilarity(row.product,candidate.name||""),identity_conflicts:conflicts,company_name:candidate.companies?.name||""};
                    }).filter((candidate:any)=>candidate.match_score>=0.5&&candidate.identity_conflicts.length===0)
                      .sort((a:any,b:any)=>b.match_score-a.match_score).slice(0,12);
                    const selected=candidates.find((candidate:any)=>String(candidate.id)===String(row.selectedProductId))||null;
                    const parent=await matchScope("company",row.parentCompany);
                    const subsidiary=await matchScope("company",row.subsidiaryCompany);
                    const sourceCompany=row.subsidiaryCompany.trim()||row.parentCompany.trim();
                    const sourceCompanyId=subsidiary?.id||parent?.id;
                    const divisionFound=await matchScope("division",row.division);
                    const division=divisionFound&&!!sourceCompanyId&&divisionFound.company_id===sourceCompanyId?divisionFound:null;
                    const brandFound=await matchScope("brand",row.brand);
                    const brand=brandFound&&!!sourceCompanyId&&brandFound.company_id===sourceCompanyId?brandFound:null;
                    const canonicalCompany=selected?.companies?.name||"";
                    const companyMismatch=!!(selected&&sourceCompany&&canonicalCompany&&normaliseDirectoryText(sourceCompany)!==normaliseDirectoryText(canonicalCompany));
                    const decision=selected?"linked":candidates.length?(row.productMatchDecision==="new"?"new":""):"new";
                    const matchedScope=selected?"":brand?"brand":division?"division":subsidiary?"company":parent?"company":"";
                    const matchStatus=selected
                      ?(companyMismatch?"Product matched across companies · CSV company differs; canonical company retained: "+canonicalCompany:"Master product matched · "+selected.name+" · "+(canonicalCompany||"Company not recorded"))
                      :candidates.length
                        ?(decision==="new"?"Marked as a separate new product proposal":"Product candidates found · select the correct master product or choose a new entry")
                        :row.product
                          ?"No suitable master product match · new product proposal required"
                          :matchedScope?"Existing "+matchedScope+" match":"New hierarchy entries — proposals required";
                    updated.push({
                      ...row,productCandidates:candidates,selectedProductId:selected?String(selected.id):"",selectedProductName:selected?.name||"",productMatchDecision:decision as CsvImportRow["productMatchDecision"],
                      matchedProduct:!!selected,matchedProductId:selected?String(selected.id):undefined,directoryMatch:selected?String(selected.id):undefined,
                      matchedCompanyId:selected?.company_id||undefined,matchedDivisionId:selected?.division_id||undefined,matchedBrandId:selected?.brand_id||undefined,
                      matchedCompanyName:selected?.companies?.name||undefined,matchedDivisionName:selected?.divisions?.name||undefined,matchedBrandName:selected?.brands?.name||undefined,
                      matchedParentCompanyId:parent?.id,matchedSubsidiaryCompanyId:subsidiary?.id,matchedScope:matchedScope as CsvImportRow["matchedScope"],matchStatus
                    });
                  }
                  setProposalRows(updated);
                  setProposalMatchMessage("Product matching was checked across all companies before company context. Where a CSV company differs, the selected master product keeps its canonical company. Strength, form, release, composition and pack conflicts are not linked automatically.");
                }catch(err){setProposalMatchMessage(err instanceof Error?err.message:"Matching failed. Check the rows and retry.");}finally{setProposalMatchBusy(false);}}}>{proposalMatchBusy?"Matching directory…":"Match against Pharma Grid"}</button><button className="primary-button" disabled={proposalBatchBusy||proposalRows.length===0||proposalRows.some((r:any)=>!r.matchStatus||(r.productCandidates?.length>0&&!r.productMatchDecision))} onClick={async()=>{setProposalBatchBusy(true);setProposalMatchMessage("");let proposals=0,claimsAdded=0,skipped=0;const seen=new Set<string>();try{for(const row of proposalRows){const parentCompany=row.parentCompany.trim(),subsidiary=row.subsidiaryCompany.trim(),company=subsidiary||parentCompany,division=row.division.trim(),brand=row.brand.trim(),product=row.product.trim();if(row.productCandidates?.length&&!row.productMatchDecision)throw new Error("Select the correct master product or mark the row as a new product before submitting.");if(row.productMatchDecision==="linked"&&row.selectedProductId){const selected=(row.productCandidates||[]).find((candidate:any)=>String(candidate.id)===String(row.selectedProductId));if(!selected)throw new Error("The selected master product is no longer in the match list. Run matching again.");const canonicalCompany=selected.companies?.name||selected.company_name||company;const canonicalParent=[canonicalCompany,selected.divisions?.name,selected.brands?.name].filter(Boolean).join(" · ");try{await submitMyDistributorClaim(session,account.id,"product",selected.name,canonicalParent,{product_id:String(selected.id)});claimsAdded++;}catch(err){if(String(err).toLowerCase().includes("already in your list"))skipped++;else throw err;}continue;}if(product&&!company)throw new Error("Add the parent or subsidiary company before submitting a new product proposal. Existing master products do not need a CSV company name.");const nodes:[string,string,string][]=[];if(parentCompany&&!row.matchedParentCompanyId)nodes.push(["company",parentCompany,""]);if(subsidiary&&!row.matchedSubsidiaryCompanyId)nodes.push(["company",subsidiary,parentCompany]);if(division&&!row.matchedDivisionId)nodes.push(["division",division,company]);if(brand&&!row.matchedBrandId)nodes.push(["brand",brand,division||company]);if(product&&!row.matchedProduct)nodes.push(["product",product,brand||division||company]);for(const [type,name,parent] of nodes){const key=[type,name.toLowerCase(),parent.toLowerCase()].join("|");if(seen.has(key))continue;seen.add(key);try{await submitDirectoryEntryProposal(session,account.id,{entity_type:type as any,name,parent_name:parent,details:{source:"distributor_bulk_submission",hierarchy:{parent_company:parentCompany,subsidiary_company:subsidiary,division,brand,product},description:"Submitted through distributor bulk directory contribution."}});proposals++;}catch(err){if(String(err).toLowerCase().includes("already in your submissions"))skipped++;else throw err;}}if(!product){const scope=row.matchedScope as "company"|"division"|"brand"|"";const id=scope==="company"?(row.matchedSubsidiaryCompanyId||row.matchedParentCompanyId):scope==="division"?row.matchedDivisionId:scope==="brand"?row.matchedBrandId:null;const name=scope==="company"?(subsidiary||parentCompany):scope==="division"?division:brand;if(scope&&id&&name){try{await submitMyDistributorClaim(session,account.id,scope,name,division||parentCompany,{[scope+"_id"]:id});claimsAdded++;}catch(err){if(!String(err).toLowerCase().includes("already in your list"))throw err;skipped++;}}}}const fresh=await fetchMyDistributorWorkspace(session);setExistingWorkspace(fresh);const suggestions=await fetchMyDirectoryEntryProposals(session,account.id);setMyProposals(Array.isArray(suggestions)?suggestions:[]);setProposalRows([]);setProposalFileName("");setProposalMatchMessage("Submitted "+proposals+" new directory suggestion(s) and "+claimsAdded+" existing distributorship request(s)."+(skipped?" "+skipped+" duplicate(s) skipped.":"")+" New entries remain private until administrator review.");}catch(err){setProposalMatchMessage(err instanceof Error?err.message:"Bulk submission could not be completed. Please review and retry.");}finally{setProposalBatchBusy(false);}}}>{proposalBatchBusy?"Submitting batch…":"Submit all rows for review"}</button><button className="text-button" onClick={()=>{setProposalRows([]);setProposalFileName("");setProposalMatchMessage("");}}>Clear rows</button></div>
                  {proposalMatchMessage&&<p className="dashboard-note">{proposalMatchMessage}</p>}</>}
                <p className="dashboard-note">CSV columns: parent_company, subsidiary_company, division, brand, product_name. Existing matches create distributorship requests; missing hierarchy records create separate review proposals. No automatic merge, publication or self-approval occurs.</p>
                {myProposals.length>0&&<div className="portfolio-selected"><b>My submitted directory suggestions</b>{myProposals.map((p:any)=><article key={p.id}><div><strong>{p.name}</strong><small>{p.entity_type} · {p.parent_name||"No parent"} · {p.admin_note||"Awaiting administrator review"}</small></div><span className={"claim-status status-"+String(p.status||"pending")}>{statusLabel(p.status)}</span></article>)}</div>}</div>}
    </div>
  </details>
  <section className="portfolio-active-section-v2">
    <div className="portfolio-section-head-v2"><div><p className="eyebrow">ACTIVE AUTHORISATIONS</p><h3>Your approved portfolio</h3><p>These are the company, division, brand or product rights currently approved for your account.</p></div><span>{approvedClaims} active</span></div>
    {approvedClaims>0?<div className="portfolio-active-grid-v2">{claims.filter((claim:any)=>claim.status==="approved").map((claim:any)=><article className="portfolio-active-card-v2" key={claim.id}>
      <div className="portfolio-active-card-top"><span className="portfolio-active-icon"><Building2 size={18}/></span><span className="claim-status status-approved"><CheckCircle2 size={12}/> Approved</span></div>
      <span className="portfolio-scope-v2">{statusLabel(claim.scope)} AUTHORISATION</span><h4>{claim.requested_name}</h4><p>{claim.requested_parent_name||"Company details submitted"}</p>
      <div className="portfolio-active-card-bottom"><span><PackageSearch size={14}/>{(claim.covered_products||[]).length} covered products</span><details className="covered-products-details"><summary>View coverage <ChevronDown size={13}/></summary>{(claim.covered_products||[]).length?<ul className="covered-products-list">{claim.covered_products.map((product:any)=><li key={product.id}>{product.name}</li>)}</ul>:<p className="dashboard-note">No products are currently linked to this approved {claim.scope}. Products added to this {claim.scope} in Pharma Grid will be included when the workspace is refreshed.</p>}</details></div>
    </article>)}</div>:<div className="portfolio-empty-v2"><Building2 size={25}/><b>No approved distributorships yet</b><span>Submit a company, division, brand or product request to start building your portfolio.</span></div>}
  </section>
  <section className="portfolio-history-v2">
    <div className="portfolio-section-head-v2"><div><p className="eyebrow">REVIEW ACTIVITY</p><h3>Request history</h3><p>Follow pending, rejected and correction-requested submissions.</p></div><span>{claims.filter((claim:any)=>claim.status!=="approved").length} requests</span></div>
    {claims.filter((claim:any)=>claim.status!=="approved").length? <div className="portfolio-history-list-v2">{claims.filter((claim:any)=>claim.status!=="approved").map((claim:any)=><article className="portfolio-history-row-v2" key={claim.id}>
      <span className="portfolio-history-type"><Layers size={16}/></span><div className="portfolio-history-info"><span className="dashboard-kicker">{statusLabel(claim.scope)}</span><b>{claim.requested_name}</b><small>{claim.requested_parent_name||"Company details submitted"}</small>{claim.review_note&&<p className="dashboard-review-note">Administrator note: {claim.review_note}</p>}</div><span className={"claim-status status-"+String(claim.status||"pending")}>{statusLabel(claim.status)}</span>
      {["pending","rejected","correction_requested"].includes(claim.status)&&<button className="text-button" onClick={async()=>{if(!window.confirm("Remove this distributorship selection? The directory record itself will not be deleted."))return;try{await withdrawMyDistributorClaim(session,claim.id);const fresh=await fetchMyDistributorWorkspace(session);setExistingWorkspace(fresh);}catch(err){setPortfolioMessage(err instanceof Error?err.message:"Could not withdraw this selection.");}}}>Remove</button>}
    </article>)}</div>:<div className="portfolio-history-empty-v2">No requests are awaiting review. All submitted rights are approved.</div>}
  </section>
  
  <p className="dashboard-note">Approved company, division and brand distributorships automatically include all products linked to that directory level. You do not need separate product claims for those products. Product-level claims are reserved for individual exceptions. Removing a selection withdraws only your claim; it never deletes a master directory record.</p>
</div>}{dashboardTab==="catalogue"&&<div className="dashboard-panel distributor-catalogue-panel">
              <div className="catalogue-page-heading">
                <div><p className="eyebrow">YOUR DISTRIBUTION PORTFOLIO</p><h2>Product catalogue</h2><p className="dashboard-subtitle">Build an accurate catalogue of the products your business actually supplies. Approved company, division and brand coverage is organised into clear collections.</p></div>
                <div className="catalogue-total-badge"><Package size={19}/><span><b>{approvedCatalogueClaims.reduce((sum:number,claim:any)=>sum+(claim.covered_products||[]).filter((product:any)=>!excludedProductIds.has(String(product.id))).length,0)}</b><small>Active products</small></span></div>
              </div>
              <div className="catalogue-search-panel">
                <div className="catalogue-search-copy"><b>Find in your catalogue</b><small>Search by product, company, division or brand.</small></div>
                <form className="catalogue-search-form" onSubmit={event=>{event.preventDefault();setCatalogueAppliedSearch(catalogueSearch.trim());}}>
                  <Search size={18}/><input value={catalogueSearch} onChange={event=>setCatalogueSearch(event.target.value)} placeholder="Search products, companies, divisions or brands…" aria-label="Search product catalogue"/>
                  <button type="submit" className="primary-button"><Search size={15}/> Search</button>
                  {catalogueAppliedSearch&&<button type="button" className="catalogue-clear-search" onClick={()=>{setCatalogueSearch("");setCatalogueAppliedSearch("");}}>Clear</button>}
                </form>
                {catalogueAppliedSearch&&<p className="catalogue-search-result">Showing matches for <b>“{catalogueAppliedSearch}”</b></p>}
              </div>
              {catalogueMessage&&<p className="dashboard-note" role="status">{catalogueMessage}</p>}
              {approvedCatalogueClaims.length>0?<div className="dashboard-catalogue-list catalogue-card-stack">{approvedCatalogueClaims.map((claim:any)=>{
                const products=claim.covered_products||[];
                const availableCount=products.filter((product:any)=>!excludedProductIds.has(String(product.id))).length;
                const productIds=products.map((product:any)=>String(product.id));
                const term=catalogueAppliedSearch.toLowerCase();
                const hierarchyText=[claim.requested_name,claim.requested_parent_name,claim.scope].filter(Boolean).join(" ").toLowerCase();
                const hierarchyMatch=!!term&&hierarchyText.includes(term);
                const visibleProducts=term&&!hierarchyMatch?products.filter((product:any)=>String(product.name||"").toLowerCase().includes(term)):products;
                const groupMatches=!term||hierarchyMatch||visibleProducts.length>0;
                if(!groupMatches)return null;
                return <article className="dashboard-catalogue-group catalogue-company-card" key={claim.id}>
                  <div className="catalogue-company-topline"><span className="catalogue-company-icon"><Building2 size={20}/></span><div className="catalogue-company-title"><span className="catalogue-scope-label">{statusLabel(claim.scope)} COVERAGE</span><b>{claim.requested_name}</b><small>{claim.requested_parent_name&&claim.requested_parent_name!==claim.requested_name?claim.requested_parent_name+" · ":""}Approved distributorship</small></div><span className="claim-status status-approved"><CheckCircle2 size={13}/> Approved</span></div>
                  <div className="catalogue-company-stats"><div><b>{availableCount}</b><small>Selected</small></div><div><b>{products.length}</b><small>Total products</small></div><div className="catalogue-progress"><span><i style={{width:(products.length?availableCount/products.length*100:0)+"%"}}/></span><small>{products.length?Math.round(availableCount/products.length*100):0}% included</small></div></div>
                  <div className="catalogue-company-actions"><button type="button" className="catalogue-action-primary" disabled={catalogueBusy||availableCount===products.length} onClick={()=>saveCatalogueProducts(productIds,true)}><CheckCircle2 size={15}/> Select all</button><button type="button" className="catalogue-action-secondary" disabled={catalogueBusy||availableCount===0} onClick={()=>saveCatalogueProducts(productIds,false)}><X size={15}/> Deselect all</button><span>{catalogueBusy?"Saving selection…":"Changes save automatically"}</span></div>
                  <details className="covered-products-details catalogue-products-accordion">
                    <summary><span><Package size={16}/> Browse products</span><b>{term?visibleProducts.length:products.length} product{(term?visibleProducts.length:products.length)===1?"":"s"}</b><ChevronDown size={17}/></summary>
                    <div className="catalogue-product-list">{visibleProducts.length?visibleProducts.map((product:any)=>{
                      const selected=!excludedProductIds.has(String(product.id));
                      return <label className={"catalogue-product-option catalogue-product-row "+(selected?"is-selected":"is-excluded")} key={product.id}>
                        <input type="checkbox" checked={selected} disabled={catalogueBusy} onChange={event=>saveCatalogueProducts([String(product.id)],event.target.checked)}/>
                        <span className="catalogue-product-check"><CheckCircle2 size={15}/></span><span className="catalogue-product-name">{product.name}</span><span className={"catalogue-product-state "+(selected?"included":"excluded")}>{selected?"Included":"Not handled"}</span>
                      </label>;
                    }):<p className="catalogue-no-match">No products in this collection match your search.</p>}</div>
                    {term&&visibleProducts.length>0&&!hierarchyMatch&&<small className="catalogue-filter-note">Product matches within this collection. Clear search to browse the full list.</small>}
                  </details>
                </article>;
              })}</div>:<div className="dashboard-feature-empty"><span><PackageSearch size={27}/></span><b>No approved product coverage yet</b><p>Products appear here when a company, division, brand or individual product distributorship is approved and linked to products. Pending selections are not shown as authorised products.</p><button onClick={()=>setDashboardTab("distributorships")}>Manage distributorships</button></div>}
              {approvedCatalogueClaims.length>0&&catalogueAppliedSearch&&!approvedCatalogueClaims.some((claim:any)=>{const t=catalogueAppliedSearch.toLowerCase();return [claim.requested_name,claim.requested_parent_name,claim.scope].filter(Boolean).join(" ").toLowerCase().includes(t)||(claim.covered_products||[]).some((product:any)=>String(product.name||"").toLowerCase().includes(t));})&&<div className="catalogue-empty-search"><Search size={22}/><b>No matching catalogue items</b><span>Try another product, company, division or brand name.</span></div>}
            </div>}
            {dashboardTab==="coverage"&&<div className="dashboard-panel"><div className="dashboard-panel-heading"><div><p className="eyebrow">DELIVERY TERRITORY</p><h2>Service areas</h2><p>Select the districts where your business delivers. All verified PIN codes within an approved district are covered for products included in your approved distributorships.</p></div><span className="dashboard-status">{(existingWorkspace.serviceAreas||[]).filter((x:any)=>x.coverage_scope==="district").length} districts</span></div>
              <div className="service-area-editor"><div className="service-area-add service-area-district-add"><label htmlFor="distributor-service-district">Verified district</label><select id="distributor-service-district" value={serviceDistrict} onChange={e=>setServiceDistrict(e.target.value)}><option value="">Select district and state</option>{serviceDistricts.map((d:any)=><option key={d.state_name+"|"+d.district_name} value={d.district_name+"|"+d.state_name}>{d.district_name}, {d.state_name} · {d.pincode_count} verified PINs</option>)}</select><button className="primary-button" disabled={serviceBusy||!serviceDistrict} onClick={async()=>{setServiceBusy(true);setServiceMessage("");try{const [district,state]=serviceDistrict.split("|");const added=await addMyDistributorServiceDistrict(session,account.id,district,state);const selected=serviceDistricts.find((item:any)=>item.district_name===district&&item.state_name===state);const fresh=await fetchMyDistributorWorkspace(session);setExistingWorkspace(fresh);setServiceDistrict("");setServiceMessage(added?.already_exists?district+", "+state+" is already in your service areas.":district+", "+state+" added for "+(selected?.pincode_count??"all")+" verified PIN codes. It is pending administrator review.");}catch(err){setServiceMessage(err instanceof Error?err.message:"Could not add this district.");}finally{setServiceBusy(false);}}}>{serviceBusy?"Adding…":"Add district"}</button></div></div>
              {serviceMessage&&<p className="dashboard-note">{serviceMessage}</p>}
              <div className="service-area-list">{(existingWorkspace.serviceAreas||[]).filter((area:any)=>area.coverage_scope==="district").length?(existingWorkspace.serviceAreas||[]).filter((area:any)=>area.coverage_scope==="district").map((area:any)=><article key={area.id}><div><b>{area.district_name}</b><small>{[area.district_name,area.state_name].filter(Boolean).join(", ")} · All verified PINs in this district · {statusLabel(area.verification_status)}</small>{area.review_note&&<small>Admin note: {area.review_note}</small>}</div><button className="text-button" onClick={async()=>{try{await removeMyDistributorServiceArea(session,area.id);const fresh=await fetchMyDistributorWorkspace(session);setExistingWorkspace(fresh);}catch(err){setServiceMessage(err instanceof Error?err.message:"Could not remove this district.");}}}>Remove</button></article>):<p className="dashboard-empty">No additional districts have been added.</p>}</div>
              <div className="dashboard-coverage-card"><span>Registered business location</span><b>{[account.business_city_name,account.business_district_name,account.business_state_name].filter(Boolean).join(", ")||"Not available"}</b><strong>{account.business_pincode||"PIN not provided"}</strong><small>Business address only — delivery coverage is managed separately above.</small></div>
            </div>}
            {dashboardTab==="notifications"&&<div className="dashboard-panel distributor-notifications-panel"><div className="dashboard-panel-heading"><div><p className="eyebrow">ACCOUNT ACTIVITY</p><h2>Notifications & review updates</h2><p>Account approval and product or distributorship decisions recorded by Pharma Grid administrators.</p></div><div className="notification-heading-actions"><span className="dashboard-status">{visibleNotificationIds.length} updates · {notificationCount} unread</span>{visibleNotificationIds.length>0&&<button type="button" className="outline-button" onClick={clearAllNotifications}>Clear all</button>}</div></div><div className="distributor-notification-list">{showAccountReview&&<article><span className="notification-symbol">{account.account_status==="approved"?"✓":"!"}</span><div><b>Business account review</b><p>{account.review_note}</p><small>{statusLabel(account.account_status)} · {account.reviewed_at?new Date(account.reviewed_at).toLocaleString("en-IN"):"Latest account status"}</small></div><button type="button" className="notification-clear-button" onClick={()=>dismissNotification("account-review-"+(account.reviewed_at||account.updated_at||"current"))} aria-label="Clear business account review">Clear</button></article>}{showVisibleApplicationReview&&<article><span className="notification-symbol">!</span><div><b>Registration application</b><p>{application.review_note}</p><small>{statusLabel(application.status)} · {application.reviewed_at?new Date(application.reviewed_at).toLocaleString("en-IN"):"Review update"}</small></div><button type="button" className="notification-clear-button" onClick={()=>dismissNotification("application-review-"+(application.reviewed_at||application.updated_at||"current"))} aria-label="Clear registration application notification">Clear</button></article>}{visibleActivityClaims.map((claim:any)=>{const covered=(claim.covered_products||[]).map((product:any)=>product.name).filter(Boolean);const productSummary=claim.scope==="product"?claim.requested_name:(covered.length?covered.slice(0,5).join(", ")+(covered.length>5?" and "+(covered.length-5)+" more":""):claim.requested_name);return <article key={claim.id}><span className="notification-symbol">{claim.status==="approved"?"✓":"!"}</span><div><b>{claim.scope==="product"?(claim.requested_name||"Product claim"):statusLabel(claim.scope)+" distributorship · "+(claim.requested_name||"Request")}</b><p>{claim.review_note|| (claim.status==="approved"?(claim.scope==="product"?"This product has been approved for your distributorship.":"Approved products: "+(productSummary||"The requested distributorship scope has been approved.")):(claim.status==="rejected"?"This submission was not approved.":"Please review the requested corrections."))}</p>{claim.status==="approved"&&claim.scope!=="product"&&covered.length>0&&<small>Approved products ({covered.length}): {productSummary}</small>}<small>{statusLabel(claim.scope)} · {statusLabel(claim.status)} · {claim.reviewed_at?new Date(claim.reviewed_at).toLocaleString("en-IN"):"Review update"}</small></div><button type="button" className="notification-clear-button" onClick={()=>dismissNotification("claim-"+claim.id+"-"+(claim.reviewed_at||claim.updated_at||claim.status))} aria-label={"Clear "+(claim.requested_name||"distributorship")+" notification"}>Clear</button></article>;})}{visibleNotificationIds.length===0&&<div className="dashboard-feature-empty"><span>✓</span><b>No notifications</b><p>All current activity updates have been cleared. New administrator decisions will appear here.</p></div>}</div><p className="dashboard-note">Opening this panel marks current updates as read. Clear and Clear all only hide notifications from this account view; they do not delete administrator review records or change approval decisions.</p></div>}
            {dashboardTab==="support"&&<DistributorSupportPanel session={session} accountId={account.id}/>}
            {dashboardTab==="analytics"&&<div className="dashboard-panel"><h2>Analytics & performance</h2><p className="dashboard-subtitle">Customer interactions recorded for your listing during the last 30 days. Figures are interaction counts, not confirmed calls or sales.</p>
              {(()=>{const events=existingWorkspace.analyticsEvents||[];const count=(type:string)=>events.filter((e:any)=>e.event_type===type).length;return <><div className="dashboard-metrics analytics-metrics"><article><small>Profile views</small><b>{count("profile_view")}</b><span>Business profile opened</span></article><article><small>Search appearances</small><b>{count("search_impression")}</b><span>Listing shown in results</span></article><article><small>Call clicks</small><b>{count("call_click")}</b><span>Call button clicked</span></article><article><small>WhatsApp clicks</small><b>{count("whatsapp_click")}</b><span>WhatsApp button clicked</span></article><article><small>Email clicks</small><b>{count("email_click")}</b><span>Email link clicked</span></article><article><small>Number copies</small><b>{count("copy_click")}</b><span>Contact copied</span></article><article><small>Product interest</small><b>{count("product_click")}</b><span>Product link opened</span></article></div><div className="dashboard-note">Analytics are anonymous and aggregated. Pharma Grid does not provide searchers’ names, phone numbers or individual browsing histories. Manual calls made after copying or noting a number cannot be measured.</div></>})()}
            </div>}

            {dashboardTab==="settings"&&<div className="dashboard-panel"><h2>Account & security</h2><p className="dashboard-subtitle">Manage your sign-in security and password.</p><div className="dashboard-detail-grid"><div><small>Login email</small><b>{session.user.email}</b></div><div><small>Business account</small><b>{statusLabel(account.account_status)}</b></div><div><small>Registration application</small><b>{statusLabel(application?.status||"Not found")}</b></div></div>
              <h3 className="portfolio-section-title">Change password</h3><div className="dashboard-form-grid"><label>Current password<input type="password" autoComplete="current-password" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)} placeholder="Enter your current password"/></label><label>New password<input type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} placeholder="At least 8 characters"/></label><label>Confirm new password<input type="password" autoComplete="new-password" value={confirmNewPassword} onChange={e=>setConfirmNewPassword(e.target.value)} placeholder="Re-enter new password"/></label></div>
              {passwordMessage&&<p className="dashboard-note">{passwordMessage}</p>}<button className="primary-button" disabled={passwordBusy||!currentPassword||newPassword.length<8||newPassword!==confirmNewPassword} onClick={async()=>{setPasswordBusy(true);setPasswordMessage("");try{await updateAccountPassword(session,newPassword,currentPassword);setCurrentPassword("");setNewPassword("");setConfirmNewPassword("");setPasswordMessage("Password changed successfully.");}catch(err){setPasswordMessage(err instanceof Error?err.message:"Could not change password.");}finally{setPasswordBusy(false);}}}>{passwordBusy?"Updating…":"Change password"}</button>
              <p className="dashboard-note">Forgot password? Sign out and use the Forgot password link on the distributor sign-in page. Never share your password or reset link.</p><button className="outline-button" onClick={logout}>Sign out securely</button>
            </div>}
            {account.account_status==="correction_requested"&&<p className="auth-message">Your administrator has requested corrections. Please contact Pharma Grid support.</p>}
            {account.account_status==="rejected"&&<p className="auth-error">Your distributor application was rejected. Contact Pharma Grid administration for clarification.</p>}
            {account.account_status==="suspended"&&<p className="auth-error">Your distributor account is suspended. Contact Pharma Grid administration.</p>}
          </section>
        </div>
      </main>
    </div>;
  }
  return <div className="portal-shell"><header className="public-header"><a className="public-brand" href="../"><img src="/Pharma%20Grid.png" alt="Pharma Grid"/><b>Pharma Grid</b></a><div className="public-links"><button onClick={()=>onSwitch("retailer")}>Retailer search</button><button className="outline-button" onClick={()=>onSwitch("admin")}>Admin sign in</button></div></header><main className="portal-content"><p className="eyebrow">DISTRIBUTOR PORTAL</p><h1>Manage your business listing</h1><p className="public-lead">Register your business and submit the companies, divisions, brands and products you are authorised to distribute.</p><div className="portal-card">
    <div className="auth-signed-in"><span>Signed in as <b>{session.user.email}</b></span><button onClick={async()=>{await signOut(session);onSessionChange(null);onSwitch("retailer");}}>Sign out</button></div>
    <div className="registration-stepper" aria-label={"Registration step "+step+" of 3"}><div className="registration-stepper-label"><b>Business registration</b><span>Step {step} of 3</span></div><div className="registration-stepper-track"><i style={{width:(step/3*100)+"%"}}/></div><div className="registration-stepper-items"><span className={step>=1?"is-current":""}><b>1</b>Business</span><span className={step>=2?"is-current":""}><b>2</b>Distributorships</span><span className={step>=3?"is-current":""}><b>3</b>Review</span></div></div>{step===1?<><h2>Business information</h2><p>Add your legal business details and a verified business location. GSTIN or a drug licence is required for review.</p><div className="form-grid">
      <label>Business / firm name *<input required value={form.businessName} onChange={e=>updateForm("businessName",e.target.value)} placeholder="Enter registered business or firm name"/></label>
      <label>GSTIN<input value={form.gstin} onChange={e=>updateForm("gstin",e.target.value.toUpperCase().replace(/[^0-9A-Z]/g,"").slice(0,15))} placeholder="15-character GST identification number" maxLength={15}/></label>
      <label>Drug Licence Number(s)<input value={form.drugLicence} onChange={e=>updateForm("drugLicence",e.target.value)} placeholder="Enter licence number(s)"/></label>
      <label>Contact person name *<input required value={form.contact} onChange={e=>updateForm("contact",e.target.value)} placeholder="Full name of the authorised contact"/></label>
      <label>Mobile number *<input required type="tel" value={form.mobile} onChange={e=>updateForm("mobile",e.target.value.replace(/[^0-9+]/g,"").slice(0,13))} placeholder="+91 10-digit mobile number"/></label>
      <label>WhatsApp number<input type="tel" value={whatsappSameAsMobile?form.mobile:form.whatsapp} onChange={e=>updateForm("whatsapp",e.target.value.replace(/[^0-9+]/g,"").slice(0,13))} placeholder={whatsappSameAsMobile?"Same as mobile number":"+91 10-digit WhatsApp number"} disabled={whatsappSameAsMobile}/></label>
      <label className="form-check-label"><input type="checkbox" checked={whatsappSameAsMobile} onChange={e=>setWhatsappSameAsMobile(e.target.checked)}/> WhatsApp number is the same as mobile number</label>
      <label>Login email *<input type="email" value={session.user.email||form.email} readOnly/></label>
      <label>Public contact email (optional)<input type="email" value={publicEmail} onChange={e=>setPublicEmail(e.target.value)} placeholder="Shown on your public listing only if provided"/></label>
      <label>Business address *<input required value={form.address} onChange={e=>updateForm("address",e.target.value)} placeholder="Shop / office address"/></label>
      <label>6-digit PIN code *<input inputMode="numeric" maxLength={6} value={businessPin} onChange={e=>{setBusinessPin(e.target.value.replace(/\D/g,"").slice(0,6));setBusinessDistrict("");setBusinessState("");setPinStatus("");}} placeholder="Enter business PIN code"/></label>
      <label className="pin-lookup-label"><span>&nbsp;</span><button type="button" className="outline-button" onClick={()=>lookupPin(businessPin,(d,s)=>{setBusinessDistrict(d);setBusinessState(s);},setPinStatus)}>Check PIN code</button></label>
      <label>City / town<select value={cityQuery} onChange={e=>setCityQuery(e.target.value)}><option value="">Select city / town</option>{businessCityOptions.map(city=><option key={city} value={city}>{city}</option>)}<option value="Other / not listed">Other / not listed</option></select></label>
      {cityQuery==="Other / not listed"&&<label>Enter city / town name<input value={businessCityOther} onChange={e=>setBusinessCityOther(e.target.value)} placeholder="Enter your city or town"/></label>}
      <label>District<input value={businessDistrict} readOnly placeholder="Filled after PIN lookup"/></label>
      <label>State<input value={businessState} readOnly placeholder="Filled after PIN lookup"/></label>
      {pinStatus&&<div className="pin-status">{pinStatus}</div>}
    </div>
    <p className="form-help">Enter your business details once. Verify the PIN code to fill the district and state, then select the business city or town. You can update public contact details later from your dashboard.</p></>:step===2?<><h2>What do you distribute?</h2><p>Add each distributorship separately. Manual product entry is available first; CSV upload is optional for larger lists.</p>
    <div className="claim-list compact-claim-list">
      {claims.map((claim)=><section className="claim-card compact-claim-card" key={claim.id}>
        <div className="claim-inline-row">
          <label>Scope<select value={claim.level} onChange={e=>updateClaim(claim.id,"level",e.target.value)}><option value="Company">Entire company</option><option value="Division">Division</option><option value="Brand">Brand</option><option value="Product">Product</option></select></label>
          {claim.level==="Product"?<div className="product-first-entry">
            <label>Product name *<input value={claim.product} onChange={e=>{const value=e.target.value;setClaims(items=>items.map(item=>item.id===claim.id?{...item,product:value,linkedCompanyId:undefined,linkedDivisionId:undefined,linkedBrandId:undefined,linkedProductId:undefined}:item));searchClaimDirectory(claim.id,"product",value);}} placeholder="Search the live Pharma Grid product catalogue"/></label>
            {(()=>{const entry=claimDirectoryMatches[claim.id+":product"];const rows=entry?.query===claim.product?entry.rows:[];const suggestions=rows.map((match:any)=>({...match,score:directorySimilarity(claim.product,match.name)})).sort((a:any,b:any)=>b.score-a.score).slice(0,6);return <>{entry?.loading&&<small className="directory-match-help">Searching live published products…</small>}{entry?.error&&<small className="auth-error">{entry.error}</small>}{suggestions.length>0&&<div className="manual-match-list"><b>Live directory matches — select the correct product</b>{suggestions.map((match:any)=><button type="button" key={match.id} onClick={()=>applyClaimDirectoryMatch(claim.id,"product",match)}><span>{match.name}</span><small>{[match.companies?.name,match.divisions?.name,match.strength_text,match.dosage_form,match.verification_status].filter(Boolean).join(" · ")}{match.score<1?" · "+Math.round(match.score*100)+"% name similarity":""}</small></button>)}</div>}{claim.linkedProductId&&<div className="directory-match-success"><CheckCircle2 size={15}/><span><b>Existing Pharma Grid product linked</b><small>{claim.company} · {claim.division} · {claim.product} · Record ID: {claim.linkedProductId}</small></span></div>}</>;})()}
            <details className="new-product-details" open={!claim.linkedProductId||!claim.company}><summary>{claim.linkedProductId?"Edit linked product details":"Product not listed? Enter new product details"}</summary><div className="new-product-fields">
              <label>Company *<input value={claim.company} onChange={e=>{const value=e.target.value;setClaims(items=>items.map(item=>item.id===claim.id?{...item,company:value,linkedCompanyId:undefined,linkedProductId:undefined}:item));searchClaimDirectory(claim.id,"company",value);}} placeholder="Search live companies or enter a new one"/>{(()=>{const entry=claimDirectoryMatches[claim.id+":company"];const rows=entry?.query===claim.company?entry.rows:[];return <>{entry?.loading&&<small>Searching companies…</small>}{rows.slice(0,5).map((match:any)=><button type="button" className="text-button" key={match.id} onClick={()=>applyClaimDirectoryMatch(claim.id,"company",match)}>{match.name} · {match.verification_status||"Unverified"}</button>)}</>;})()}</label>
              <label>Division (if applicable)<input value={claim.division} onChange={e=>{const value=e.target.value;setClaims(items=>items.map(item=>item.id===claim.id?{...item,division:value,linkedDivisionId:undefined,linkedProductId:undefined}:item));searchClaimDirectory(claim.id,"division",value);}} placeholder="Search live divisions or enter a new one"/>{(()=>{const entry=claimDirectoryMatches[claim.id+":division"];const rows=entry?.query===claim.division?entry.rows:[];return <>{entry?.loading&&<small>Searching divisions…</small>}{rows.slice(0,5).map((match:any)=><button type="button" className="text-button" key={match.id} onClick={()=>applyClaimDirectoryMatch(claim.id,"division",match)}>{match.name} · {match.companies?.name||"Company not linked"}</button>)}</>;})()}</label>
              <label>Brand (if applicable)<input value={claim.brand} onChange={e=>{const value=e.target.value;setClaims(items=>items.map(item=>item.id===claim.id?{...item,brand:value,linkedBrandId:undefined,linkedProductId:undefined}:item));searchClaimDirectory(claim.id,"brand",value);}} placeholder="Search live brands or enter a new one"/>{(()=>{const entry=claimDirectoryMatches[claim.id+":brand"];const rows=entry?.query===claim.brand?entry.rows:[];return <>{entry?.loading&&<small>Searching brands…</small>}{rows.slice(0,5).map((match:any)=><button type="button" className="text-button" key={match.id} onClick={()=>applyClaimDirectoryMatch(claim.id,"brand",match)}>{match.name} · {match.companies?.name||""}</button>)}</>;})()}</label>
            </div><small>New directory entries remain unverified and require administrator review. Existing entries are linked by their real database IDs.</small></details>
          </div>:<>
            <label>Company *<input value={claim.company} onChange={e=>{const value=e.target.value;setClaims(items=>items.map(item=>item.id===claim.id?{...item,company:value,linkedCompanyId:undefined,linkedDivisionId:undefined,linkedBrandId:undefined,linkedProductId:undefined}:item));searchClaimDirectory(claim.id,"company",value);}} placeholder="Search live companies or enter a new one"/>{(()=>{const entry=claimDirectoryMatches[claim.id+":company"];const rows=entry?.query===claim.company?entry.rows:[];return <>{entry?.loading&&<small>Searching live companies…</small>}{rows.slice(0,6).map((match:any)=><button type="button" className="text-button" key={match.id} onClick={()=>applyClaimDirectoryMatch(claim.id,"company",match)}>{match.name} · {match.verification_status||"Unverified"}</button>)}{claim.linkedCompanyId&&<small className="directory-match-success">Existing company linked · {claim.linkedCompanyId}</small>}</>;})()}</label>
            {(claim.level==="Division"||claim.level==="Brand")&&<label>{claim.level==="Division"?"Division *":"Division (if applicable)"}<input value={claim.division} onChange={e=>{const value=e.target.value;setClaims(items=>items.map(item=>item.id===claim.id?{...item,division:value,linkedDivisionId:undefined,linkedBrandId:undefined,linkedProductId:undefined}:item));searchClaimDirectory(claim.id,"division",value);}} placeholder="Search live divisions or enter a new one"/>{(()=>{const entry=claimDirectoryMatches[claim.id+":division"];const rows=entry?.query===claim.division?entry.rows:[];return <>{entry?.loading&&<small>Searching live divisions…</small>}{rows.slice(0,6).map((match:any)=><button type="button" className="text-button" key={match.id} onClick={()=>applyClaimDirectoryMatch(claim.id,"division",match)}>{match.name} · {match.companies?.name||"Company not linked"}</button>)}{claim.linkedDivisionId&&<small className="directory-match-success">Existing division linked · {claim.linkedDivisionId}</small>}</>;})()}</label>}
            {claim.level==="Brand"&&<label>Brand *<input value={claim.brand} onChange={e=>{const value=e.target.value;setClaims(items=>items.map(item=>item.id===claim.id?{...item,brand:value,linkedBrandId:undefined,linkedProductId:undefined}:item));searchClaimDirectory(claim.id,"brand",value);}} placeholder="Search live brands or enter a new one"/>{(()=>{const entry=claimDirectoryMatches[claim.id+":brand"];const rows=entry?.query===claim.brand?entry.rows:[];return <>{entry?.loading&&<small>Searching live brands…</small>}{rows.slice(0,6).map((match:any)=><button type="button" className="text-button" key={match.id} onClick={()=>applyClaimDirectoryMatch(claim.id,"brand",match)}>{match.name} · {match.companies?.name||""}</button>)}{claim.linkedBrandId&&<small className="directory-match-success">Existing brand linked · {claim.linkedBrandId}</small>}</>;})()}</label>}
          </>}
          {claims.length>1&&<button type="button" className="remove-entry" onClick={()=>setClaims(items=>items.filter(item=>item.id!==claim.id))}>Remove</button>}
        </div>
      </section>)}
      <button type="button" className="add-entry-button" onClick={addClaim}>+ Add another distributorship claim</button>
    </div>
    <p className="claim-hint">You can enter products manually or optionally upload a CSV for a large list. Exact directory matches fill company and division automatically. Similar names are only suggestions and must be selected manually. New products remain unverified until admin review.</p>
    <details className="csv-import-card"><summary className="csv-optional-summary"><b>Optional: upload a CSV for many products</b><small>Manual entry above is always available. CSV is not required.</small></summary>
      <div className="csv-import-title"><FileSpreadsheet size={19}/><div><b>Upload distributorship CSV</b><small>Upload hundreds of product rows together. Keep the five columns in this order.</small></div></div>
      <button type="button" className="outline-button csv-template-button" onClick={downloadSampleCsv}>Download sample CSV <ArrowRight size={14}/></button>
      <div className="csv-columns"><span>1. Parent Company</span><span>2. Subsidiary Company</span><span>3. Division</span><span>4. Brand</span><span>5. Product Name</span></div>
      <label className="csv-file-picker">Choose CSV file<input type="file" accept=".csv,text/csv" onChange={e=>handleCsvFile(e.target.files?.[0])}/></label>
      {csvFileName&&<p className="csv-file-name">Selected: <b>{csvFileName}</b></p>}
      <div className="csv-actions"><button type="button" className="outline-button" disabled={!csvRows.length||csvMatchBusy} onClick={()=>void fetchCsvRows()}>{csvMatchBusy?"Checking live directory…":"Check live directory — no upload"}</button><button type="button" className="primary-button small" disabled={!csvRows.length||csvMatchBusy||!csvRows.some(row=>row.matchStatus)} onClick={stageCsvRows}>Add checked rows as drafts</button></div>
      {csvStatus&&<p className="csv-status">{csvStatus}</p>}
      {csvRows.length>0&&<div className="csv-preview"><b>All rows · {csvRows.length} total</b><div className="csv-review-summary"><span>{csvRows.filter(row=>row.duplicate).length} repeated product rows</span><span>{csvRows.length-csvRows.filter(row=>row.duplicate).length} first occurrences / unique rows</span></div><div className="csv-table-wrap csv-table-scroll"><table><thead><tr><th>Row</th><th>Parent company</th><th>Subsidiary</th><th>Division</th><th>Brand</th><th>Product</th><th>Directory match / duplicate check</th></tr></thead><tbody>{csvRows.map((row,index)=><tr key={row.id} className={row.duplicate?"csv-duplicate-row":""}><td>{index+1}</td><td>{row.parentCompany||"—"}</td><td>{row.subsidiaryCompany||"—"}</td><td>{row.division||"—"}</td><td>{row.brand||"—"}</td><td>{row.product||"—"}</td><td>{row.duplicate?"Repeated upload row — same as row "+row.duplicateOf:(row.matchStatus||"Not checked")}{!row.duplicate&&(row.productCandidates||[]).length>0&&<label className="csv-master-product-select"><span>Choose master product (company shown)</span><select value={row.selectedProductId||""} onChange={event=>{const selected=(row.productCandidates||[]).find((candidate:any)=>String(candidate.id)===event.target.value);setCsvRows(current=>current.map(item=>item.id!==row.id?item:{...item,selectedProductId:selected?String(selected.id):"",selectedProductName:selected?.name||"",matchedProduct:!!selected,matchedProductId:selected?.id, directoryMatch:selected?.name,matchedCompanyId:selected?(selected.company_id||selected.subsidiary_company_id):undefined,matchedDivisionId:selected?.division_id,matchedBrandId:selected?.brand_id,matchedCompanyName:selected?.companies?.name||"",matchedDivisionName:selected?.divisions?.name||"",matchedBrandName:selected?.brands?.name||"",matchStatus:selected?"Selected master product · "+selected.name+" · canonical company: "+(selected.companies?.name||"Company not linked"):"Product candidate found — select the correct master product"}));}}><option value="">Select matching product…</option>{(row.productCandidates||[]).map((candidate:any)=><option key={candidate.id} value={String(candidate.id)}>{candidate.name} · {candidate.companies?.name||"Company not linked"}{candidate.strength_text?" · "+candidate.strength_text:""}{candidate.dosage_form?" · "+candidate.dosage_form:""}</option>)}</select></label>}</td></tr>)}</tbody></table></div><small>Scroll inside the table to inspect every row. The check compares rows with published Pharma Grid database records. Exact matches can be linked; unmatched rows remain drafts for administrator review.</small></div>}
    </details>
    <p className="form-help">Directory matching now uses live published companies, divisions, brands and products from Pharma Grid. Similar names are suggestions only; select the correct record before linking it.</p>
    </>:<><h2>Review and submit</h2><p>Check your details before sending them to Pharma Grid for verification.</p><div className="how-card"><b>Distributorship claims ({claims.length})</b><p>{claims.map(c=>[c.level,c.company,c.division,c.brand,c.product].filter(Boolean).join(" · ")).join(" | ")}</p><b>What happens next?</b><p>1. Your business account is reviewed for approval.</p><p>2. Each company, division, brand or product claim is reviewed separately.</p><p>3. Once approved, your eligible listing and distributorships can appear in the public directory. You can track account and claim status in your dashboard.</p></div></>}
    <div className="portal-actions">{step>1&&<button className="outline-button" onClick={()=>setStep(step-1)}>Back</button>}{step<3?<button className="primary-button" onClick={()=>{
      if(step===1){
        if(!form.businessName.trim()||(!form.gstin.trim()&&!form.drugLicence.trim())||!form.contact.trim()||form.mobile.replace(/\D/g,"").length<10||!form.address.trim()||!/^[0-9]{6}$/.test(businessPin)||!businessDistrict||!businessState||!(cityQuery==="Other / not listed"?businessCityOther.trim():cityQuery)){
          onNotice("Complete the required business, contact and verified location fields before continuing."); return;
        }
      }
      if(step===2){
        const claimsValid=claims.length>0&&claims.every(c=>c.level==="Product"?(c.product.trim()&&c.company.trim()):c.company.trim()&&(c.level!=="Brand"||c.brand.trim()));
        if(!claimsValid){onNotice("Add at least one company and complete the required fields for the selected distributorship level.");return;}
      }
      setStep(step+1);
    }}>Continue <ArrowRight size={16}/></button>:<button className="primary-button" onClick={async()=>{
      if(applicationSubmitted){onNotice("This registration has already been submitted in this preview session.");return;}
      const city=cityQuery==="Other / not listed"?businessCityOther:cityQuery;
      setAuthBusy(true);
      try {
        const registrationResult = await submitDistributorRegistration(session,{
          legal_business_name:form.businessName.trim(),gstin:form.gstin.trim(),drug_license_number:form.drugLicence.trim(),
          contact_person:form.contact.trim(),login_email:session.user.email||form.email,contact_mobile:form.mobile.trim(),
          business_address:form.address.trim(),business_pincode:businessPin,business_city_name:city,
          business_district_name:businessDistrict,business_state_name:businessState
        },{
          display_name:form.businessName.trim(),public_phone:form.mobile.trim(),
          public_whatsapp:whatsappSameAsMobile?form.mobile.trim():form.whatsapp.trim(),
          public_email:publicEmail.trim(),public_address:form.address.trim()
        },claims.map(c=>({level:c.level.toLowerCase(),company:c.company,division:c.division,brand:c.brand,product:c.product,company_id:c.level==="Company"?(c.linkedCompanyId||null):null,division_id:c.level==="Division"?(c.linkedDivisionId||null):null,brand_id:c.level==="Brand"?(c.linkedBrandId||null):null,product_id:c.level==="Product"?(c.linkedProductId||null):null})));
        setApplicationSubmitted(true);
        const registrationRow = Array.isArray(registrationResult) ? registrationResult[0] : registrationResult;
        const registrationAccountId = registrationRow?.account_id || registrationRow?.id;
        if (registrationAccountId) {
          try {
            await notifyPharmaGridEmail(session,{event:"registration_received",account_id:registrationAccountId});
            onNotice("Registration saved. Your confirmation email has been accepted for sending. Your account is pending admin approval; claims are reviewed separately.");
          } catch (emailError) {
            onNotice("Registration saved successfully, but the confirmation email could not be sent. The registration remains safely submitted for admin review.");
          }
        } else {
          onNotice("Registration saved successfully. Your account is pending admin approval; claims are reviewed separately. The confirmation email could not be linked to the new account automatically.");
        }
      } catch(e) {
        onNotice(e instanceof Error?e.message:"Registration could not be saved. Please review the fields and try again.");
      } finally { setAuthBusy(false); }
    }} disabled={authBusy||applicationSubmitted}>{authBusy?"Submitting securely…":applicationSubmitted?"Submitted for review":"Submit for review"}</button>}</div>{notice&&<div className="inline-notice">{notice}</div>}</div></main></div>;
}
export default App;
