import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "public, max-age=3600, s-maxage=86400"
};

function json(data: unknown, status = 200, cache = true) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, ...(cache ? {} : { "Cache-Control": "no-store" }) }
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET") return json({ error: "Method not allowed" }, 405, false);

  const pin = new URL(req.url).searchParams.get("pincode")?.trim() ?? "";
  if (!/^\d{6}$/.test(pin)) return json({ error: "Enter a valid six-digit PIN code." }, 400, false);

  try {
    const upstream = await fetch("https://api.postalpincode.in/pincode/" + pin, {
      headers: { "Accept": "application/json", "User-Agent": "PharmaGrid-LocationLookup/1.0" },
      signal: AbortSignal.timeout(12000)
    });
    if (!upstream.ok) {
      console.error("India Post upstream HTTP status:", upstream.status);
      return json({ error: "India Post lookup is temporarily unavailable. Please retry." }, 502, false);
    }
    const payload: unknown = await upstream.json();
    const first = Array.isArray(payload) ? payload[0] as Record<string, unknown> | undefined : undefined;
    const offices = first?.Status === "Success" && Array.isArray(first.PostOffice) ? first.PostOffice as Array<Record<string, unknown>> : [];
    if (!offices.length) return json({ error: "India Post could not find this PIN code." }, 404, false);

    const districts = [...new Set(offices.map(x => String(x.District ?? "").trim()).filter(Boolean))];
    const states = [...new Set(offices.map(x => String(x.State ?? "").trim()).filter(Boolean))];
    if (districts.length !== 1 || states.length !== 1) {
      return json({ error: "This PIN maps to multiple districts or states. Manual review is required." }, 422, false);
    }
    return json({ pincode: pin, districtName: districts[0], stateName: states[0], source: "India Post" });
  } catch (error) {
    console.error("India Post lookup failed:", error instanceof Error ? error.name : "unknown");
    return json({ error: "India Post service could not be reached. Please retry." }, 502, false);
  }
});
