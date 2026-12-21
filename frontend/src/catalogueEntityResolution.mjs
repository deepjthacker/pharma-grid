const critical=["active_ingredients","strength_concentration","dosage_form","route","legal_manufacturer"];
export function enforceCriticalReview(result){
 const missing=critical.filter(k=>k==="active_ingredients"?!Array.isArray(result?.[k])||!result[k].length:!String(result?.[k]??"").trim());
 if(missing.length&&result?.match_status!=="NO_MATCH"){
  return {...result,match_status:"REVIEW_REQUIRED",matched_canonical_id:null,mismatch_reasons:[...(result.mismatch_reasons||[]),"Critical fields missing: "+missing.join(", ")]};
 }
 if(["REVIEW_REQUIRED","NO_MATCH"].includes(result?.match_status))return {...result,matched_canonical_id:null};
 return result;
}
export function classifyCompanyRoles(input={}){
 return {legal_manufacturer:input.legal_manufacturer||null,marketing_authorization_holder:input.marketing_authorization_holder||null,subsidiary_division:input.subsidiary_division||null,distributor_cfa:input.distributor_cfa||null};
}
export function comparePharmaIdentity(candidate={},master={}){
 const reasons=[];
 const ingredients=x=>(x.active_ingredients||[]).map(v=>String(v).toLowerCase().replace(/\\s+/g," ").trim()).sort();
 if(!ingredients(candidate).length||!ingredients(master).length)reasons.push("Active ingredient identity is missing.");
 else if(ingredients(candidate).join("|")!==ingredients(master).join("|"))reasons.push("Active ingredient mismatch; fixed-dose combinations and single-agent products are distinct.");
 for(const key of ["strength_concentration","dosage_form","route","legal_manufacturer"]){
  if(!String(candidate[key]||"").trim()||!String(master[key]||"").trim())reasons.push("Critical "+key+" field is missing.");
  else if(String(candidate[key]).toLowerCase().trim()!==String(master[key]).toLowerCase().trim())reasons.push("Critical "+key+" mismatch.");
 }
 if(candidate.salt_ester&&master.salt_ester&&String(candidate.salt_ester).toLowerCase()!==String(master.salt_ester).toLowerCase())reasons.push("Salt/ester mismatch; equivalence has not been established.");
 return {match_status:reasons.length?"REVIEW_REQUIRED":"EXACT_MATCH",matched_canonical_id:null,confidence:reasons.length?0:0.99,mismatch_reasons:reasons,evidence_tokens:[]};
}
