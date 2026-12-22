import { readFile } from "node:fs/promises";
import { evaluateResearch, evaluateExtraction } from "../src/catalogueEvaluation.mjs";

const [mode,path]=process.argv.slice(2);
if(!["research","extraction"].includes(mode)||!path){
  console.error("Usage: node scripts/evaluate-catalogue.mjs research|extraction input.jsonl");
  process.exit(1);
}
try {
  const lines=(await readFile(path,"utf8")).split(/\r?\n/).filter(line=>line.trim());
  const records=lines.map((line,i)=>{
    try{return JSON.parse(line);}catch{throw new Error(`Invalid JSON on record ${i+1}`);}
  });
  const report=mode==="research"?evaluateResearch(records):evaluateExtraction(records);
  console.log(JSON.stringify(report,null,2));
} catch(error){console.error(error.message);process.exitCode=1;}
