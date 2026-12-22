import { assertEquals } from "jsr:@std/assert@1";
import { measureResearchUsage } from "./research-usage.ts";

Deno.test("usage estimates cached input separately and preserves unknown pricing", () => {
  const usage = { prompt_tokens: 1000, completion_tokens: 100, prompt_tokens_details: { cached_tokens: 400 } };
  const result = measureResearchUsage(usage, '{"test":{"input":2,"output":8,"cachedInput":1}}', "test", 123);
  assertEquals(result.estimated_cost_usd, 0.0024);
  assertEquals(result.duration_ms, 123);
  assertEquals(measureResearchUsage(usage, "invalid", "test", 0).estimated_cost_usd, null);
  assertEquals(measureResearchUsage({}, "{}", "test", 0).input_tokens, null);
  assertEquals(measureResearchUsage({prompt_tokens: 2, completion_tokens: 1, prompt_tokens_details:{cached_tokens: 3}}, '{"test":{"input":2,"output":8}}', "test", 0).estimated_cost_usd, null);
});
