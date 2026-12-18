import test from "node:test";
import assert from "node:assert/strict";
import {compareProducts,parseProductIdentity,isCatalogueCandidateCompatible} from "./productMatching.mjs";
const companyId="company-a",p=(id,name,attributes)=>({id,name,companyId,attributes});
test("Atorva 20 and 40 are separate products",()=>{const r=compareProducts(p("s","Atorva 20 Tablet"),p("c","Atorva 40 Tablet"));assert.equal(r.level,"distinct_product");assert.match(r.reason,/Different strength/);});
test("formatting variants of the same strength normalize",()=>{assert.equal(compareProducts(p("s","Atorva 20mg Tablet"),p("c","Atorva 20 mg Tablets")).level,"exact_identity");});
test("equivalent metric strength units normalize",()=>{assert.equal(compareProducts(p("s","Atorva 20mg Tablet"),p("c","Atorva 0.02g Tablets")).level,"exact_identity");});
test("liquid concentration ratios are retained",()=>{assert.deepEqual(parseProductIdentity("Medicine 10mg/5ml Syrup").strengths,["10mg/5ml"]);});
test("pack variants keep one base identity but separate configuration",()=>{const a=parseProductIdentity("Vicco aloe vera face wash"),b=parseProductIdentity("Vicco aloe vera facewash (pack of 2) 200gm");assert.equal(a.baseName,b.baseName);const r=compareProducts(p("s","Vicco aloe vera face wash"),p("c","Vicco aloe vera facewash (pack of 2) 200gm"));assert.equal(r.level,"possible_match");assert.equal(r.packDifference,true);});
test("verified alias can resolve a name variant",()=>{const r=compareProducts(p("s","Zeal Kids Drops"),p("c","Zeal Kid Drops"),[{productId:"c",name:"Zeal Kids Drops",companyId}]);assert.equal(r.level,"verified_alias");});
test("Vasu Dazzle wording is only a review suggestion",()=>{const r=compareProducts(p("s","Vasu Dazzle Oil for Pain Relief"),p("c","Vasu Dazzle Oil"));assert.equal(r.level,"possible_match");assert.ok(r.confidence<100);});
test("composition and product variant conflicts prevent merging",()=>{const r=compareProducts(p("s","Vitamin C 500mg Tablet",{composition:"ascorbic acid",productVariant:"orange"}),p("c","Vitamin C 500mg Tablet",{composition:"calcium ascorbate",productVariant:"plain"}));assert.equal(r.level,"distinct_product");});
test("release type difference prevents merging",()=>{const r=compareProducts(p("s","Metformin 500mg SR Tablet"),p("c","Metformin 500mg Tablet"));assert.equal(r.level,"distinct_product");assert.match(r.reason,/release types/);});
test("dosage form difference prevents merging",()=>{assert.equal(compareProducts(p("s","Atorva 20mg Tablet"),p("c","Atorva 20mg Capsule")).level,"distinct_product");});
test("same name under different companies is not linked",()=>{assert.equal(compareProducts(p("s","Vitamin C 500mg Tablet"),{...p("c","Vitamin C 500mg Tablet"),companyId:"company-b"}).level,"no_match");});
test("missing company context blocks matching",()=>{assert.equal(compareProducts({id:"s",name:"Atorva 20 Tablet"},p("c","Atorva 20 Tablet")).level,"insufficient_context");});

test("Michelle SR 100 mg and 200 mg are distinct strengths",()=>{const r=compareProducts(p("s","Michelle SR 100 mg Tablet"),p("c","Michelle SR 200 mg Tablet"));assert.equal(r.level,"distinct_product");assert.match(r.reason,/Different strength/);});
test("Ladygest SR 200 and 300 are distinct even when unit is omitted",()=>{const a=parseProductIdentity("Ladygest 200 Sr Tab"),b=parseProductIdentity("Ladygest 300 Sr Tab");assert.notDeepEqual(a.strengths,b.strengths);const r=compareProducts(p("s","Ladygest 200 Sr Tab"),p("c","Ladygest 300 Sr Tab"));assert.equal(r.level,"distinct_product");});
test("25 mg and 50 mg products are never possible matches",()=>{const r=compareProducts(p("s","Medicine 25 mg Tablet"),p("c","Medicine 50 mg Tablet"));assert.equal(r.level,"distinct_product");assert.match(r.reason,/Different strength/);});

test("product-first review suggests same identity across companies but flags company mismatch",()=>{const r=compareProducts(p("s","Vitamin C 500mg Tablet"),{...p("c","Vitamin C 500mg Tablet"),companyId:"company-b"},[],{allowCompanyMismatch:true});assert.equal(r.level,"possible_match");assert.match(r.reason,/Company differs/);});
test("cross-company strength conflicts remain distinct products",()=>{const r=compareProducts(p("s","Atorva 20mg Tablet"),{...p("c","Atorva 40mg Tablet"),companyId:"company-b"},[],{allowCompanyMismatch:true});assert.equal(r.level,"distinct_product");assert.match(r.reason,/Different strength/);});
test("product-first matching can review a product when submitted company is missing",()=>{const r=compareProducts({id:"s",name:"Atorva 20 Tablet"},p("c","Atorva 20 Tablet"),[],{allowCompanyMismatch:true});assert.equal(r.level,"possible_match");assert.match(r.reason,/company context is missing/i);});
test("a matching subsidiary company is valid canonical company context",()=>{const r=compareProducts({id:"s",name:"Vitamin C 500mg Tablet",companyId:"subsidiary-a"},{...p("c","Vitamin C 500mg Tablet"),companyId:"parent-a",subsidiaryCompanyId:"subsidiary-a"},[],{allowCompanyMismatch:true});assert.equal(r.level,"exact_identity");});
test("product-first review blocks a candidate when source strength is missing",()=>{const r=compareProducts({id:"s",name:"Apriglim M Tablet",companyId:"company-a"},{...p("c","Apriglim M 1 tablet"),companyId:"company-b"},[],{allowCompanyMismatch:true});assert.equal(r.level,"insufficient_data");assert.match(r.reason,/strength is missing/i);});

test("catalogue candidate hides a strength conflict parsed from the master product name",()=>{
 const row={product_name:"Dolo 650 Tablet",strength:"500 mg"};
 const candidate={product_id:"p1",product_name:"Dolo 650 Tablet",company_id:"company-b"};
 assert.equal(isCatalogueCandidateCompatible(row,candidate),false);
});
test("catalogue candidate accepts matching strength when master name omits the unit",()=>{
 const row={product_name:"Dolo 650 Tablet",strength:"650 mg"};
 const candidate={product_id:"p1",product_name:"Dolo 650 Tablet",company_id:"company-b"};
 assert.equal(isCatalogueCandidateCompatible(row,candidate),true);
});
test("catalogue candidate requires supplied composition to be confirmed",()=>{
 const row={product_name:"Medicine Tablet",composition:"Paracetamol 500 mg"};
 const candidate={product_id:"p1",product_name:"Medicine Tablet",company_id:"company-b"};
 assert.equal(isCatalogueCandidateCompatible(row,candidate),false);
});
test("catalogue candidate blocks a different registered pack",()=>{
 const row={product_name:"Medicine Tablet",pack_size:"10 tablets"};
 const candidate={product_id:"p1",product_name:"Medicine Tablet",pack_variants:["15 tablets"],company_id:"company-b"};
 assert.equal(isCatalogueCandidateCompatible(row,candidate),false);
});
