export type CatalogueCsvRecord = {
  row_number:number; product_name:string; company_name:string; division_name:string; brand_name:string;
  generic_name:string; composition:string; release_type:string; product_variant:string; strength:string;
  dosage_form:string; pack_size:string;
};
export function parseCatalogueCsv(source:string):CatalogueCsvRecord[] {
  const aliases:Record<string,string[]> = {
    product_name:["product_name","product","name"], company_name:["company_name","company","manufacturer","manufacturer_name"],
    division_name:["division_name","division"], brand_name:["brand_name","brand"], generic_name:["generic_name","generic","molecule"],
    composition:["composition","ingredients","active_ingredients"], release_type:["release_type","release","release_form"],
    product_variant:["product_variant","variant"], strength:["strength","strength_text"], dosage_form:["dosage_form","form","type"],
    pack_size:["pack_size","pack_size_label","pack","pack_size_description"]
  };
  const records:CatalogueCsvRecord[]=[];let values:string[]=[];let cell="";let quoted=false;let firstRow=true;
  let headers:string[]=[];let indexes:Record<string,number>={};let rowNumber=1;
  const pushRow=()=>{
    values.push(cell.trim());cell="";
    if(values.some(v=>v.trim())){
      if(firstRow){
        headers=values.map(v=>v.toLowerCase().trim().replace(/[^a-z0-9]+/g,"_").replace(/^_|_$/g,""));
        Object.entries(aliases).forEach(([field,names])=>{indexes[field]=headers.findIndex(h=>names.includes(h));});
        if(indexes.product_name<0||indexes.company_name<0)throw new Error("Required columns not found. The CSV must include product_name and company_name.");
        firstRow=false;
      }else{
        const get=(key:string)=>{const at=indexes[key];return at>=0?String(values[at]||"").trim():"";};
        records.push({row_number:rowNumber,product_name:get("product_name"),company_name:get("company_name"),division_name:get("division_name"),brand_name:get("brand_name"),generic_name:get("generic_name"),composition:get("composition"),release_type:get("release_type"),product_variant:get("product_variant"),strength:get("strength"),dosage_form:get("dosage_form"),pack_size:get("pack_size")});
      }
      rowNumber++;
    }
    values=[];
  };
  for(let i=0;i<source.length;i++){
    const ch=source[i];
    if(ch==='"'&&quoted&&source[i+1]==='"'){cell+='"';i++;}
    else if(ch==='"'){quoted=!quoted;}
    else if(ch===","&&!quoted){values.push(cell.trim());cell="";}
    else if((ch==="\n"||ch==="\r")&&!quoted){if(ch==="\r"&&source[i+1]==="\n")i++;pushRow();}
    else cell+=ch;
  }
  if(quoted)throw new Error("The CSV contains an unfinished quoted field. Please re-save it as UTF-8 CSV.");
  if(cell.length||values.length)pushRow();
  if(firstRow||records.length===0)throw new Error("The CSV must contain a header and at least one product row.");
  return records;
}