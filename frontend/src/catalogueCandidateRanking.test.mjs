import test from "node:test";
import assert from "node:assert/strict";
import { rankCatalogueCandidates } from "./catalogueCandidateRanking.mjs";

test("ranks exact product and exact company alignment ahead of broad token matches", () => {
  const rows = [
    { product_name: "PARACETAMOL 500 MG TABLET", company_name: "Other Labs" },
    { product_name: "PARACETAMOL 500 MG", company_name: "Acme Pharma Ltd" },
    { product_name: "PARACETAMOL 500 MG", company_name: "Acme Pharma" },
  ];
  const ranked = rankCatalogueCandidates(rows, "Paracetamol 500 mg", "Acme Pharma", 3);
  assert.equal(ranked[0].company_name, "Acme Pharma");
  assert.equal(ranked[1].company_name, "Acme Pharma Ltd");
});

test("keeps deterministic source order when candidate scores tie", () => {
  const rows = [
    { product_name: "AMOXICILLIN 500 MG", company_name: "A" },
    { product_name: "AMOXICILLIN 500 MG", company_name: "B" },
  ];
  assert.deepEqual(rankCatalogueCandidates(rows, "Amoxicillin 500 mg", "", 2), rows);
});

test("caps candidate count and handles empty or punctuation-only input", () => {
  const rows = Array.from({ length: 20 }, (_, index) => ({ product_name: "PRODUCT " + index, company_name: "Co" }));
  assert.equal(rankCatalogueCandidates(rows, "PRODUCT", "Co", 12).length, 12);
  assert.deepEqual(rankCatalogueCandidates(rows, "!!!", "", 12), rows.slice(0, 12));
  assert.deepEqual(rankCatalogueCandidates(rows, "PRODUCT", "Co", 0), []);
});

test("prioritizes punctuation variants during retrieval ranking only", () => {
 const rows=[{product_name:"ALPHA OTHER"},{product_name:"AL-PHA 500"}];
 assert.equal(rankCatalogueCandidates(rows,"ALPHA 500","",1)[0].product_name,"AL-PHA 500");
});
