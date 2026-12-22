import test from "node:test";
import assert from "node:assert/strict";
import {classifyDistributorPdfMatrix,normalizeNumberedCompanyCatalogueMatrix,normalizeTwoColumnProductCatalogueMatrix,positionTwoColumnPdfRows} from "./cataloguePdfParsing.mjs";
import {normalizeUnheadedProductGrid} from "./catalogueUnheadedGrid.mjs";

test("numbered company lists retain source group and ignore dosage headings",()=>{
 const m=[["PHARMA PRODUCT LIST"],["GROUP ALPHA"],["1 FIRST TAB"],["SYP."],["2 SECOND"],["GROUP BETA"],["1 THIRD"]];
 assert.equal(classifyDistributorPdfMatrix(m),"numbered_company_catalogue");
 assert.deepEqual(normalizeNumberedCompanyCatalogueMatrix(m).slice(1).map(r=>r.slice(0,2)),[["FIRST TAB","GROUP ALPHA"],["SECOND","GROUP ALPHA"],["THIRD","GROUP BETA"]]);
});
test("positioned two-column rows retain pack and ignore footers",()=>{
 const items=[{text:"Sr.",x:10,y:90,width:10},{text:"Name",x:35,y:90,width:20},{text:"Pur Pack",x:115,y:90,width:30},{text:"Sr.",x:150,y:90,width:10},{text:"Name",x:175,y:90,width:20},{text:"Pur Pack",x:245,y:90,width:30},
 {text:"1 ALPHA",x:35,y:70,width:40},{text:"1 vial",x:114,y:70,width:20},{text:"2 BETA",x:175,y:70,width:40},{text:"1 kit",x:244,y:70,width:20},{text:"Page 1 of 1",x:180,y:10,width:30}];
 const rows=normalizeTwoColumnProductCatalogueMatrix(positionTwoColumnPdfRows(items,300)).slice(1);
 assert.deepEqual(rows.map(r=>[r[0],r[2],r[4]]),[["ALPHA","1 vial","left"],["BETA","1 kit","right"]]);
});
test("unheaded separated product columns preserve original row numbers",()=>{
 const m=[["","GENERAL"],[],["A","","","", "D"],["B","","","", "E"],["C","","","", "F"]];
 const g=normalizeUnheadedProductGrid(m,[1,2,3,4,5]);
 assert.equal(g.rows.length,6);assert.deepEqual(g.rows[1],["D","GENERAL","E"]);assert.deepEqual(g.rowNumbers,[3,3,4,4,5,5]);
 assert.equal(normalizeUnheadedProductGrid([["Product Name"],["A"]],[1,2]),null);
});
