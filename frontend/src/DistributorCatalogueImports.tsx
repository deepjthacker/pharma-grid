import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { unzipSync, strFromU8 } from "fflate";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import { createWorker } from "tesseract.js";
import pdfjsWorker from "pdfjs-dist/legacy/build/pdf.worker.mjs?url";
(pdfjsLib as any).GlobalWorkerOptions.workerSrc = pdfjsWorker;
import type { AuthSession, DistributorCatalogueImportSession } from "./supabase";
import {
  activateDistributorCatalogueImportSession, adminFinalizeDistributorCatalogueImportSession, adminOverrideDistributorCatalogueImportRow,
  adminReviewDistributorCatalogueProposal, createDistributorCatalogueImportSession,
  downloadDistributorCatalogueImportFile, fetchAdminDistributors, fetchDistributorCatalogueImportPage,
  fetchDistributorCatalogueImportSessions, deleteDistributorCatalogueImportSession, saveDistributorCatalogueImportDecision,
  searchDistributorCatalogueMasterCompanies, searchDistributorCatalogueMasterProducts,
  setDistributorCatalogueImportProgress, stageDistributorCatalogueImportRows,
  submitDistributorCatalogueImportSession, uploadDistributorCatalogueImportFile
} from "./supabase";
import { FileSpreadsheet, RefreshCw, Search, ChevronLeft, ChevronRight, UploadCloud, Save, CheckCircle2, Trash2 } from "lucide-react";
import { isCatalogueCandidateCompatible } from "./productMatching.mjs";
import { classifyDistributorPdfMatrix, normalizeBulkStockMatrix, normalizeTwoColumnProductCatalogueMatrix } from "./cataloguePdfParsing.mjs";
import { CatalogueAIResearch } from "./CatalogueAIResearch";
import { CatalogueAIBatchResearch } from "./CatalogueAIBatchResearch";

