import test from "node:test";
import assert from "node:assert/strict";
import { classifyDistributorPdfMatrix, hasTwoColumnProductHeader, normalizeBulkStockMatrix, normalizeTwoColumnProductCatalogueMatrix } from "./cataloguePdfParsing.mjs";

test("detects distributor bulk-stock PDF sections", () => {
 const matrix=[["BULK STOCK"],["Name","Stock"],["CIPLA LTD (M90)"],["DUOLIN RESPULES(3ML)","33085"],["OPTINEURON INJ 3ML","17902"],["BIOLOGICAL E. LIMITED (040)"],["BETT AMPOULES INJ","9144"]];
 assert.equal(classifyDistributorPdfMatrix(matrix),"bulk_stock");
});
test("extracts product/company only, discards stock and ignores unlabelled headings and report footers",()=>{
 const matrix=[["BULK STOCK"],["Name","Stock"],["CIPLA LTD (M90)"],["DUOLIN RESPULES(3ML)","33,085"],["OPTINEURON INJ 3ML","17902"],["BIOLOGICAL E. LIMITED (040)"],["BETT AMPOULES INJ","9144"],["MAHARAJA DISTRIBUTOR"],["Report Date : 08-Dec-26 19:20:05"],["Page 198 of 198"]];
 assert.deepEqual(normalizeBulkStockMatrix(matrix),[["Product Name","Company Name","Source Section"],["DUOLIN RESPULES(3ML)","CIPLA LTD","M90"],["OPTINEURON INJ 3ML","CIPLA LTD","M90"],["BETT AMPOULES INJ","BIOLOGICAL E. LIMITED","040"]]);
});
test("identifies company-directory PDFs",()=>assert.equal(classifyDistributorPdfMatrix([["Company Name","Address","City"],["CIPLA LTD","Mumbai","MUMBAI"]]),"company_directory"));
test("does not misclassify a product catalogue with company column",()=>assert.equal(classifyDistributorPdfMatrix([["Product Name","Company","MRP"],["DUOLIN RESPULES","CIPLA LTD","120"]]),"product_catalogue"));
test("does not mistake second-column company name for coded company heading",()=>{
 const matrix=[["Sr.","Name","Pur Pack Sr.","Name","Pur Pack"],["1 10MBPS","42 CCTV INSTALLATION CHARGES"],["WINGS PHARMA.PVT.LTD.","WIN-MEDICARE PVT. LTD. (OTC)"]];
 assert.equal(classifyDistributorPdfMatrix(matrix),"product_catalogue");
});
test("keeps independent company context for left and right Aakash columns and preserves pack/page",()=>{
 const matrix=[
  ["Sr.","Name","Pur Pack Sr.","Name","Pur Pack"],
  ["__SOURCE_PAGE__","5"],
  ["3G LIFESCIENCES","A.S.PHARMA"],
  ["1 3G GOLIN 0.25","1X4TAB","1 ALEE TAB","1X10 TAB"],
  ["2 3G GOLIN 0.50","1X4TAB","2 AMPRO TAB","1X10TAB"],
  ["AAREEN HEALTHCARE PVT. LTD","ABBOTT HEALTHCARE"],
  ["42 ROCKCEF 500","1X10TAB","1 ABTIKA 60","1X10"]
 ];
 assert.deepEqual(normalizeTwoColumnProductCatalogueMatrix(matrix),[
  ["Product Name","Company Name","Pack Size","Source Page","Source Column"],
  ["3G GOLIN 0.25","3G LIFESCIENCES","1X4TAB","5","left"],
  ["ALEE TAB","A.S.PHARMA","1X10 TAB","5","right"],
  ["3G GOLIN 0.50","3G LIFESCIENCES","1X4TAB","5","left"],
  ["AMPRO TAB","A.S.PHARMA","1X10TAB","5","right"],
  ["ROCKCEF 500","AAREEN HEALTHCARE PVT. LTD","1X10TAB","5","left"],
  ["ABTIKA 60","ABBOTT HEALTHCARE","1X10","5","right"]
 ]);
});
test("single-column company heading does not contaminate the other column",()=>{
 const matrix=[["Sr.","Name","Pur Pack Sr.","Name","Pur Pack"],["__SOURCE_PAGE__","233"],["ZZZ"],["1 Z MEDERMA 10G CREAM","10GM"]];
 const result=normalizeTwoColumnProductCatalogueMatrix(matrix);
 assert.equal(result[1][1],"ZZZ");
 assert.equal(result[1][4],"left");
});
test("does not carry a bulk-stock company across a page boundary",()=>{
 const matrix=[["CIPLA LTD (M90)"],["DUOLIN RESPULES","33085"],["__SOURCE_PAGE__","2"],["UNLABELLED PRODUCT","120"],["BIOLOGICAL E. LIMITED (040)"],["BETT AMPOULES INJ","9144"]];
 assert.deepEqual(normalizeBulkStockMatrix(matrix),[["Product Name","Company Name","Source Section"],["DUOLIN RESPULES","CIPLA LTD","M90"],["UNLABELLED PRODUCT","",""],["BETT AMPOULES INJ","BIOLOGICAL E. LIMITED","040"]]);
});
test("preserves bulk-stock rows with missing company context for administrator review",()=>{
 assert.deepEqual(normalizeBulkStockMatrix([["Name","Stock"],["PRODUCT A","123"]]),[["Product Name","Company Name","Source Section"],["PRODUCT A","",""]]);
});

