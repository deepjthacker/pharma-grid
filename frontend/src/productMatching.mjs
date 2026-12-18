const FORMS = [
 ["oral_solution",/\b(oral\s+solution|solution)\b/i],["tablet",/\b(tablets?|tabs?)\b/i],
 ["capsule",/\b(capsules?|caps?)\b/i],["injection",/\b(injections?|inj)\b/i],["syrup",/\b(syrups?)\b/i],
 ["suspension",/\b(suspensions?)\b/i],["drops",/\b(drops?)\b/i],["cream",/\b(creams?)\b/i],
 ["ointment",/\b(ointments?)\b/i],["gel",/\b(gels?)\b/i],["lotion",/\b(lotions?)\b/i],
 ["face_wash",/\b(face\s*wash|facewash)\b/i],["shampoo",/\b(shampoos?)\b/i],["soap",/\b(soaps?)\b/i],
 ["oil",/\b(oils?)\b/i],["powder",/\b(powders?)\b/i],["granules",/\b(granules?)\b/i],
 ["lozenge",/\b(lozenges?)\b/i],["spray",/\b(sprays?)\b/i],["serum",/\b(serums?)\b/i],
 ["mask",/\b(masks?)\b/i],["paste",/\b(pastes?)\b/i],["bar",/\b(bars?)\b/i],["sachet",/\b(sachets?)\b/i]
];
const RELEASES=[
 ["extended_release",/\b(xr|er|extended\s+release)\b/i],["sustained_release",/\b(sr|sustained\s+release)\b/i],
 ["controlled_release",/\b(cr|controlled\s+release)\b/i],["modified_release",/\b(mr|modified\s+release)\b/i],
 ["delayed_release",/\b(dr|delayed\s+release)\b/i],["enteric_coated",/\b(ec|enteric\s+coated)\b/i],
 ["immediate_release",/\b(ir|immediate\s+release)\b/i]
];
export function normalizeProductText(value=""){
 return String(value).normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase()
 .replace(/&/g," and ").replace(/[×]/g," x ")
 .replace(/(\d+(?:\.\d+)?)\s+(mcg|μg|ug|mg|gm|g|iu|units?|ml|l)\b/gi,"$1$2")
 .replace(/[^a-z0-9.%/+-]+/g," ").replace(/\btablets\b/g,"tablet").replace(/\bcapsules\b/g,"capsule")
 .replace(/\bsoaps\b/g,"soap").replace(/\boils\b/g,"oil").replace(/\bcreams\b/g,"cream")
 .replace(/\bshampoos\b/g,"shampoo").replace(/\bdrops\b/g,"drop").replace(/\s+/g," ").trim();
}
function canonicalStrength(value,unit){
 const n=Number(value),u=unit.toLowerCase().replace("μ","u");
 if(u==="gm"||u==="g")return String(Number((n*1000).toFixed(6)))+"mg";
 if(u==="mcg"||u==="ug")return String(Number((n/1000).toFixed(9)))+"mg";
 if(u==="mg")return String(Number(n.toFixed(6)))+"mg";
 if(u==="iu")return String(n)+"iu";
 if(u.startsWith("unit"))return String(n)+"units";
 return String(n)+u;
}
function extractPack(text){
 const s=normalizeProductText(text),multi=s.match(/\b(\d+)\s*x\s*(\d+(?:\.\d+)?)\s*(mcg|ug|μg|mg|gm|g|ml|l)\b/),
 count=s.match(/\bpack of\s*(\d+)\b/),trailing=s.match(/\b(\d+(?:\.\d+)?)\s*(mcg|ug|μg|mg|gm|g|ml|l)\s*$/);
 if(multi)return{unitsPerPack:Number(multi[1]),quantity:Number(multi[2]),unit:multi[3],label:multi[1]+" x "+multi[2]+" "+multi[3]};
 if(count){const size=s.match(/\b(\d+(?:\.\d+)?)\s*(mcg|ug|μg|mg|gm|g|ml|l)\s*$/);
 return{unitsPerPack:Number(count[1]),quantity:size?Number(size[1]):null,unit:size?size[2]:null,label:"pack of "+count[1]+(size?" "+size[1]+" "+size[2]:"")};}
 return trailing?{unitsPerPack:1,quantity:Number(trailing[1]),unit:trailing[2],label:trailing[1]+" "+trailing[2]}:null;
}
function extractStrengths(text,formMatch){
 const s=normalizeProductText(text).replace(/\bpack of\s*\d+\b/g," ").replace(/\b\d+\s*x\s*\d+(?:\.\d+)?\s*(?:mcg|ug|μg|mg|gm|g|ml|l)\b/g," ");
 const found=[],re=/(\d+(?:\.\d+)?)\s*(mcg|μg|ug|mg|g|iu|units?)(?:\s*\/\s*(\d+(?:\.\d+)?)\s*(ml|l))?\b/gi;
 for(const m of s.matchAll(re)){const base=canonicalStrength(m[1],m[2]);found.push(m[3]?base+"/"+Number(m[3])+m[4].toLowerCase():base);}
 if(!found.length&&formMatch){const before=s.slice(0,formMatch.index),nums=[...before.matchAll(/\b(\d+(?:\.\d+)?)\b/g)];
 if(nums.length===1&&!/\b(in|of|no|pack)\s*$/i.test(before.slice(0,nums[0].index)))found.push(String(Number(nums[0][1]))+"[unit-unspecified]");}
 return [...new Set(found)].sort();
}
export function parseProductIdentity(name="",supplied={}){
 const original=String(name).trim(),normalized=normalizeProductText(original);
 const formMatch=FORMS.map(([form,re])=>{const m=re.exec(normalized);return m?{form,index:m.index}:null;}).filter(Boolean).sort((a,b)=>a.index-b.index)[0]||null;
 const release=RELEASES.find(([,re])=>re.test(normalized)),pack=extractPack(original),strengths=extractStrengths(original,formMatch);
 let base=normalized.replace(/\bpack of\s*\d+\b/g," ");
 if(pack?.unitsPerPack>1&&pack.quantity!==null)base=base.replace(/\b\d+(?:\.\d+)?\s*(?:mcg|ug|μg|mg|gm|g|ml|l)\s*$/i," ");
 base=base.replace(/\b\d+\s*x\s*\d+(?:\.\d+)?\s*(?:mcg|ug|μg|mg|gm|g|ml|l)\b/g," ");
 if(pack?.label)base=base.replace(normalizeProductText(pack.label)," ");
 base=base.replace(/\b\d+(?:\.\d+)?\s*(?:mcg|μg|ug|mg|g|iu|units?)\b/gi," ");
 if(strengths.some(x=>x.includes("[unit-unspecified]"))){const n=strengths[0].replace("[unit-unspecified]","");base=base.replace(new RegExp("\\b"+n.replace(".","\\.")+"\\b")," ");}
 for(const [,re] of FORMS)base=base.replace(re," ");
 for(const [,re] of RELEASES)base=base.replace(re," ");
 base=base.replace(/\b(usp|ip|bp)\b/g," ").replace(/\s+/g," ").trim();
 return{original,normalized,baseName:normalizeProductText(base),
 strengths:supplied.strengths?.length?[...supplied.strengths].map(normalizeProductText).sort():strengths,
 dosageForm:supplied.dosageForm||formMatch?.form||null,releaseType:supplied.releaseType||release?.[0]||null,
 composition:supplied.composition?normalizeProductText(supplied.composition):null,
 productVariant:supplied.productVariant?normalizeProductText(supplied.productVariant):null,pack};
}
function tokenSimilarity(a,b){
 const aa=new Set(normalizeProductText(a).split(" ").filter(Boolean)),bb=new Set(normalizeProductText(b).split(" ").filter(Boolean));
 if(!aa.size||!bb.size)return 0;const common=[...aa].filter(x=>bb.has(x)).length;return 2*common/(aa.size+bb.size);
}
function identityConflicts(a,b){
 const out=[];
 if(a.strengths.length&&b.strengths.length&&a.strengths.join("|")!==b.strengths.join("|"))out.push("Different strength(s)");
 if(a.dosageForm&&b.dosageForm&&a.dosageForm!==b.dosageForm)out.push("Different dosage forms");
 if(a.releaseType!==b.releaseType&&(a.releaseType||b.releaseType))out.push("Different release types or missing release confirmation");
 if(a.composition&&b.composition&&a.composition!==b.composition)out.push("Different composition");
 if(a.productVariant&&b.productVariant&&a.productVariant!==b.productVariant)out.push("Different product variants");
 return out;
}
export function isCatalogueCandidateCompatible(row,candidate){
 const suppliedStrength=String(row?.strength||"").trim();
 const masterStrength=String(candidate?.strength_text||[candidate?.strength_value,candidate?.strength_unit].filter(Boolean).join(" ")||"").trim();
 const submitted=parseProductIdentity(row?.product_name||"",{
  strengths:suppliedStrength?[suppliedStrength]:[],
  dosageForm:row?.dosage_form||null,
  releaseType:row?.release_type||null,
  composition:row?.composition||null,
  productVariant:row?.product_variant||null
 });
 const master=parseProductIdentity(candidate?.product_name||candidate?.name||"",{
  strengths:masterStrength?[masterStrength]:[],
  dosageForm:candidate?.dosage_form||null,
  releaseType:candidate?.release_type||null,
  composition:candidate?.composition||null,
  productVariant:candidate?.product_variant||null
 });
 const strengthCompatible=(left,right)=>{
  const leftUnknown=left.includes("[unit-unspecified]");
  const rightUnknown=right.includes("[unit-unspecified]");
  if(leftUnknown||rightUnknown){
   const nums=value=>[...String(value).matchAll(/[0-9]+(?:\\.[0-9]+)?/g)].map(x=>String(Number(x[0])));
   return nums(left).join("|")===nums(right).join("|");
  }
  return left===right;
 };
 if(submitted.strengths.length&&(!master.strengths.length||
    !submitted.strengths.every(value=>master.strengths.some(other=>strengthCompatible(value,other)))))return false;
 if(submitted.dosageForm&&(!master.dosageForm||submitted.dosageForm!==master.dosageForm))return false;
 if(submitted.releaseType&&(!master.releaseType||submitted.releaseType!==master.releaseType))return false;
 if(submitted.composition&&(!master.composition||submitted.composition!==master.composition))return false;
 if(submitted.productVariant&&(!master.productVariant||submitted.productVariant!==master.productVariant))return false;
 const sourcePack=String(row?.pack_size||"").trim();
 if(sourcePack){
  const packs=Array.isArray(candidate?.pack_variants)?candidate.pack_variants:[];
  const candidatePack=master.pack?.label||"";
  if(packs.length){
   if(!packs.some(value=>normalizeProductText(value)===normalizeProductText(sourcePack)))return false;
  }else if(!candidatePack||normalizeProductText(candidatePack)!==normalizeProductText(sourcePack))return false;
 }
 return true;
}

