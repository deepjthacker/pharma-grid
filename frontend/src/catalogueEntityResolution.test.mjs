import test from "node:test";
import assert from "node:assert/strict";
import { enforceCriticalReview, classifyCompanyRoles, comparePharmaIdentity } from "./catalogueEntityResolution.mjs";

test("missing critical ingredient, strength, form, route or legal manufacturer forces review",()=>{
 for(const field of ["active_ingredients","strength_concentration","salt_ester","dosage_form","route","legal_manufacturer"]){
  const r={match_status:"EXACT_MATCH",matched_canonical_id:"p1",active_ingredients:["paracetamol"],strength_concentration:"500 mg",salt_ester:"not applicable",dosage_form:"tablet",route:"oral",legal_manufacturer:"Acme Ltd"};
  if(field==="active_ingredients")r[field]=[];else r[field]=null;
  const out=enforceCriticalReview(r);
  assert.equal(out.match_status,"REVIEW_REQUIRED");assert.equal(out.matched_canonical_id,null);
 }
});
test("manufacturer, MAH, division and distributor stay separate",()=>{
 const x=classifyCompanyRoles({legal_manufacturer:"Mfr Ltd",marketing_authorization_holder:"BrandCo Ltd",subsidiary_division:"Consumer Division",distributor_cfa:"West CFA"});
 assert.deepEqual(x,{legal_manufacturer:"Mfr Ltd",marketing_authorization_holder:"BrandCo Ltd",subsidiary_division:"Consumer Division",distributor_cfa:"West CFA"});
});
test("FDC versus single ingredient is a hard identity conflict",()=>{
 const out=comparePharmaIdentity({active_ingredients:["paracetamol","caffeine"],strength_concentration:"500 mg + 30 mg",dosage_form:"tablet",route:"oral",legal_manufacturer:"A Ltd"},{active_ingredients:["paracetamol"],strength_concentration:"500 mg",dosage_form:"tablet",route:"oral",legal_manufacturer:"A Ltd"});
 assert.equal(out.match_status,"REVIEW_REQUIRED");assert.ok(out.mismatch_reasons.some(x=>x.includes("ingredient")));
});
test("strength or form mismatch blocks exact match",()=>{
 const out=comparePharmaIdentity({active_ingredients:["paracetamol"],strength_concentration:"650 mg",dosage_form:"tablet",route:"oral",legal_manufacturer:"A Ltd"},{active_ingredients:["paracetamol"],strength_concentration:"500 mg",dosage_form:"tablet",route:"oral",legal_manufacturer:"A Ltd"});
 assert.equal(out.match_status,"REVIEW_REQUIRED");
});
