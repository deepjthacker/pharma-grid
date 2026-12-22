const normalize = value => String(value ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g," ").trim();
const ratio = (n,d) => d ? n/d : null;

export function evaluateResearch(records) {
  let labelled=0, correctStatus=0, expectedExact=0, predictedExact=0, correctExact=0, missing=0;
  let inputTokens=0, outputTokens=0, cost=0, priced=0, tokenCounted=0, duration=0, timed=0;
  const fields=new Map(), confusion={};
  for (const record of records) {
    const expected=record.expected, actual=record.actual;
    if (!expected || !expected.match_status) continue;
    labelled++;
    const e=String(expected.match_status), a=String(actual?.match_status || "MISSING");
    if (!actual) missing++;
    const key=JSON.stringify([e,a]); confusion[key]=(confusion[key]||0)+1;
    if (e===a) correctStatus++;
    const eExact=e==="EXACT_MATCH", aExact=a==="EXACT_MATCH";
    if(eExact) expectedExact++;
    if(aExact) predictedExact++;
    if(eExact && aExact && expected.matched_canonical_id &&
      expected.matched_canonical_id===actual?.matched_canonical_id) correctExact++;
    for(const [field,value] of Object.entries(expected)) {
      if (["match_status","matched_canonical_id","usage_metrics"].includes(field) || value===null || value===undefined || value==="") continue;
      const entry=fields.get(field)||{labelled:0,correct:0};
      entry.labelled++;
      const canon=v=>Array.isArray(v)?JSON.stringify(v.map(normalize).sort()):normalize(v);
      if(actual && canon(value)===canon(actual[field])) entry.correct++;
      fields.set(field,entry);
    }
    const u=actual?.usage_metrics;
    if(Number.isFinite(u?.input_tokens) && Number.isFinite(u?.output_tokens)){
      inputTokens+=u.input_tokens; outputTokens+=u.output_tokens; tokenCounted++;
    }
    if(Number.isFinite(u?.estimated_cost_usd)){cost+=u.estimated_cost_usd;priced++;}
    if(Number.isFinite(u?.duration_ms)){duration+=u.duration_ms;timed++;}
  }
  return {labelled,missing,statusAccuracy:ratio(correctStatus,labelled),
    exact:{expected:expectedExact,predicted:predictedExact,correct:correctExact,
      precision:ratio(correctExact,predictedExact),recall:ratio(correctExact,expectedExact)},
    fields:Object.fromEntries([...fields].map(([k,v])=>[k,{...v,accuracy:ratio(v.correct,v.labelled)}])),
    confusion,usage:{tokenCounted,inputTokens,outputTokens,priced,estimatedCostUsd:priced?cost:null,
      meanDurationMs:ratio(duration,timed)}};
}

export function evaluateExtraction(documents) {
  let expectedCount=0,actualCount=0,correct=0;
  const key=row=>JSON.stringify(["product_name","company_name","pack_size","source_page","source_column"].map(k=>normalize(row?.[k])));
  for(const doc of documents){
    if(!Array.isArray(doc.expected)||!Array.isArray(doc.actual))throw new Error("Each document needs expected and actual row arrays");
    const remaining=new Map();
    for(const row of doc.expected){const k=key(row);remaining.set(k,(remaining.get(k)||0)+1);}
    expectedCount+=doc.expected.length;actualCount+=doc.actual.length;
    for(const row of doc.actual){const k=key(row),n=remaining.get(k)||0;if(n){correct++;remaining.set(k,n-1);}}
  }
  return {documents:documents.length,expected:expectedCount,actual:actualCount,correct,
    precision:ratio(correct,actualCount),recall:ratio(correct,expectedCount),
    missing:expectedCount-correct,unexpected:actualCount-correct};
}
