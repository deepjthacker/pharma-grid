import { assertEquals } from "jsr:@std/assert@1";
import { assessEvidenceQuality, registrableDomain } from "./evidence-quality.ts";

Deno.test("collapses subdomains into one independent source domain", () => {
  assertEquals(registrableDomain("https://www.products.example.co.in/item"), "example.co.in");
  assertEquals(registrableDomain("https://investors.example.com"), "example.com");
});

Deno.test("requires two independent domains and at least one fetched source", () => {
  const sources = [
    { url: "https://www.examplepharma.in/product", fetched: true },
    { url: "https://catalogue.examplepharma.in/item", fetched: true },
    { url: "https://regulator.gov.in/record", fetched: false }
  ];
  const evidence = [
    { field: "composition", source_url: sources[0].url },
    { field: "manufacturer", source_url: sources[1].url },
    { field: "registration", source_url: sources[2].url, source_type: "regulatory" }
  ];
  const quality = assessEvidenceQuality(sources, evidence);
  assertEquals(quality.independent_domains, 2);
  assertEquals(quality.fetched_independent_domains, 1);
  assertEquals(quality.government_domains, 1);
  assertEquals(quality.passes_exact_match_gate, true);
});

Deno.test("blocks evidence copied from one domain or unsupported URLs", () => {
  const sources = [{ url: "https://example.com/a", fetched: true }, { url: "https://example.com/b", fetched: true }];
  const quality = assessEvidenceQuality(sources, [
    { field: "name", source_url: sources[0].url },
    { field: "company", source_url: "https://not-supplied.example/record" }
  ]);
  assertEquals(quality.independent_domains, 1);
  assertEquals(quality.passes_exact_match_gate, false);
});