export function compareProducts(submitted,candidate,verifiedAliases=[],options={}){
 const company=submitted.companyId||null;
 const candidateCompanyIds=[candidate.companyId,candidate.subsidiaryCompanyId].filter(Boolean);
 const companyContextMissing=!company||candidateCompanyIds.length===0;
 const companyMismatch=!!company&&candidateCompanyIds.length>0&&!candidateCompanyIds.includes(company);
 const crossCompanyAllowed=options.allowCompanyMismatch===true;
 if((companyContextMissing||companyMismatch)&&!crossCompanyAllowed){
  if(companyContextMissing)return{level:"insufficient_context",confidence:0,reason:"Company/manufacturer context is missing; do not link on name alone.",candidateId:candidate.id};
  return{level:"no_match",confidence:0,reason:"Company context differs; records are not linked.",candidateId:candidate.id};
 }
 const companyWarning=companyMismatch?"Company differs from the submitted claim; keep the master product's canonical company.":companyContextMissing?"Submitted company context is missing or not linked; verify the master company's identity.":"";
 const a=parseProductIdentity(submitted.name,submitted.attributes||{}),b=parseProductIdentity(candidate.name,candidate.attributes||{});
 const missingIdentityData=[];
 if(Boolean(a.strengths.length)!==Boolean(b.strengths.length))missingIdentityData.push("strength");
 if(Boolean(a.dosageForm)!==Boolean(b.dosageForm))missingIdentityData.push("dosage form");
 if(Boolean(a.composition)!==Boolean(b.composition))missingIdentityData.push("composition");
 if(Boolean(a.productVariant)!==Boolean(b.productVariant))missingIdentityData.push("product variant");
 if(missingIdentityData.length)return{level:"insufficient_data",confidence:0,reason:"Insufficient identity data: "+missingIdentityData.join(", ")+" is missing on one side. Request the exact details before linking.",candidateId:candidate.id};
 const conflicts=identityConflicts(a,b);
 const alias=verifiedAliases.some(x=>x.productId===candidate.id&&normalizeProductText(x.name)===a.normalized&&candidateCompanyIds.includes(x.companyId));
 if(alias&&!conflicts.length&&!companyMismatch&&!companyContextMissing)return{level:"verified_alias",confidence:100,reason:"Submitted name matches an administrator-verified alias for this product.",candidateId:candidate.id};
 const similarity=tokenSimilarity(a.baseName,b.baseName);
 if(conflicts.length)return{level:"distinct_product",confidence:Math.max(85,Math.round(similarity*100)),reason:[companyWarning,...conflicts,"Keep as a separate product."].filter(Boolean).join(" "),candidateId:candidate.id};
 if(a.normalized===b.normalized||(a.baseName&&a.baseName===b.baseName&&a.strengths.join("|")===b.strengths.join("|")&&a.dosageForm===b.dosageForm&&a.releaseType===b.releaseType&&JSON.stringify(a.pack)===JSON.stringify(b.pack)))
 return companyWarning
  ?{level:"possible_match",confidence:96,reason:"Product identity matches, but "+companyWarning+" Confirm the cross-company relationship manually; do not alter the master company.",candidateId:candidate.id}
  :{level:"exact_identity",confidence:100,reason:"Same normalized product identity and company; strength, dosage form and release details do not conflict.",candidateId:candidate.id};
 if(a.baseName&&a.baseName===b.baseName&&(a.pack||b.pack)&&JSON.stringify(a.pack)!==JSON.stringify(b.pack))
 return{level:"possible_match",confidence:96,reason:["Base product identity appears the same; pack configuration differs and must be stored separately.",companyWarning].filter(Boolean).join(" "),candidateId:candidate.id,packDifference:true};
 if(similarity>=0.55)return{level:"possible_match",confidence:Math.round(similarity*100),reason:["Names are similar, but product identity is not proven. Administrator confirmation is required.",companyWarning].filter(Boolean).join(" "),candidateId:candidate.id};
 return{level:"no_match",confidence:Math.round(similarity*100),reason:"Insufficient identity similarity to suggest a match.",candidateId:candidate.id};
}
export function findProductMatches(submitted,candidates,aliases=[],limit=5,options={}){
 const priority={exact_identity:0,verified_alias:1,distinct_product:2,possible_match:3,insufficient_data:4};
 return candidates.map(candidate=>({candidate,result:compareProducts(submitted,candidate,aliases,options)}))
 .filter(x=>["exact_identity","verified_alias","possible_match","distinct_product","insufficient_data"].includes(x.result.level))
 .sort((a,b)=>(priority[a.result.level]-priority[b.result.level])||(b.result.confidence-a.result.confidence)).slice(0,limit);
}