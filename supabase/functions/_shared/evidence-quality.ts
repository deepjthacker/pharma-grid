export type EvidenceSource = { url: string; fetched?: boolean; source_type?: string };
export type FieldEvidence = { source_url: string; field?: string; source_type?: string };

const COMMON_SECOND_LEVEL = new Set(["co.in","com.in","net.in","org.in","gov.in","ac.in","co.uk","com.au","co.nz"]);

export function registrableDomain(value: string): string | null {
  try {
    const host = new URL(value).hostname.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
    if (!host || host.includes(":")) return null;
    const labels = host.split(".");
    if (labels.length < 2) return host;
    const suffix2 = labels.slice(-2).join(".");
    return labels.length >= 3 && COMMON_SECOND_LEVEL.has(suffix2) ? labels.slice(-3).join(".") : suffix2;
  } catch { return null; }
}

export function assessEvidenceQuality(sources: EvidenceSource[], evidence: FieldEvidence[]) {
  const byUrl = new Map(sources.map((source) => [source.url, source]));
  const valid = evidence.filter((item) => typeof item.source_url === "string" && byUrl.has(item.source_url));
  const domains = [...new Set(valid.map((item) => registrableDomain(item.source_url)).filter((v): v is string => !!v))];
  const fetchedDomains = [...new Set(valid.filter((item) => byUrl.get(item.source_url)?.fetched).map((item) => registrableDomain(item.source_url)).filter((v): v is string => !!v))];
  const governmentDomains = domains.filter((domain) => domain.endsWith(".gov.in") || domain.endsWith(".gov") || domain.endsWith(".nic.in"));
  const officialTypeDomains = [...new Set(valid.filter((item) => /official|regulator|government|regulatory/i.test(String(item.source_type || byUrl.get(item.source_url)?.source_type || ""))).map((item) => registrableDomain(item.source_url)).filter((v): v is string => !!v))];
  const independentDomains = domains.length;
  const passesExactMatchGate = independentDomains >= 2 && fetchedDomains.length >= 1 && valid.length >= 2;
  return {
    independent_domains: independentDomains,
    fetched_independent_domains: fetchedDomains.length,
    government_domains: governmentDomains.length,
    labelled_official_or_regulatory_domains: officialTypeDomains.length,
    supported_fields: [...new Set(valid.map((item) => String(item.field || "").trim()).filter(Boolean))].length,
    passes_exact_match_gate: passesExactMatchGate,
    reason: passesExactMatchGate ? null : "Exact matching requires field evidence from at least two independent domains, including at least one successfully fetched source."
  };
}
