import { useState } from "react";
import { extractDistributorPdfMatrix } from "./cataloguePdfDocument";
import { evaluateExtraction } from "./catalogueEvaluation.mjs";

type Row = Record<string,unknown>;
const headerKey=(value:string)=>value.toLowerCase().replace(/[^a-z0-9]/g,"");
const fields:Record<string,string>={
  productname:"product_name", companyname:"company_name", packsize:"pack_size",
  sourcepage:"source_page", sourcecolumn:"source_column"
};

export function CataloguePdfValidation(){
  const [pdf,setPdf]=useState<File|null>(null);
  const [labels,setLabels]=useState<File|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [report,setReport]=useState<ReturnType<typeof evaluateExtraction>|null>(null);
  const [record,setRecord]=useState<{expected:Row[];actual:Row[]}|null>(null);
  const run=async()=>{
    if(!pdf||!labels)return;
    setBusy(true);setMessage("");setReport(null);setRecord(null);
    try{
      const expected=JSON.parse(await labels.text());
      if(!Array.isArray(expected)||expected.some(row=>!row||typeof row!=="object"||!row.product_name))
        throw new Error("Labels must be a JSON array of rows with product_name.");
      const matrix=await extractDistributorPdfMatrix(pdf,{onProgress:(page,total,ocr)=>setMessage(`Reading page ${page} of ${total}${ocr?" with OCR":""}`)});
      const headers=matrix[0]?.map(headerKey)||[];
      if(!headers.includes("productname"))throw new Error("This validation requires a normalized product catalogue with a Product Name header.");
      const actual=matrix.slice(1).filter(row=>row.some(Boolean)).map(row=>Object.fromEntries(
        headers.map((header,index)=>[fields[header],row[index]||""]).filter(([key])=>!!key)
      ));
      const data={expected,actual};
      setRecord(data);setReport(evaluateExtraction([data]));setMessage("Validation complete. Compare the mismatches before importing.");
    }catch(e){setMessage(e instanceof Error?e.message:"Validation failed.");}
    finally{setBusy(false);}
  };
  const download=()=>{
    if(!record)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(record)+"\n"],{type:"application/x-ndjson"}));
    const link=document.createElement("a");link.href=url;link.download="catalogue-extraction-evaluation.jsonl";link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  return <details style={{margin:"14px 0",padding:14,border:"1px solid #dbe4ec",borderRadius:12}}>
    <summary><b>Validate a supplier PDF against labelled rows</b></summary>
    <p className="muted">Choose the original PDF and an independently checked JSON array of expected rows. Files are processed in this browser.</p>
    <label>Supplier PDF<input type="file" accept="application/pdf,.pdf" onChange={e=>setPdf(e.target.files?.[0]||null)} /></label>
    <label>Expected rows JSON<input type="file" accept="application/json,.json" onChange={e=>setLabels(e.target.files?.[0]||null)} /></label>
    <button className="outline-button" disabled={busy||!pdf||!labels} onClick={()=>void run()}>{busy?"Validating…":"Run validation"}</button>
    {message&&<p role="status">{message}</p>}
    {report&&<><pre>{JSON.stringify(report,null,2)}</pre><button className="outline-button" onClick={download}>Export comparison JSONL</button></>}
  </details>;
}
