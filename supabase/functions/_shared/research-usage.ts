export type ModelRates = { input: number; output: number; cachedInput?: number };

function validRate(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function measureResearchUsage(usage: any, pricingJson: string | undefined, model: string, durationMs: number) {
  const count = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null;
  const input = count(usage?.prompt_tokens);
  const output = count(usage?.completion_tokens);
  const cached = count(usage?.prompt_tokens_details?.cached_tokens);
  let rates: ModelRates | undefined;
  try {
    const config = JSON.parse(pricingJson || "{}");
    const entry = config[model];
    if (entry && validRate(entry.input) && validRate(entry.output) &&
      (entry.cachedInput === undefined || validRate(entry.cachedInput))) rates = entry;
  } catch { /* Missing or invalid pricing leaves the estimate unknown. */ }
  const cacheCount = cached ?? 0;
  const estimated = rates && input !== null && output !== null && cacheCount <= input
    ? ((input - cacheCount) * rates.input + cacheCount * (rates.cachedInput ?? rates.input) + output * rates.output) / 1_000_000
    : null;
  return { model, input_tokens: input, output_tokens: output, cached_input_tokens: cached,
    duration_ms: Math.max(0, Math.round(durationMs)), estimated_cost_usd: estimated,
    pricing_basis: rates && estimated !== null ? { ...rates, unit: "USD per million tokens" } : null };
}
