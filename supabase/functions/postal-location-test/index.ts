import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const DATA_GOV_RESOURCE = "https://api.data.gov.in/resource/5c2f62fe-5afa-4119-a499-fec9d604d5bd";
const POSTAL_FALLBACK = "https://api.postalpincode.in/pincode/110001";

function safeError(error: unknown) {
  const e = error instanceof Error ? error : new Error("Unknown error");
  // Never return fetch's message: it can contain the full URL and API key.
  const cause = (e as Error & { cause?: unknown }).cause;
  const c = cause instanceof Error ? cause : null;
  return {
    type: e.name,
    category: e.name === "TypeError" ? "connection_or_tls_failure" :
      e.name === "TimeoutError" || e.name === "AbortError" ? "timeout" : "request_failure",
    cause_type: c?.name ?? null,
    cause_code: c && "code" in c ? String((c as Error & {code?: unknown}).code).slice(0, 80) : null
  };
}

async function probe(url: URL | string, headers: Record<string, string> = {}) {
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { "Accept": "application/json", ...headers },
      signal: AbortSignal.timeout(12000)
    });
    const body = await response.text();
    let parsed: unknown = null;
    try { parsed = JSON.parse(body); } catch { parsed = { non_json: true }; }
    return { reachable: true, http_status: response.status, parsed, error: null };
  } catch (error) {
    return { reachable: false, http_status: null, parsed: null, error: safeError(error) };
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== "GET") return Response.json({ ok: false, error: "Method not allowed" }, { status: 405 });

  const apiKey = Deno.env.get("DATA_GOV_IN_API_KEY");
  if (!apiKey) return Response.json({
    ok: false, stage: "configuration",
    error: "DATA_GOV_IN_API_KEY is missing from Edge Function secrets."
  }, { status: 500 });

  const dataUrl = new URL(DATA_GOV_RESOURCE);
  dataUrl.searchParams.set("api-key", apiKey);
  dataUrl.searchParams.set("format", "json");
  dataUrl.searchParams.set("offset", "0");
  dataUrl.searchParams.set("limit", "2");
  dataUrl.searchParams.set("filters[statename]", "GUJARAT");

  const [dataGov, postalFallback, dnsProbe] = await Promise.all([
    probe(dataUrl, { "User-Agent": "PharmaGrid-LocationLookup/1.0" }),
    probe(POSTAL_FALLBACK),
    probe("https://dns.google/resolve?name=api.data.gov.in&type=A")
  ]);

  const payload = dataGov.reachable && dataGov.parsed && typeof dataGov.parsed === "object"
    ? dataGov.parsed as Record<string, unknown> : null;
  const records = payload && Array.isArray(payload.records) ? payload.records : [];
  const postalPayload = postalFallback.reachable && Array.isArray(postalFallback.parsed)
    ? postalFallback.parsed as Array<Record<string, unknown>> : [];
  const postalFirst = postalPayload[0] ?? null;
  const dnsPayload = dnsProbe.reachable && dnsProbe.parsed && typeof dnsProbe.parsed === "object"
    ? dnsProbe.parsed as Record<string, unknown> : null;

  return Response.json({
    ok: dataGov.reachable && !!payload && payload.status !== "error",
    stage: "credential_safe_diagnostic",
    api_key_configured: true,
    data_gov_in: {
      host: "api.data.gov.in",
      reachable: dataGov.reachable,
      http_status: dataGov.http_status,
      provider_status: payload?.status ?? null,
      total_matching_records: payload?.total ?? null,
      returned_records: records.length,
      error: dataGov.error
    },
    dns_diagnostic: {
      reachable: dnsProbe.reachable,
      answers: dnsPayload?.Answer ?? null,
      error: dnsProbe.error
    },
    postalpincode_fallback: {
      reachable: postalFallback.reachable,
      http_status: postalFallback.http_status,
      api_status: postalFirst?.Status ?? null,
      sample_records: postalFirst?.PostOffice && Array.isArray(postalFirst.PostOffice)
        ? (postalFirst.PostOffice as Array<Record<string, unknown>>).slice(0, 2).map(p => ({
            name: p.Name ?? null, district: p.District ?? null, state: p.State ?? null,
            pincode: p.Pincode ?? null, branch_type: p.BranchType ?? null
          })) : [],
      error: postalFallback.error
    },
    note: "Diagnostic only. No records are written. API credentials and request URLs are never returned."
  });
});
