import test from "node:test";
import assert from "node:assert/strict";
import { classifyDistributorPdfMatrix, normalizeBulkStockMatrix } from "./cataloguePdfParsing.mjs";

test("detects distributor bulk-stock PDF sections", () => {
  const matrix = [["BULK STOCK"], ["Name", "Stock"], ["CIPLA LTD (M90)"], ["DUOLIN RESPULES(3ML)", "33085"], ["OPTINEURON INJ 3ML", "17902"], ["BIOLOGICAL E. LIMITED (040)"], ["BETT AMPOULES INJ", "9144"]];
  assert.equal(classifyDistributorPdfMatrix(matrix), "bulk_stock");
});

test("normalizes bulk stock rows and carries company headings forward", () => {
  const matrix = [["BULK STOCK"], ["Name", "Stock"], ["CIPLA LTD (M90)"], ["DUOLIN RESPULES(3ML)", "33,085"], ["OPTINEURON INJ 3ML", "17902"], ["BIOLOGICAL E. LIMITED (040)"], ["BETT AMPOULES INJ", "9144"]];
  assert.deepEqual(normalizeBulkStockMatrix(matrix), [
    ["Product Name", "Company Name", "Stock Quantity", "Source Section"],
    ["DUOLIN RESPULES(3ML)", "CIPLA LTD", "33085", "M90"],
    ["OPTINEURON INJ 3ML", "CIPLA LTD", "17902", "M90"],
    ["BETT AMPOULES INJ", "BIOLOGICAL E. LIMITED", "9144", "040"]
  ]);
});

test("identifies company-directory PDFs using company, address and city headers", () => {
  assert.equal(classifyDistributorPdfMatrix([["Company Name", "Address", "City"], ["CIPLA LTD", "Mumbai", "MUMBAI"]]), "company_directory");
});

test("does not misclassify a product catalogue that includes a company column", () => {
  assert.equal(classifyDistributorPdfMatrix([["Product Name", "Company", "MRP"], ["DUOLIN RESPULES", "CIPLA LTD", "120"]]), "product_catalogue");
});

test("does not infer company context without a coded company heading", () => {
  assert.throws(() => normalizeBulkStockMatrix([["Name", "Stock"], ["PRODUCT A", "123"]]), /no product\/stock rows/i);
});
