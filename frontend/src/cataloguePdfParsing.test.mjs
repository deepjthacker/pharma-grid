import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyDistributorPdfMatrix,
  normalizeBulkStockMatrix,
  normalizeTwoColumnProductCatalogueMatrix
} from "./cataloguePdfParsing.mjs";

test("detects distributor bulk-stock PDF sections", () => {
  const matrix = [["BULK STOCK"], ["Name", "Stock"], ["CIPLA LTD (M90)"], ["DUOLIN RESPULES(3ML)", "33085"], ["OPTINEURON INJ 3ML", "17902"], ["BIOLOGICAL E. LIMITED (040)"], ["BETT AMPOULES INJ", "9144"]];
  assert.equal(classifyDistributorPdfMatrix(matrix), "bulk_stock");
});

test("extracts product/company only, discards stock and ignores unlabelled headings and report footers", () => {
  const matrix = [["BULK STOCK"], ["Name", "Stock"], ["CIPLA LTD (M90)"], ["DUOLIN RESPULES(3ML)", "33,085"], ["OPTINEURON INJ 3ML", "17902"], ["BIOLOGICAL E. LIMITED (040)"], ["BETT AMPOULES INJ", "9144"], ["MAHARAJA DISTRIBUTOR"], ["Report Date : 08-Dec-26 19:20:05"], ["Page 198 of 198"]];
  assert.deepEqual(normalizeBulkStockMatrix(matrix), [
    ["Product Name", "Company Name", "Source Section"],
    ["DUOLIN RESPULES(3ML)", "CIPLA LTD", "M90"],
    ["OPTINEURON INJ 3ML", "CIPLA LTD", "M90"],
    ["BETT AMPOULES INJ", "BIOLOGICAL E. LIMITED", "040"]
  ]);
});

test("identifies company-directory PDFs using company, address and city headers", () => {
  assert.equal(classifyDistributorPdfMatrix([["Company Name", "Address", "City"], ["CIPLA LTD", "Mumbai", "MUMBAI"]]), "company_directory");
});

test("does not misclassify a product catalogue that includes a company column", () => {
  assert.equal(classifyDistributorPdfMatrix([["Product Name", "Company", "MRP"], ["DUOLIN RESPULES", "CIPLA LTD", "120"]]), "product_catalogue");
});

test("does not mistake a company name in the second product-list column for a coded company heading", () => {
  const matrix = [["Sr.", "Name", "Pur Pack Sr.", "Name", "Pur Pack"], ["1 10MBPS", "42 CCTV INSTALLATION CHARGES"], ["WINGS PHARMA.PVT.LTD.", "WIN-MEDICARE PVT. LTD. (OTC)"]];
  assert.equal(classifyDistributorPdfMatrix(matrix), "product_catalogue");
});

test("extracts both product columns and their pack values from Aakash-style rows", () => {
  const matrix = [
    ["Sr.", "Name", "Pur Pack Sr.", "Name", "Pur Pack"],
    ["1 10MBPS", "42 CCTV INSTALLATION CHARGES"],
    ["11 ALONURISH al nite cream", "1x50gms", "52 CUTENOX 0.6 INJ", "1"],
    ["12 ALONURISH acne gel", "1x50gms", "53 CUTENOX 0.4 INJ", "1PFS"]
  ];
  assert.deepEqual(normalizeTwoColumnProductCatalogueMatrix(matrix), [
    ["Product Name", "Company Name", "Pack Size", "Source Section"],
    ["10MBPS", "", "", ""],
    ["CCTV INSTALLATION CHARGES", "", "", ""],
    ["ALONURISH al nite cream", "", "1x50gms", ""],
    ["CUTENOX 0.6 INJ", "", "1", ""],
    ["ALONURISH acne gel", "", "1x50gms", ""],
    ["CUTENOX 0.4 INJ", "", "1PFS", ""]
  ]);
});

test("does not infer company context without a coded company heading", () => {
  assert.throws(() => normalizeBulkStockMatrix([["Name", "Stock"], ["PRODUCT A", "123"]]), /no product rows/i);
});