type ImportRow = Record<string, any>;
const aliases:Record<string,string[]> = {
  product_name:["productname","product","name","medicinename"],
  company_name:["companyname","company","manufacturer","manufacturername"],
  strength:["strength","strengthtext"], dosage_form:["dosageform","form"],
  release_type:["releasetype","release","releaseform"], composition:["composition","ingredients","activeingredients"],
  product_variant:["productvariant","variant"], pack_size:["packsize","pack","packdescription"],
  mrp:["mrp","maximumretailprice"], scheme:["scheme","offerscheme","offer"]
};
const norm=(v:any)=>String(v??"").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/g,"");
function csvMatrix(source:string):string[][] {
  const rows:string[][]=[];let row:string[]=[];let cell="";let quoted=false;
  const push=()=>{row.push(cell);if(row.some(x=>x.trim()))rows.push(row);row=[];cell="";};
  for(let i=0;i<source.length;i++){const ch=source[i];if(ch==='"'&&quoted&&source[i+1]==='"'){cell+='"';i++;}else if(ch==='"'){quoted=!quoted;}else if(ch===","&&!quoted){row.push(cell);cell="";}else if((ch==="\n"||ch==="\r")&&!quoted){if(ch==="\r"&&source[i+1]==="\n")i++;push();}else cell+=ch;}
  if(quoted)throw new Error("The CSV has an unfinished quoted field.");
  if(cell.length||row.length)push();
  return rows;
}
function xlsxMatrix(bytes:ArrayBuffer):string[][] {
  const files=unzipSync(new Uint8Array(bytes));
  const sharedFile=files["xl/sharedStrings.xml"];
  const shared:string[]=sharedFile?Array.from(new DOMParser().parseFromString(strFromU8(sharedFile),"application/xml").getElementsByTagName("si")).map((node:any)=>node.textContent||""):[];
  const sheetName=Object.keys(files).filter(x=>/^xl\/worksheets\/sheet\d+\.xml$/.test(x)).sort()[0];
  if(!sheetName)throw new Error("The Excel workbook does not contain a readable worksheet.");
  const xml=new DOMParser().parseFromString(strFromU8(files[sheetName]),"application/xml");
  const rows=Array.from(xml.getElementsByTagName("row")) as Element[];
  const colIndex=(ref:string)=>{const letters=(ref.match(/^[A-Z]+/i)?.[0]||"A").toUpperCase();let n=0;for(const c of letters)n=n*26+c.charCodeAt(0)-64;return n-1;};
  return rows.map(row=>{
    const cells=Array.from(row.getElementsByTagName("c")) as Element[];
    const values:string[]=[];
    for(const cell of cells){const index=colIndex(cell.getAttribute("r")||"A1");const type=cell.getAttribute("t");let value="";
      if(type==="s"){const v=cell.getElementsByTagName("v")[0]?.textContent||"0";value=shared[Number(v)]||"";}
      else if(type==="inlineStr")value=Array.from(cell.getElementsByTagName("t")).map((t:any)=>t.textContent||"").join("");
      else value=cell.getElementsByTagName("v")[0]?.textContent||"";
      values[index]=value;
    }
    return values.map(v=>v||"");
  }).filter(r=>r.some(v=>String(v||"").trim()));
}
async function pdfMatrix(file:File):Promise<string[][]>{
  const data=new Uint8Array(await file.arrayBuffer());
  const pdf=await (pdfjsLib as any).getDocument({data}).promise;
  const matrix:string[][]=[];
  let extractedRows=0;
  let ocrWorker:Awaited<ReturnType<typeof createWorker>>|null=null;
  try{
    for(let pageNo=1;pageNo<=pdf.numPages;pageNo++){
      matrix.push(["__SOURCE_PAGE__",String(pageNo)]);
      const page=await pdf.getPage(pageNo);const content=await page.getTextContent();
      const items=(content.items||[]).filter((item:any)=>String(item.str||"").trim()).map((item:any)=>({text:String(item.str).trim(),x:Number(item.transform?.[4]||0),y:Number(item.transform?.[5]||0),width:Number(item.width||0)}));
      if(items.length<8||items.reduce((sum:number,item:any)=>sum+String(item.text||"").length,0)<100){
        if(!ocrWorker)ocrWorker=await createWorker("eng");
        const viewport=page.getViewport({scale:1.8});
        const canvas=document.createElement("canvas");
        const context=canvas.getContext("2d");
        if(!context)throw new Error("The browser could not create a canvas for scanned-PDF OCR.");
        canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
        await page.render({canvasContext:context,viewport}).promise;
        const recognized=await ocrWorker.recognize(canvas,{}, {blocks:true});
        const ocrLines=(recognized.data.blocks||[]).flatMap((block:any)=>block.paragraphs||[]).flatMap((paragraph:any)=>paragraph.lines||[]).filter((line:any)=>String(line.text||"").trim()).map((line:any)=>({text:String(line.text).trim(),x:Number(line.bbox?.x0||0),y:Number(line.bbox?.y0||0),right:Number(line.bbox?.x1||0)}));
        const grouped:{y:number;items:any[]}[]=[];
        for(const item of ocrLines.sort((a:any,b:any)=>a.y-b.y||a.x-b.x)){
          let line=grouped.find(x=>Math.abs(x.y-item.y)<=12);
          if(!line){line={y:item.y,items:[]};grouped.push(line);}
          line.items.push(item);
        }
        for(const line of grouped.sort((a,b)=>a.y-b.y)){
          const ordered=line.items.sort((a:any,b:any)=>a.x-b.x);const cells:string[]=[];let current="";let previous:any=null;
          for(const item of ordered){const gap=previous?item.x-previous.right:0;if(previous&&gap>34){cells.push(current.trim());current="";}current+=(current?" ":"")+item.text;previous=item;}
          if(current.trim())cells.push(current.trim());
          if(cells.some(Boolean)){matrix.push(cells);extractedRows++;}
        }
        canvas.width=0;canvas.height=0;
        continue;
      }
      const lines:{y:number;items:any[]}[]=[];
      for(const item of items.sort((a:any,b:any)=>b.y-a.y||a.x-b.x)){let line=lines.find(x=>Math.abs(x.y-item.y)<=3);if(!line){line={y:item.y,items:[]};lines.push(line);}line.items.push(item);}
      for(const line of lines.sort((a,b)=>b.y-a.y)){const ordered=line.items.sort((a:any,b:any)=>a.x-b.x);const cells:string[]=[];let current="";let previous:any=null;
        for(const item of ordered){const gap=previous?item.x-(previous.x+previous.width):0;if(previous&&gap>22){cells.push(current.trim());current="";}current+=(current?" ":"")+item.text;previous=item;}
        if(current.trim())cells.push(current.trim());if(cells.some(Boolean)){matrix.push(cells);extractedRows++;}
      }
    }
  }finally{
    if(ocrWorker)await ocrWorker.terminate();
  }
  if(!extractedRows)throw new Error("No readable text could be extracted from this PDF, even after OCR. Try a clearer scan or a text-based catalogue.");
  const layout=classifyDistributorPdfMatrix(matrix);
  if(layout==="bulk_stock")return normalizeBulkStockMatrix(matrix);
  if(layout==="company_directory")throw new Error("This PDF is a distributor company directory, not a product catalogue. It has been identified correctly but cannot be imported through Product Catalogue Imports yet. A dedicated company-directory importer is still required.");
  if(layout==="product_catalogue"&&matrix.some(row=>row.filter(cell=>["name","productname"].includes(norm(cell))).length>=2&&row.some(cell=>norm(cell).includes("purpack"))))return normalizeTwoColumnProductCatalogueMatrix(matrix);
  const headerIndex=matrix.findIndex(row=>row.some(cell=>["productname","product","medicinename","name"].includes(norm(cell)))&&row.length>=2);
  if(headerIndex<0)throw new Error("PDF text/OCR was extracted, but a product table header could not be identified. Use a catalogue with clear column headings such as Product Name, Company, Strength and MRP.");
  return matrix.slice(headerIndex);
}
async function sha256(file:File){const digest=await crypto.subtle.digest("SHA-256",await file.arrayBuffer());return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");}
function parseRows(matrix:string[][],fileHash:string){
  if(matrix.length<2)throw new Error("The file must contain a header and at least one product row.");
  const headers=matrix[0].map(v=>norm(v));
  const columns:Record<string,number>={};
  Object.entries(aliases).forEach(([field,names])=>columns[field]=headers.findIndex(h=>names.includes(h)));
  if(columns.product_name<0)throw new Error("Required column missing: product_name. company_name is optional.");
  const rows=matrix.slice(1).map((cells,index)=>{
    const original:Record<string,string>={};matrix[0].forEach((h,i)=>{if(String(h||"").trim())original[String(h).trim()]=String(cells[i]??"").trim();});
    const get=(key:string)=>columns[key]>=0?String(cells[columns[key]]??"").trim():"";
    const product_name=get("product_name");
    return {row_number:index+2,row_hash:fileHash+":"+String(index+2),original_record:{...original,normalized_fields:{
      product_name,company_name:get("company_name"),strength:get("strength"),dosage_form:get("dosage_form"),
      release_type:get("release_type"),composition:get("composition"),product_variant:get("product_variant"),
      pack_size:get("pack_size"),mrp:get("mrp"),scheme:get("scheme")
    }},product_name,company_name:get("company_name")||null,strength:get("strength")||null,
      dosage_form:get("dosage_form")||null,release_type:get("release_type")||null,composition:get("composition")||null,
      product_variant:get("product_variant")||null,pack_size:get("pack_size")||null,
      mrp:get("mrp")?Number(get("mrp").replace(/[^0-9.]/g,""))||null:null,scheme:get("scheme")||null};
  });
  if(!rows.length)throw new Error("No product_name values were found.");
  const missingProduct=rows.find(r=>!String(r.product_name||"").trim());
  if(missingProduct)throw new Error("CSV row "+missingProduct.row_number+": product_name is required. Correct the source file and upload it again.");
  if(rows.length>25000)throw new Error("Maximum 25,000 product rows per import.");
  return rows;
}
const candidateCompatible=(row:any,c:any)=>isCatalogueCandidateCompatible(row,c);
const wordTokens=(value:any)=>String(value||"").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim().split(/\s+/).filter(Boolean);
const productWordScore=(query:any,candidate:any)=>{
  const q=wordTokens(query), n=wordTokens(candidate?.product_name||candidate?.name);
  if(!q.length||!n.length)return 0;
  const nset=new Set(n);
  const overlap=q.filter(t=>nset.has(t)).length;
  const coverage=overlap/q.length, precision=overlap/n.length;
  const compactQ=q.join(""),compactN=n.join("");
  const phrase=compactN===compactQ?0.15:(compactN.includes(compactQ)||compactQ.includes(compactN)?0.08:0);
  return Math.min(100,Math.round((coverage*0.65+precision*0.20+phrase)*100));
};
const rankProductCandidates=(query:any,candidates:any[])=>[...(candidates||[])].map(candidate=>({...candidate,_wordScore:productWordScore(query,candidate)})).sort((a,b)=>b._wordScore-a._wordScore||String(a.product_name||a.name||"").localeCompare(String(b.product_name||b.name||"")));
const statusLabel=(v:string)=>String(v||"").replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase());
const filters=[["all","All"],["exact_match","Exact matches"],["possible_match","Possible matches"],["unmatched","Unmatched"],["company_mismatch","Company mismatch"],["pending_review","Pending review"],["approved","Approved"],["skipped","Skipped"]];
export function DistributorCatalogueImports({session,accountId,isAdmin=false,onNotice}:{session:AuthSession;accountId?:string;isAdmin?:boolean;onNotice?:(message:string)=>void}){
  const [accounts,setAccounts]=useState<any[]>([]);
  const [selectedAccount,setSelectedAccount]=useState(accountId||"");
  const [sessions,setSessions]=useState<DistributorCatalogueImportSession[]>([]);
  const [active,setActive]=useState<DistributorCatalogueImportSession|null>(null);
  const [rows,setRows]=useState<ImportRow[]>([]);
  const [page,setPage]=useState(1);const [pageSize,setPageSize]=useState(100);const [filter,setFilter]=useState("all");
  const [search,setSearch]=useState("");const [appliedSearch,setAppliedSearch]=useState("");const [total,setTotal]=useState(0);
  const [file,setFile]=useState<File|null>(null);const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");const [message,setMessage]=useState("");
  const [productSearch,setProductSearch]=useState<Record<string,string>>({});const [productResults,setProductResults]=useState<Record<string,any[]>>({});
  const [companySearch,setCompanySearch]=useState<Record<string,string>>({});const [companyResults,setCompanyResults]=useState<Record<string,any[]>>({});
  const [proposalCompany,setProposalCompany]=useState<Record<string,string>>({});const [proposalCompanyName,setProposalCompanyName]=useState<Record<string,string>>({});const [proposalProduct,setProposalProduct]=useState<Record<string,string>>({});
  const [savingRow,setSavingRow]=useState<string|null>(null);const [selectedMatch,setSelectedMatch]=useState<Record<string,string>>({});const [selectedMatchDetails,setSelectedMatchDetails]=useState<Record<string,any>>({});
  const [reviewNotes,setReviewNotes]=useState<Record<string,string>>({});
  const [overrideTarget,setOverrideTarget]=useState<{row:ImportRow;product:any}|null>(null);
  const [overrideNote,setOverrideNote]=useState("");
  const [overrideBusy,setOverrideBusy]=useState(false);
  const [adminAccountsLoading,setAdminAccountsLoading]=useState(false);
  const [confirmDelete,setConfirmDelete]=useState<DistributorCatalogueImportSession|null>(null);
  const [deletingSessionId,setDeletingSessionId]=useState<string|null>(null);
  const maxPage=Math.max(1,Math.ceil(total/pageSize));
  const selectedAccountName=accounts.find(a=>a.id===(active?.account_id||selectedAccount))?.legal_business_name||(isAdmin?"Selected distributor":"Distributor");
  const deleteSession=async(s:DistributorCatalogueImportSession)=>{
    setDeletingSessionId(s.id);setError("");setMessage("");
    try{
      const result=await deleteDistributorCatalogueImportSession(session,s.id);
      if(active?.id===s.id)setActive(null);
      setConfirmDelete(null);
      await loadSessions();
      setMessage("Import session deleted. Existing distributor catalogue links and master product records were not changed.");
      if(!result.fileDeleted)setError("The import session was deleted, but its original uploaded file could not be removed from storage. Contact an administrator to clean up the orphaned file.");
    }catch(e){setError(e instanceof Error?e.message:"Could not delete this import session.");}
    finally{setDeletingSessionId(null);}
  };
  const loadSessions=async()=>{
    setError("");
    try{const data=await fetchDistributorCatalogueImportSessions(session,isAdmin?undefined:selectedAccount||accountId);const list=Array.isArray(data)?data:[];setSessions(list);setActive(current=>current?(list.find((x:any)=>x.id===current.id)||current):null);}
    catch(e){setError(e instanceof Error?e.message:"Could not load import history.");}
  };
  useEffect(()=>{if(isAdmin){setAdminAccountsLoading(true);fetchAdminDistributors(session).then(data=>{const list=data||[];setAccounts(list);if(!selectedAccount&&list[0])setSelectedAccount(list[0].id);}).catch(e=>setError(e instanceof Error?e.message:"Could not load distributors.")).finally(()=>setAdminAccountsLoading(false));}},[session.user.id,isAdmin]);
  useEffect(()=>{if(!isAdmin&&accountId)setSelectedAccount(accountId);},[accountId,isAdmin]);
  useEffect(()=>{void loadSessions();},[session.user.id,selectedAccount,isAdmin,accountId]);
  const loadPage=async(target=active,p=page,ps=pageSize,f=filter,q=appliedSearch)=>{
    if(!target)return;setLoading(true);setError("");
    try{const result=await fetchDistributorCatalogueImportPage(session,target.id,p,ps,f,q);setRows(result?.rows||[]);setTotal(Number(result?.total_count||0));setPage(p);setPageSize(ps);}
    catch(e){setError(e instanceof Error?e.message:"Could not load this import page.");}
    finally{setLoading(false);}
  };
  useEffect(()=>{if(active)void loadPage(active,page,pageSize,filter,appliedSearch);},[active?.id,page,pageSize,filter,appliedSearch]);
  const openSession=async(s:DistributorCatalogueImportSession)=>{
    const savedFilter=filters.some(([value])=>value===s.last_filter)?(s.last_filter||"all"):"all";
    const savedSearch=s.last_search||"";
    const savedPage=s.last_page||1;
    const savedSize=[50,100,200].includes(s.page_size)?s.page_size:100;
    setActive(s);setPage(savedPage);setPageSize(savedSize);setFilter(savedFilter);setSearch(savedSearch);setAppliedSearch(savedSearch);
    if(isAdmin||!["submitted","completed"].includes(s.status)){
      try{const updated=await setDistributorCatalogueImportProgress(session,s.id,savedPage,savedSize,false,savedFilter,savedSearch);if(updated)setActive(updated);}catch{}
    }
  };
  const upload=async()=>{
    if(!file||!selectedAccount)return;setBusy(true);setError("");setMessage("");
    let created:DistributorCatalogueImportSession|null=null;
    try{
      const fileHash=await sha256(file);const existing=sessions.find(s=>s.account_id===selectedAccount&&s.file_sha256===fileHash);
      if(existing)throw new Error("This exact file already has an import session. Open the existing session to resume it.");
      const lowerName=file.name.toLowerCase();
      const ext=lowerName.endsWith(".pdf")?"pdf":lowerName.endsWith(".xlsx")?"xlsx":"csv";
      if(file.size>20*1024*1024)throw new Error("Maximum PDF/Excel/CSV upload size is 20 MB.");
      if(ext==="pdf")setMessage("Extracting PDF text; scanned pages will use browser OCR. Large catalogues may take several minutes.");
      const matrix=ext==="pdf"?await pdfMatrix(file):ext==="xlsx"?xlsxMatrix(await file.arrayBuffer()):csvMatrix((await file.text()).replace(/^\uFEFF/,""));
      const staged=parseRows(matrix,fileHash);const sessionId=crypto.randomUUID();
      const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(0,120)||("catalogue."+ext);
      const filePath=selectedAccount+"/"+sessionId+"/"+safeName;
      await uploadDistributorCatalogueImportFile(session,file,filePath);
      created=await createDistributorCatalogueImportSession(session,{
        id:sessionId,account_id:selectedAccount,created_by:session.user.id,file_name:file.name,file_sha256:fileHash,
        file_size_bytes:file.size,file_path:filePath,total_rows:staged.length,staged_rows:0,status:"paused",idempotency_key:crypto.randomUUID()
      });
      for(let start=0;start<staged.length;start+=100){
        await stageDistributorCatalogueImportRows(session,staged.slice(start,start+100).map(r=>({...r,session_id:sessionId})));
        setMessage("Saving original rows: "+Math.min(start+100,staged.length).toLocaleString("en-IN")+" / "+staged.length.toLocaleString("en-IN"));
      }
      const activated=await activateDistributorCatalogueImportSession(session,sessionId);
      setFile(null);setMessage("Import saved. Product matching will continue on the server, even after you sign out.");
      setActive(activated||created);await loadSessions();setPage(1);setFilter("all");setAppliedSearch("");
      onNotice?.("Distributor catalogue import uploaded and saved. Matching is running in the background.");
    }catch(e){setError(e instanceof Error?e.message:"The import could not be saved.");if(created){setActive(created);await loadSessions();}}
    finally{setBusy(false);}
  };
  const resumeIncomplete=async(s:DistributorCatalogueImportSession)=>{
    setBusy(true);setError("");setMessage("");
    try{
      const blob=await downloadDistributorCatalogueImportFile(session,s.file_path);const restored=new File([blob],s.file_name);
      const resumeName=s.file_name.toLowerCase();const matrix=resumeName.endsWith(".pdf")?await pdfMatrix(restored):resumeName.endsWith(".xlsx")?xlsxMatrix(await restored.arrayBuffer()):csvMatrix((await restored.text()).replace(/^\uFEFF/,""));
      const staged=parseRows(matrix,s.file_sha256);
      for(let start=0;start<staged.length;start+=100)await stageDistributorCatalogueImportRows(session,staged.slice(start,start+100).map(r=>({...r,session_id:s.id})));
      const activated=await activateDistributorCatalogueImportSession(session,s.id);await loadSessions();await openSession(activated||s);
      setMessage("Original file restored and missing staging rows recovered. Background matching is active.");
    }catch(e){setError(e instanceof Error?e.message:"Could not resume the incomplete upload.");}
    finally{setBusy(false);}
  };
  const saveDecision=async(row:ImportRow,decision:string,extra:any={})=>{
    setSavingRow(row.id);setError("");setMessage("");
    try{
      await saveDistributorCatalogueImportDecision(session,row.id,decision,extra);
      setMessage("Row "+row.row_number+" saved.");
      await loadPage(active,page,pageSize,filter,appliedSearch);await loadSessions();
    }catch(e){setError(e instanceof Error?e.message:"Could not save this row decision.");}
    finally{setSavingRow(null);}
  };
  const searchProducts=async(row:ImportRow)=>{
    setError("");try{const found=await searchDistributorCatalogueMasterProducts(session,productSearch[row.id]||row.product_name);setProductResults(old=>({...old,[row.id]:found||[]}));}
    catch(e){setError(e instanceof Error?e.message:"Master product search failed.");}
  };
  const searchCompanies=async(row:ImportRow)=>{
    setError("");try{const found=await searchDistributorCatalogueMasterCompanies(session,companySearch[row.id]||row.company_name||"");setCompanyResults(old=>({...old,[row.id]:found||[]}));}
    catch(e){setError(e instanceof Error?e.message:"Company search failed.");}
  };
  const changePage=async(next:number)=>{if(!active)return;const target=Math.max(1,Math.min(maxPage,next));if(isAdmin||!["submitted","completed"].includes(active.status))await setDistributorCatalogueImportProgress(session,active.id,target,pageSize,false,filter,appliedSearch);setPage(target);};
  const changeSize=async(next:number)=>{if(!active)return;if(isAdmin||!["submitted","completed"].includes(active.status))await setDistributorCatalogueImportProgress(session,active.id,1,next,false,filter,appliedSearch);setPage(1);setPageSize(next);};
  const pause=async()=>{if(!active)return;setBusy(true);try{const updated=await setDistributorCatalogueImportProgress(session,active.id,page,pageSize,true,filter,appliedSearch);setActive(updated||active);setMessage("Saved. You can sign out safely and resume this import later.");setActive(null);await loadSessions();}catch(e){setError(e instanceof Error?e.message:"Could not save session progress.");}finally{setBusy(false);}};
  const submit=async()=>{if(!active)return;setBusy(true);setError("");try{const result=await submitDistributorCatalogueImportSession(session,active.id);setActive(result||active);setMessage("Submitted for administrator review. Existing product records remain unchanged; new product proposals are not created until an administrator approves them.");await loadSessions();await loadPage(result||active,1,pageSize,"all","");}catch(e){setError(e instanceof Error?e.message:"Could not submit this import.");}finally{setBusy(false);}};
  const adminFinalize=async()=>{if(!active)return;setBusy(true);setError("");try{const result=await adminFinalizeDistributorCatalogueImportSession(session,active.id);setActive(result||active);setMessage(result?.status==="completed"?"Import completed. Existing master products were linked to the distributor catalogue; approved proposals remain unpublished pending master verification.":"Pending product proposals still require administrator decisions.");await loadSessions();await loadPage(result||active,1,pageSize,"all","");}catch(e){setError(e instanceof Error?e.message:"Could not finalize this import.");}finally{setBusy(false);}};
  const adminOverrideMatch=async()=>{
    if(!overrideTarget)return;
    const {row,product}=overrideTarget;
    setOverrideBusy(true);setError("");setMessage("");
    try{
      await adminOverrideDistributorCatalogueImportRow(session,row.id,product.id,overrideNote.trim());
      setSelectedMatch(old=>({...old,[row.id]:product.id}));
      setSelectedMatchDetails(old=>({...old,[row.id]:{name:product.name,company:product.companies?.name||product.subsidiary_companies?.name,strength:product.strength_text,form:product.dosage_form,release:product.release_type}}));
      setOverrideTarget(null);setOverrideNote("");
      setMessage("Administrator override saved. The uploaded catalogue row is linked to the selected existing master product; the master product record was not changed.");
      await loadPage(active,page,pageSize,filter,appliedSearch);await loadSessions();
    }catch(e){setError(e instanceof Error?e.message:"Could not save the administrator override.");}
    finally{setOverrideBusy(false);}
  };
  const adminLinkProposal=async(row:any,candidate:any)=>{
    if(!active)return;setSavingRow(row.id);setError("");
    try{
      await adminReviewDistributorCatalogueProposal(session,row.id,"linked_existing","Administrator explicitly selected this existing master product.",candidate.product_id||candidate.id);
      setMessage("Proposal linked to the selected canonical master product. No new product was created.");
      await loadPage();await loadSessions();
    }catch(e){setError(e instanceof Error?e.message:"Could not link this proposal to the selected master product.");}
    finally{setSavingRow(null);}
  };
  const pageRows=useMemo(()=>rows,[rows]);
  const canEdit=!!active&&!["submitted","completed"].includes(active.status);
  const autoAppliedRows=useRef(new Set<string>());
  useEffect(()=>{
    if(!canEdit||!active||!pageRows.length)return;
    const normalizeIdentity=(value:any)=>String(value??"").toLowerCase().normalize("NFKD").replace(/[\\u0300-\\u036f]/g,"").replace(/[^a-z0-9]/g,"");
    for(const row of pageRows){
      if(row.match_status!=="exact_match"||row.decision||row.selected_product_id||autoAppliedRows.current.has(row.id))continue;
      const compatible=(row.match_candidates||[]).filter((candidate:any)=>candidateCompatible(row,candidate));
      if(compatible.length!==1)continue;
      const candidate=compatible[0];
      if(normalizeIdentity(candidate.product_name||candidate.name)!==normalizeIdentity(row.product_name))continue;
      const sourceCompany=normalizeIdentity(row.company_name);
      const candidateCompany=normalizeIdentity(candidate.company_name||candidate.companies?.name||candidate.subsidiary_companies?.name);
      // Company identification is suggestion-only. Without source company
      // context, leave the product link for administrator review.
      if(!sourceCompany||!candidateCompany||sourceCompany!==candidateCompany)continue;
      const productId=candidate.product_id||candidate.id;
      if(!productId)continue;
      autoAppliedRows.current.add(row.id);
      void saveDecision(row,"use_existing",{selectedProductId:productId,note:"Automatically linked: unique exact-name match with compatible identity fields; catalogue publication still requires approval."});
    }
  },[pageRows,active?.id,canEdit]);
  const counts=active?Math.min(active.total_rows,active.reviewed_rows):0;
  return <section className="catalogue-import-workspace">
    <div className="catalogue-import-heading"><div><p className="eyebrow">{isAdmin?"ADMINISTRATOR WORKSPACE":"DISTRIBUTOR PORTAL"}</p><h2>Product Catalogue & Imports</h2><p className="muted">Upload once, review in manageable pages, and resume from any device. Unique exact matches with compatible identity fields are linked automatically; ambiguous rows remain for review. Catalogue publication still requires approval.</p></div>{active&&<button className="outline-button" onClick={()=>void pause()} disabled={busy}><Save size={15}/> Save & exit</button>}</div>
    {isAdmin&&<CatalogueAIResearch session={session} isAdmin={isAdmin}/>}
    {isAdmin&&active&&<CatalogueAIBatchResearch session={session} sessionId={active.id} rows={pageRows} isAdmin={isAdmin}/>}
    {isAdmin&&<div className="catalogue-import-admin-select"><label>Distributor account<select value={selectedAccount} disabled={adminAccountsLoading} onChange={e=>{setSelectedAccount(e.target.value);setActive(null);}}><option value="">Select distributor</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.legal_business_name} · {a.business_city_name||a.business_state_name||""}</option>)}</select></label></div>}
    {!active?<><div className="catalogue-import-upload-card"><div><FileSpreadsheet size={22}/><div><b>Start a new import</b><p>PDF, CSV or Excel (.xlsx), up to 25,000 product rows and 20 MB. PDF extraction supports selectable-text catalogues; scanned PDF OCR is a later stage.</p></div></div><label className="catalogue-import-file">Choose PDF / CSV / Excel file<input type="file" accept=".pdf,application/pdf,.csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={e=>setFile(e.target.files?.[0]||null)}/></label><span className="muted">{file?file.name:"No file selected"}</span><button className="primary-button" disabled={!file||!selectedAccount||busy} onClick={()=>void upload()}>{busy?"Uploading and saving…":<><UploadCloud size={15}/> Upload & create import</>}</button></div>
      <div className="catalogue-import-history"><div className="catalogue-import-section-heading"><h3>Import sessions</h3><button className="outline-button" onClick={()=>void loadSessions()}><RefreshCw size={14}/> Refresh</button></div>{sessions.length?sessions.map(s=><article key={s.id} className="catalogue-import-session-card"><div><b>{s.file_name}</b><small>{s.total_rows.toLocaleString("en-IN")} rows · {new Date(s.created_at).toLocaleString("en-IN")}</small><small>{isAdmin?(accounts.find(a=>a.id===s.account_id)?.legal_business_name||s.account_id):"Your distributor account"} · {statusLabel(s.status)}</small><div className="catalogue-import-progress"><span><i style={{width:(s.total_rows?Math.min(100,s.processed_rows/s.total_rows*100):0)+"%"}}/></span><small>{s.processed_rows}/{s.total_rows} matched · {s.reviewed_rows} reviewed</small></div>{s.worker_last_error&&<small className="auth-error">{s.worker_last_error}</small>}</div><div className="catalogue-import-session-actions"><button className="outline-button" onClick={()=>s.staged_rows<s.total_rows?void resumeIncomplete(s):void openSession(s)} disabled={busy}>{s.staged_rows<s.total_rows?"Resume upload":s.status==="failed"?"Retry failed chunk":"Open / resume"}</button>{(isAdmin||!["submitted","completed"].includes(s.status))&&<button className="catalogue-import-delete-button" onClick={()=>setConfirmDelete(s)} disabled={busy||deletingSessionId===s.id}><Trash2 size={14}/> Delete</button>}</div></article>):<p className="dashboard-empty">No product catalogue imports have been created yet.</p>}</div>
    </>:<div className="catalogue-import-session-work">
      <div className="catalogue-import-session-title"><div><button className="text-button" onClick={()=>{setActive(null);void loadSessions();}}>← All import sessions</button><button className="outline-button" onClick={()=>{void loadSessions();void loadPage(active,page,pageSize,filter,appliedSearch);}}><RefreshCw size={14}/> Refresh session</button><h3>{active.file_name}</h3><p className="muted">{selectedAccountName} · Created {new Date(active.created_at).toLocaleString("en-IN")}</p></div><span className={"status-pill "+active.status}>{statusLabel(active.status)}</span></div>
      <div className="catalogue-import-metrics"><article><small>Rows in file</small><b>{active.total_rows.toLocaleString("en-IN")}</b></article><article><small>Matched</small><b>{active.matched_rows.toLocaleString("en-IN")}</b></article><article><small>Unmatched</small><b>{active.unmatched_rows.toLocaleString("en-IN")}</b></article><article><small>Reviewed</small><b>{counts.toLocaleString("en-IN")}</b></article><article><small>Pending</small><b>{Math.max(0,active.total_rows-counts).toLocaleString("en-IN")}</b></article></div>
      <div className="catalogue-import-progress large"><span><i style={{width:(active.total_rows?Math.min(100,active.processed_rows/active.total_rows*100):0)+"%"}}/></span><small>Matching progress: {active.processed_rows.toLocaleString("en-IN")} / {active.total_rows.toLocaleString("en-IN")} · Last processed row {active.last_processed_row||0} · Last reviewed row {active.last_reviewed_row||0} · Last saved {new Date(active.last_saved_at).toLocaleString("en-IN")}</small></div>
      {active.worker_last_error&&<div className="auth-error">{active.worker_last_error}<button className="outline-button" disabled={busy} onClick={()=>void resumeIncomplete(active)}>Retry failed chunk</button></div>}
      <div className="catalogue-import-controls"><div className="catalogue-import-filter-row"><label>Filter<select value={filter} onChange={e=>{const next=e.target.value;setFilter(next);setPage(1);if(isAdmin||!["submitted","completed"].includes(active.status))void setDistributorCatalogueImportProgress(session,active.id,1,pageSize,false,next,appliedSearch).catch(err=>setError(err instanceof Error?err.message:"Could not save filter state."));}}>{filters.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><form onSubmit={e=>{e.preventDefault();const next=search.trim();setAppliedSearch(next);setPage(1);if(isAdmin||!["submitted","completed"].includes(active.status))void setDistributorCatalogueImportProgress(session,active.id,1,pageSize,false,filter,next).catch(err=>setError(err instanceof Error?err.message:"Could not save search state."));}}><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search product or company"/><button className="outline-button">Search</button></form><label>Rows per page<select value={pageSize} onChange={e=>void changeSize(Number(e.target.value))}><option value={50}>50</option><option value={100}>100</option><option value={200}>200</option></select></label></div><small>Showing {total?((page-1)*pageSize+1):0}–{Math.min(page*pageSize,total)} of {total.toLocaleString("en-IN")} rows · Page {page} of {maxPage}</small></div>
      {loading?<p className="muted">Loading selected page…</p>:pageRows.length?<div className="catalogue-import-row-list">{pageRows.map(row=><article key={row.id} className="catalogue-import-row-card"><header><div><b>Row {row.row_number} · {row.product_name}</b><small>{row.company_name||"CSV company not supplied"} · {row.strength||"Strength not supplied"} · {row.dosage_form||"Form not supplied"}</small></div><span className={"status-pill "+row.match_status}>{statusLabel(row.match_status)}</span></header><div className="catalogue-import-row-meta">{[row.release_type,row.composition,row.product_variant,row.pack_size,row.mrp?"MRP ₹"+row.mrp:null,row.scheme].filter(Boolean).join(" · ")}</div>
        {row.match_candidates?.length>0&&<div className="catalogue-import-candidates"><b>Best word matches in product directory</b>{row.match_candidates.length>row.match_candidates.filter((c:any)=>candidateCompatible(row,c)).length&&<small>{row.match_candidates.length-row.match_candidates.filter((c:any)=>candidateCompatible(row,c)).length} candidate(s) hidden because strength, form, release, composition, variant or pack details conflict.</small>}{(()=>{const ranked=rankProductCandidates(row.product_name,row.match_candidates.filter((c:any)=>candidateCompatible(row,c))).slice(0,8);const top=ranked[0];const selectedId=selectedMatch[row.id]||row.selected_product_id||(top?(top.product_id||top.id):"");const selected=ranked.find((x:any)=>(x.product_id||x.id)===selectedId);const saved=!!row.selected_product_id&&row.selected_product_id===selectedId;const canApply=canEdit||(isAdmin&&active.status==="submitted"&&row.proposal_status==="pending");return ranked.length?<><select className="catalogue-import-match-select" value={selectedId} onChange={e=>{const c=ranked.find((x:any)=>(x.product_id||x.id)===e.target.value);if(c){const id=c.product_id||c.id;setSelectedMatch(old=>({...old,[row.id]:id}));setSelectedMatchDetails(old=>({...old,[row.id]:{name:c.product_name||c.name,company:c.company_name||c.companies?.name||c.subsidiary_companies?.name,strength:c.strength_text,form:c.dosage_form,release:c.release_type}}));if(isAdmin&&active.status==="submitted"&&row.proposal_status==="pending")void adminLinkProposal(row,c);else void saveDecision(row,"use_existing",{selectedProductId:id});}}} disabled={!canApply||savingRow===row.id}><option value="">Select a product…</option>{ranked.map((c:any)=><option key={c.product_id||c.id} value={c.product_id||c.id}>{c.product_name||c.name} · {c.company_name||c.companies?.name||"Company not linked"} · {c._wordScore}% word match{c.strength_text?" · "+c.strength_text:""}</option>)}</select>{selected&&<div className="catalogue-import-selected-match"><CheckCircle2 size={16}/><span><b>{saved?"Selected product: ":"Top suggested match: "}{selected.product_name||selected.name}</b><small>{[selected.company_name||selected.companies?.name||selected.subsidiary_companies?.name,selected.strength_text,selected.dosage_form,selected.release_type].filter(Boolean).join(" · ")}</small><small>{saved?"Selection already saved": "Highest-ranked compatible candidate · "+selected._wordScore+"% name match · not yet saved"}</small></span></div>}{!saved&&canApply&&<button type="button" className="outline-button" disabled={savingRow===row.id} onClick={()=>{if(isAdmin&&active.status==="submitted"&&row.proposal_status==="pending")void adminLinkProposal(row,selected);else void saveDecision(row,"use_existing",{selectedProductId:selectedId});}}>{savingRow===row.id?"Saving…":"Use suggested match"}</button>}{ranked.slice(0,3).map((c:any)=><div key={c.product_id||c.id} className={"catalogue-import-candidate "+((c.product_id||c.id)===selectedId?"selected":"")}><span><b>{c.product_name||c.name}</b><small>{c._wordScore}% word match · {[c.company_name||c.companies?.name||c.subsidiary_companies?.name,c.strength_text,c.dosage_form,c.release_type,c.verification_status].filter(Boolean).join(" · ")}</small></span>{(c.product_id||c.id)===selectedId&&<b className="catalogue-import-selected-label">TOP MATCH</b>}</div>)}</>:<small>No compatible directory match. Search by another name or propose a product.</small>;})()}</div>}
        {canEdit&&<div className="catalogue-import-row-actions">{selectedMatchDetails[row.id]&&<div className="catalogue-import-selected-match"><CheckCircle2 size={16}/><span><b>Selected product: {selectedMatchDetails[row.id].name}</b><small>{[selectedMatchDetails[row.id].company,selectedMatchDetails[row.id].strength,selectedMatchDetails[row.id].form,selectedMatchDetails[row.id].release].filter(Boolean).join(" · ")}</small><small>{savingRow===row.id?"Saving selection…":"Selection saved for this row"}</small></span></div>}<div className="catalogue-import-search"><input value={productSearch[row.id]||""} onChange={e=>setProductSearch(old=>({...old,[row.id]:e.target.value}))} placeholder="Search alternative master product"/><button className="outline-button" onClick={()=>void searchProducts(row)}><Search size={14}/> Search</button></div>{(productResults[row.id]||[]).length>0&&<small>{productResults[row.id].length} master product result(s). Results with identity conflicts are shown for inspection but cannot be linked from this screen.</small>}{rankProductCandidates(productSearch[row.id]||row.product_name,productResults[row.id]||[]).slice(0,20).map((p:any)=>{const compatible=candidateCompatible(row,p);return <div className={"catalogue-import-manual-result "+(!compatible?"conflict":"")} key={p.id}><button type="button" className="catalogue-import-result" disabled={!compatible||savingRow===row.id} onClick={()=>{setSelectedMatch(old=>({...old,[row.id]:p.id}));setSelectedMatchDetails(old=>({...old,[row.id]:{name:p.name,company:p.companies?.name||p.subsidiary_companies?.name,strength:p.strength_text,form:p.dosage_form,release:p.release_type}}));void saveDecision(row,"use_existing",{selectedProductId:p.id});}}>{(selectedMatch[row.id]||row.selected_product_id)===p.id?"✓ SELECTED · ":""}{p.name} · {p.companies?.name||p.subsidiary_companies?.name||"Company not linked"} · {p._wordScore}% word match{p.strength_text?" · "+p.strength_text:""}</button>{!compatible&&<><small className="catalogue-import-conflict-note">Shown for confirmation only — identity details conflict or are missing (strength, dosage form, release, composition, variant or pack). Distributor users cannot link this result.</small>{isAdmin&&<button type="button" className="catalogue-import-admin-override" disabled={savingRow===row.id} onClick={()=>{setOverrideTarget({row,product:p});setOverrideNote("");}}>Admin override & link</button>}</>}</div>;})}
          <details><summary>Propose new product under existing company</summary><div className="catalogue-import-search"><input value={companySearch[row.id]||""} onChange={e=>setCompanySearch(old=>({...old,[row.id]:e.target.value}))} placeholder="Search master company"/><button className="outline-button" onClick={()=>void searchCompanies(row)}>Find company</button></div>{(companyResults[row.id]||[]).map((c:any)=><button className="catalogue-import-result" key={c.id} onClick={()=>setProposalCompany(old=>({...old,[row.id]:c.id}))}>{c.name}{proposalCompany[row.id]===c.id?" · Selected":""}</button>)}<input value={proposalProduct[row.id]??row.product_name} onChange={e=>setProposalProduct(old=>({...old,[row.id]:e.target.value}))} placeholder="Proposed product name"/><button className="primary-button" disabled={!proposalCompany[row.id]||savingRow===row.id} onClick={()=>void saveDecision(row,"propose_new_product",{proposedCompanyId:proposalCompany[row.id],proposedProductName:proposalProduct[row.id]||row.product_name})}>Save product proposal</button></details>
          <details><summary>Propose new company and product</summary><input value={proposalCompanyName[row.id]||""} onChange={e=>setProposalCompanyName(old=>({...old,[row.id]:e.target.value}))} placeholder="New company name"/><input value={proposalProduct[row.id]??row.product_name} onChange={e=>setProposalProduct(old=>({...old,[row.id]:e.target.value}))} placeholder="Proposed product name"/><button className="primary-button" disabled={!proposalCompanyName[row.id]?.trim()||savingRow===row.id} onClick={()=>void saveDecision(row,"propose_new_company_product",{proposedCompanyName:proposalCompanyName[row.id],proposedProductName:proposalProduct[row.id]||row.product_name})}>Save company + product proposal</button></details>
          <button className="catalogue-import-skip" disabled={savingRow===row.id} onClick={()=>void saveDecision(row,"skip")}>Skip this row</button>
        </div>}
        {row.decision&&<div className="catalogue-import-decision"><CheckCircle2 size={15}/> {statusLabel(row.decision)}{row.selected_product_name?" · Linked product: "+row.selected_product_name+(row.selected_product_company?" · "+row.selected_product_company:""):""}{row.proposal_status?" · Proposal "+statusLabel(row.proposal_status):""}{row.admin_note?" · "+row.admin_note:""}{row.admin_override?" · ADMIN OVERRIDE: "+(row.admin_override_note||"Reason recorded"):""}</div>}
        {isAdmin&&active.status==="submitted"&&row.proposal_status==="pending"&&<div className="catalogue-import-admin-review"><input value={reviewNotes[row.id]||""} onChange={e=>setReviewNotes(old=>({...old,[row.id]:e.target.value}))} placeholder="Optional admin review note"/><button className="primary-button" onClick={async()=>{setSavingRow(row.id);try{await adminReviewDistributorCatalogueProposal(session,row.id,"approved",reviewNotes[row.id]||"");await loadPage();}catch(e){setError(e instanceof Error?e.message:"Approval failed.");}finally{setSavingRow(null);}}}>Approve proposal</button><button className="outline-button" onClick={async()=>{setSavingRow(row.id);try{await adminReviewDistributorCatalogueProposal(session,row.id,"rejected",reviewNotes[row.id]||"");await loadPage();}catch(e){setError(e instanceof Error?e.message:"Rejection failed.");}finally{setSavingRow(null);}}}>Reject</button></div>}
      </article>)}</div>:<p className="dashboard-empty">No rows match this filter.</p>}
      <div className="catalogue-import-pagination"><button className="outline-button" disabled={page<=1||loading} onClick={()=>void changePage(page-1)}><ChevronLeft size={15}/> Previous</button><span>Page {page} / {maxPage}</span><button className="outline-button" disabled={page>=maxPage||loading} onClick={()=>void changePage(page+1)}>Next <ChevronRight size={15}/></button></div>
      <div className="catalogue-import-footer">{active.status!=="submitted"&&active.status!=="completed"&&<button className="primary-button" disabled={busy||active.processed_rows<active.total_rows||counts<active.total_rows} onClick={()=>void submit()}>{busy?"Submitting…":"Submit for administrator review"}</button>}{isAdmin&&active.status==="submitted"&&<button className="primary-button" disabled={busy} onClick={()=>void adminFinalize()}>{busy?"Finalizing…":"Finalize catalogue links & close session"}</button>}{active.status==="submitted"&&!isAdmin&&<p className="muted">Submitted. Administrator review is pending. You can leave this page; the session remains available in your history.</p>}</div>
    </div>}
    {overrideTarget&&createPortal(<div className="catalogue-import-override-backdrop" role="presentation"><div className="catalogue-import-override-dialog" role="dialog" aria-modal="true" aria-labelledby="catalogue-override-title"><h3 id="catalogue-override-title">Confirm administrator override</h3><p><b>Uploaded catalogue entry:</b> {overrideTarget.row.product_name}</p><p><b>Selected master product:</b> {overrideTarget.product.name} · {overrideTarget.product.companies?.name||overrideTarget.product.subsidiary_companies?.name||"Company not linked"}</p><p><b>Master identity:</b> {[overrideTarget.product.strength_text,overrideTarget.product.dosage_form,overrideTarget.product.release_type].filter(Boolean).join(" · ")||"Not fully specified"}</p><p className="catalogue-import-override-warning">This bypasses the identity conflict check for this row only. It will not edit the master product or change its dosage form.</p><label>Reason for override<textarea value={overrideNote} onChange={e=>setOverrideNote(e.target.value)} rows={3} placeholder="Example: Supplier entered CAP by mistake; confirmed this is the existing Livogen Z Tablet record."/></label><div><button className="outline-button" onClick={()=>setOverrideTarget(null)} disabled={overrideBusy}>Cancel</button><button className="primary-button" onClick={()=>void adminOverrideMatch()} disabled={overrideBusy||!overrideNote.trim()}>{overrideBusy?"Saving override…":"Confirm override & link"}</button></div></div></div>,document.body)}
    {confirmDelete&&<div className="catalogue-import-delete-backdrop" role="presentation"><div className="catalogue-import-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="catalogue-delete-title"><h3 id="catalogue-delete-title">Delete this import session?</h3><p><b>{confirmDelete.file_name}</b> · {confirmDelete.total_rows.toLocaleString("en-IN")} rows</p><p>This permanently deletes the import session, its staged review rows, saved decisions and uploaded source file. It does <b>not</b> delete existing distributor catalogue links or master products already approved.</p><div><button className="outline-button" onClick={()=>setConfirmDelete(null)} disabled={!!deletingSessionId}>Cancel</button><button className="catalogue-import-delete-confirm" onClick={()=>void deleteSession(confirmDelete)} disabled={!!deletingSessionId}>{deletingSessionId===confirmDelete.id?"Deleting…":"Delete import permanently"}</button></div></div></div>}
    {error&&<p className="auth-error" role="alert">{error}</p>}{message&&<p className="auth-message" role="status">{message}</p>}
  </section>;
}