test("assigns a single company heading in a collapsed two-cell row to the right column",()=>{
 const matrix=[
  ["Sr.","Name","Pur Pack Sr.","Name","Pur Pack"],
  ["__SOURCE_PAGE__","104"],
  ["","RIGHT PHARMA"],
  ["1 LEFT PRODUCT","1X10","1 RIGHT PRODUCT","1X10"]
 ];
 const result=normalizeTwoColumnProductCatalogueMatrix(matrix);
 assert.equal(result[2][1],"RIGHT PHARMA");
 assert.equal(result[2][4],"right");
});

test("keeps missing company and pack unresolved instead of borrowing the opposite column",()=>{
 const matrix=[
  ["Sr.","Name","Pur Pack Sr.","Name","Pur Pack"],
  ["__SOURCE_PAGE__","105"],
  ["LEFT PHARMA"],
  ["1 LEFT PRODUCT","1X10","1 RIGHT PRODUCT",""]
 ];
 const result=normalizeTwoColumnProductCatalogueMatrix(matrix);
 assert.deepEqual(result[1],["LEFT PRODUCT","LEFT PHARMA","1X10","105","left"]);
 assert.deepEqual(result[2],["RIGHT PRODUCT","","","105","right"]);
});

test("recognizes two-column headers when PDF text extraction merges adjacent labels",()=>{
 const header=["Sr. Name","Pur Pack","Sr. Name","Pur Pack"];
 assert.equal(hasTwoColumnProductHeader(header),true);
 assert.equal(classifyDistributorPdfMatrix([header,["1 PRODUCT A","1X10","1 PRODUCT B","1X10"]]),"product_catalogue");
});

test("joins wrapped product-name fragments only when their left/right column positions are retained",()=>{
 const matrix=[
  ["Sr.","Name","Pur Pack Sr.","Name","Pur Pack"],
  ["__SOURCE_PAGE__","106"],
  ["LEFT PHARMA","RIGHT PHARMA"],
  ["1 LONG PRODUCT","1X10","1 SECOND PRODUCT","1X5"],
  ["CONTINUED LEFT","","CONTINUED RIGHT"]
 ];
 const result=normalizeTwoColumnProductCatalogueMatrix(matrix);
 assert.deepEqual(result[1],["LONG PRODUCT CONTINUED LEFT","LEFT PHARMA","1X10","106","left"]);
 assert.deepEqual(result[2],["SECOND PRODUCT CONTINUED RIGHT","RIGHT PHARMA","1X5","106","right"]);
});
test("does not attach an unpositioned single-cell continuation to an arbitrary product",()=>{
 const matrix=[
  ["Sr.","Name","Pur Pack Sr.","Name","Pur Pack"],
  ["__SOURCE_PAGE__","107"],
  ["LEFT PHARMA","RIGHT PHARMA"],
  ["1 PRODUCT A","1X10","1 PRODUCT B","1X5"],
  ["UNPOSITIONED CONTINUATION"]
 ];
 const result=normalizeTwoColumnProductCatalogueMatrix(matrix);
 assert.equal(result[1][0],"PRODUCT A");
 assert.equal(result[2][0],"PRODUCT B");
});

test("keeps left and right identity when each full catalogue column is collapsed into one cell",()=>{
 const matrix=[
  ["Sr. Name Pur Pack","Sr. Name Pur Pack"],
  ["__SOURCE_PAGE__","108"],
  ["LEFT PHARMA","RIGHT PHARMA"],
  ["1 LEFT TABLET 1X10TAB","1 RIGHT CAPSULE 10X10"]
 ];
 const result=normalizeTwoColumnProductCatalogueMatrix(matrix);
 assert.deepEqual(result[1],["LEFT TABLET","LEFT PHARMA","1X10TAB","108","left"]);
 assert.deepEqual(result[2],["RIGHT CAPSULE","RIGHT PHARMA","10X10","108","right"]);
});

test("a new company heading resets only its own column continuation target",()=>{
 const matrix=[
  ["Sr.","Name","Pur Pack Sr.","Name","Pur Pack"],
  ["__SOURCE_PAGE__","109"],
  ["LEFT PHARMA","RIGHT PHARMA"],
  ["1 LEFT PRODUCT","1X10","1 RIGHT PRODUCT","1X5"],
  ["NEW LEFT PHARMA",""],
  ["CONTINUED LEFT","","CONTINUED RIGHT"]
 ];
 const result=normalizeTwoColumnProductCatalogueMatrix(matrix);
 assert.equal(result[1][0],"LEFT PRODUCT");
 assert.equal(result[2][0],"RIGHT PRODUCT CONTINUED RIGHT");
 assert.equal(result[1][1],"LEFT PHARMA");
});
test("wrapped product continuation never crosses a page boundary",()=>{
 const matrix=[
  ["Sr.","Name","Pur Pack Sr.","Name","Pur Pack"],
  ["__SOURCE_PAGE__","110"],
  ["LEFT PHARMA","RIGHT PHARMA"],
  ["1 LEFT PRODUCT","1X10","1 RIGHT PRODUCT","1X5"],
  ["__SOURCE_PAGE__","111"],
  ["CONTINUED LEFT","","CONTINUED RIGHT"]
 ];
 const result=normalizeTwoColumnProductCatalogueMatrix(matrix);
 assert.equal(result[1][0],"LEFT PRODUCT");
 assert.equal(result[2][0],"RIGHT PRODUCT");
});

test("preserves the source page marker when the catalogue header appears after it",()=>{
 const matrix=[
  ["__SOURCE_PAGE__","1"],
  ["Sr.","Name","Pur Pack Sr.","Name","Pur Pack"],
  ["LEFT PHARMA","RIGHT PHARMA"],
  ["1 LEFT PRODUCT","1X10","1 RIGHT PRODUCT","1X5"]
 ];
 const result=normalizeTwoColumnProductCatalogueMatrix(matrix);
 assert.equal(result[1][3],"1");
 assert.equal(result[2][3],"1");
});
