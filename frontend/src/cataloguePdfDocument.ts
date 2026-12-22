import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import pdfjsWorker from "pdfjs-dist/legacy/build/pdf.worker.mjs?url";
import { createWorker } from "tesseract.js";
import { classifyDistributorPdfMatrix, hasTwoColumnProductHeader, normalizeBulkStockMatrix, normalizeTwoColumnProductCatalogueMatrix, normalizeNumberedCompanyCatalogueMatrix, positionTwoColumnPdfRows } from "./cataloguePdfParsing.mjs";

(pdfjsLib as any).GlobalWorkerOptions.workerSrc = pdfjsWorker;
const norm=(value:any)=>String(value??"").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/g,"");

export async function extractDistributorPdfMatrix(file:File,options:{allowCompanyDirectory?:boolean;allowOcrReview?:boolean;onProgress?:(page:number,total:number,usedOcr:boolean)=>void}={}):Promise<string[][]>{
  const data=new Uint8Array(await file.arrayBuffer());
  const pdf=await (pdfjsLib as any).getDocument({data}).promise;
  const matrix:string[][]=[];
  let extractedRows=0,ocrPageCount=0;
  const ocrReview:string[][]=[];
  let ocrWorker:Awaited<ReturnType<typeof createWorker>>|null=null;
  try{
    for(let pageNo=1;pageNo<=pdf.numPages;pageNo++){
      matrix.push(["__SOURCE_PAGE__",String(pageNo)]);
      const page=await pdf.getPage(pageNo);const content=await page.getTextContent();
      const items=(content.items||[]).filter((item:any)=>String(item.str||"").trim()).map((item:any)=>({text:String(item.str).trim(),x:Number(item.transform?.[4]||0),y:Number(item.transform?.[5]||0),width:Number(item.width||0)}));
      const usedOcr=items.length<8||items.reduce((sum:number,item:any)=>sum+String(item.text||"").length,0)<100;
      if(usedOcr){
        if(!ocrWorker)ocrWorker=await createWorker("eng");
        const viewport=page.getViewport({scale:1.8});
        const canvas=document.createElement("canvas");
        const context=canvas.getContext("2d");
        if(!context)throw new Error("The browser could not create a canvas for scanned-PDF OCR.");
        canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
        await page.render({canvasContext:context,viewport}).promise;
        const recognized=await ocrWorker.recognize(canvas,{}, {blocks:true});
        ocrPageCount++;
        ocrReview.push([String(pageNo),String(recognized.data.text||"")]);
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
        options.onProgress?.(pageNo,pdf.numPages,true);
        continue;
      }
      const pageStart=matrix.length;
      const lines:{y:number;items:any[]}[]=[];
      for(const item of items.sort((a:any,b:any)=>b.y-a.y||a.x-b.x)){let line=lines.find(x=>Math.abs(x.y-item.y)<=3);if(!line){line={y:item.y,items:[]};lines.push(line);}line.items.push(item);}
      for(const line of lines.sort((a,b)=>b.y-a.y)){const ordered=line.items.sort((a:any,b:any)=>a.x-b.x);const cells:string[]=[];let current="";let previous:any=null;
        for(const item of ordered){const gap=previous?item.x-(previous.x+previous.width):0;if(previous&&gap>22){cells.push(current.trim());current="";}current+=(current?" ":"")+item.text;previous=item;}
        if(current.trim())cells.push(current.trim());if(cells.some(Boolean)){matrix.push(cells);extractedRows++;}
      }
      if(matrix.slice(pageStart).some(hasTwoColumnProductHeader)){
        matrix.splice(pageStart);
        matrix.push(...positionTwoColumnPdfRows(items,page.getViewport({scale:1}).width));
      }
      options.onProgress?.(pageNo,pdf.numPages,false);
    }
  }finally{
    if(ocrWorker)await ocrWorker.terminate();
  }
  if(options.allowOcrReview && ocrPageCount===ocrReview.length && ocrPageCount>0 && ocrPageCount===matrix.filter(r=>r[0]==="__SOURCE_PAGE__").length) return [["Source Page","OCR Text"],...ocrReview];
  if(!extractedRows)throw new Error("No readable text could be extracted from this PDF, even after OCR. Try a clearer scan or a text-based catalogue.");
  const layout=classifyDistributorPdfMatrix(matrix);
  if(layout==="numbered_company_catalogue")return normalizeNumberedCompanyCatalogueMatrix(matrix);
  if(layout==="bulk_stock")return normalizeBulkStockMatrix(matrix);
  if(layout==="company_directory"){if(!options.allowCompanyDirectory)throw new Error("This PDF is a distributor company directory, not a product catalogue. Select Company Directory in the Universal Import Centre.");const directoryHeader=matrix.findIndex(row=>row.some(cell=>["companyname","company","entityname"].includes(norm(cell))));if(directoryHeader<0)throw new Error("The company-directory PDF was identified, but its company-name header could not be located.");return matrix.slice(directoryHeader).filter(row=>row[0]!=="__SOURCE_PAGE__");}
  if(layout==="product_catalogue"&&matrix.some(hasTwoColumnProductHeader))return normalizeTwoColumnProductCatalogueMatrix(matrix);
  const headerIndex=matrix.findIndex(row=>row.some(cell=>["productname","product","medicinename","name"].includes(norm(cell)))&&row.length>=2);
  if(headerIndex<0)throw new Error("PDF text/OCR was extracted, but a product table header could not be identified. Use a catalogue with clear column headings such as Product Name, Company, Strength and MRP.");
  return matrix.slice(headerIndex);
}

