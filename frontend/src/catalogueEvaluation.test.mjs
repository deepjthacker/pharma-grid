import test from "node:test";
import assert from "node:assert/strict";
import { evaluateResearch, evaluateExtraction } from "./catalogueEvaluation.mjs";

test("wrong canonical IDs count as both false positives and false negatives",()=>{
  const r=evaluateResearch([
    {expected:{match_status:"EXACT_MATCH",matched_canonical_id:"a"},actual:{match_status:"EXACT_MATCH",matched_canonical_id:"b"}},
    {expected:{match_status:"EXACT_MATCH",matched_canonical_id:"c"},actual:{match_status:"EXACT_MATCH",matched_canonical_id:"c",usage_metrics:{input_tokens:10,output_tokens:5,estimated_cost_usd:0.01}}},
    {expected:{match_status:"REVIEW_REQUIRED"},actual:null}
  ]);
  assert.equal(r.exact.precision,0.5);assert.equal(r.exact.recall,0.5);
  assert.equal(r.missing,1);assert.equal(r.usage.estimatedCostUsd,0.01);
});
test("extraction counts duplicate rows only as often as expected",()=>{
  const row={product_name:"A",company_name:"B",pack_size:"10",source_page:1,source_column:"left"};
  const r=evaluateExtraction([{expected:[row],actual:[row,row]}]);
  assert.equal(r.correct,1);assert.equal(r.precision,0.5);assert.equal(r.recall,1);
});
test("empty datasets have unknown ratios",()=>{
  assert.equal(evaluateResearch([]).exact.precision,null);
  assert.equal(evaluateExtraction([]).recall,null);
});
