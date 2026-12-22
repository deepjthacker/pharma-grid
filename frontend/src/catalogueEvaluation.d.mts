export function evaluateExtraction(documents:{expected:Record<string,unknown>[];actual:Record<string,unknown>[]}[]):{
  documents:number;expected:number;actual:number;correct:number;precision:number|null;recall:number|null;missing:number;unexpected:number;
};
export function evaluateResearch(records:unknown[]):unknown;
