import { strFromU8, unzipSync } from "fflate";
const scope=self as unknown as {onmessage:((event:MessageEvent<File>)=>void)|null;postMessage:(value:unknown)=>void};
function parseCsv(text:string):{headers:string[];rows:string[][]}{
 const rows:string[][]=[];let row:string[]=[];let cell="";let quoted=false;const source=text.replace(/^\uFEFF/,"");
 for(let i=0;i<source.length;i++){const ch=source[i];if(ch==='"'&&quoted&&source[i+1]==='"'){cell+='"';i++;}else if(ch==='"'){quoted=!quoted;}else if(ch===","&&!quoted){row.push(cell.trim());cell="";}else if((ch==="\n"||ch==="\r")&&!quoted){if(ch==="\r"&&source[i+1]==="\n")i++;row.push(cell.trim());if(row.some(x=>x!==""))rows.push(row);row=[];cell="";}else cell+=ch;}
 if(quoted)throw new Error("The CSV contains an unfinished quoted field.");row.push(cell.trim());if(row.some(x=>x!==""))rows.push(row);if(rows.length<2)throw new Error("Upload a file with a header row and at least one data row.");
 return {headers:rows[0].map(x=>x.trim()),rows:rows.slice(1)};
}
function parseXlsx(buffer:ArrayBuffer):{headers:string[];rows:string[][]}{
 const files=unzipSync(new Uint8Array(buffer));const sheet=files["xl/worksheets/sheet1.xml"];if(!sheet)throw new Error("Could not read the first worksheet in this Excel file.");
 const xml=strFromU8(sheet);const shared=files["xl/sharedStrings.xml"]?strFromU8(files["xl/sharedStrings.xml"]):"";
 const strings=[...shared.matchAll(/<si[\s\S]*?<\/si>/g)].map(m=>[...m[0].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x=>x[1]).join("").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&apos;/g,"'"));
 const matrix:string[][]=[];for(const rm of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)){const cells:string[]=[];for(const cm of rm[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)){const ref=cm[1].match(/\br="([A-Z]+)\d+"/)?.[1]||"A";let col=0;for(const ch of ref)col=col*26+ch.charCodeAt(0)-64;col--;const type=cm[1].match(/\bt="([^"]+)"/)?.[1];const raw=cm[2].match(/<v>([\s\S]*?)<\/v>/)?.[1]||"";const inline=[...cm[2].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x=>x[1]).join("");const value=type==="s"?(strings[Number(raw)]||""):type==="inlineStr"?inline:raw;cells[col]=(value||"").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&apos;/g,"'");}matrix.push(cells.map(x=>x||""));}
 if(matrix.length<2)throw new Error("The first worksheet must contain a header and at least one data row.");return {headers:matrix[0],rows:matrix.slice(1).filter(r=>r.some(x=>x.trim()))};
}
scope.onmessage=async(event:MessageEvent<File>)=>{try{const file=event.data;const ext=file.name.toLowerCase().split(".").pop();const parsed=ext==="csv"?parseCsv(await file.text()):ext==="xlsx"?parseXlsx(await file.arrayBuffer()):null;if(!parsed)throw new Error("Supported formats are CSV and XLSX. Legacy XLS files must be saved as XLSX or CSV.");scope.postMessage({ok:true,parsed});}catch(error){scope.postMessage({ok:false,error:error instanceof Error?error.message:"Could not parse this import file."});}};
export {};
