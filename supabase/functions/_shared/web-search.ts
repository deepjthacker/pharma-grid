export type WebSearchHit = { title: string; url: string; snippet: string; provider: string };

const decodeHtml = (value: string) => value
  .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
  .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));

const stripMarkup = (value: string) => decodeHtml(value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());

function extractDuckDuckGoResults(html: string, provider: string): WebSearchHit[] {
  const hits: WebSearchHit[] = [];
  const anchors = html.match(/<a\b[^>]*class=["'][^"']*result__a[^"']*["'][^>]*>[\s\S]*?<\/a>/gi) || [];
  for (const anchor of anchors) {
    const href = anchor.match(/\bhref=["']([^"']+)["']/i)?.[1];
    const title = stripMarkup(anchor.replace(/^<a\b[^>]*>/i, "").replace(/<\/a>$/i, ""));
    if (!href || !title) continue;
    let url = decodeHtml(href);
    try {
      const parsed = new URL(url, "https://duckduckgo.com");
      const redirected = parsed.searchParams.get("uddg");
      if (redirected) url = redirected;
      const finalUrl = new URL(url);
      if (!["http:", "https:"].includes(finalUrl.protocol)) continue;
      const anchorIndex = html.indexOf(anchor);
      const parentStart = Math.max(0, html.lastIndexOf("result__body", anchorIndex));
      const context = html.slice(parentStart, Math.min(html.length, anchorIndex + anchor.length + 1800));
      const snippetMatch = context.match(/class=["'][^"']*result__snippet[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i);
      hits.push({ title: title.slice(0, 240), url: finalUrl.toString(), snippet: snippetMatch ? stripMarkup(snippetMatch[1]).slice(0, 900) : "", provider });
    } catch { /* Ignore malformed or non-web result links. */ }
  }
  return hits;
}

async function searchDuckDuckGo(query: string): Promise<WebSearchHit[]> {
  const endpoints = [
    "https://html.duckduckgo.com/html/?q=",
    "https://lite.duckduckgo.com/lite/?q="
  ];
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint + encodeURIComponent(query), {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; PharmaGridResearch/1.0)", "Accept": "text/html" },
        signal: AbortSignal.timeout(8000)
      });
      if (!response.ok) continue;
      const html = (await response.text()).slice(0, 500000);
      const results = extractDuckDuckGoResults(html, "DuckDuckGo HTML search");
      if (results.length) return results;
    } catch { /* Try the alternate public HTML endpoint. */ }
  }
  return [];
}

async function searchSearXNG(query: string): Promise<WebSearchHit[]> {
  const configured = Deno.env.get("SEARXNG_URL");
  if (!configured) return [];
  try {
    const base = new URL(configured);
    if (!["https:", "http:"].includes(base.protocol)) return [];
    const endpoint = base.pathname.endsWith("/search") ? base : new URL("search", base.toString().replace(/\/?$/, "/"));
    endpoint.searchParams.set("q", query);
    endpoint.searchParams.set("format", "json");
    const response = await fetch(endpoint, { headers: { "Accept": "application/json" }, signal: AbortSignal.timeout(8000) });
    if (!response.ok) return [];
    const data = await response.json();
    return (Array.isArray(data.results) ? data.results : []).slice(0, 8).flatMap((item: any) => {
      try {
        const url = new URL(String(item.url || ""));
        if (!["http:", "https:"].includes(url.protocol)) return [];
        return [{ title: String(item.title || "").slice(0, 240), url: url.toString(), snippet: String(item.content || "").slice(0, 900), provider: "SearXNG" }];
      } catch { return []; }
    });
  } catch { return []; }
}

/** Keyless public-web discovery. Optional self-hosted SearXNG is preferred when configured. */
export async function searchPublicWeb(query: string, limit = 8): Promise<WebSearchHit[]> {
  const dedupe = new Map<string, WebSearchHit>();
  const providers = [() => searchSearXNG(query), () => searchDuckDuckGo(query)];
  for (const provider of providers) {
    const hits = await provider();
    for (const hit of hits) if (!dedupe.has(hit.url)) dedupe.set(hit.url, hit);
    if (dedupe.size >= limit) break;
  }
  // Brave remains an optional fallback only; Pharma Grid does not require its key.
  const braveKey = Deno.env.get("BRAVE_SEARCH_API_KEY");
  if (dedupe.size < limit && braveKey) {
    try {
      const response = await fetch("https://api.search.brave.com/res/v1/web/search?q=" + encodeURIComponent(query) + "&count=" + Math.min(8, limit), {
        headers: { "X-Subscription-Token": braveKey, "Accept": "application/json" }, signal: AbortSignal.timeout(8000)
      });
      if (response.ok) {
        const data = await response.json();
        for (const item of data.web?.results || []) {
          try {
            const url = new URL(String(item.url || ""));
            if (["http:", "https:"].includes(url.protocol) && !dedupe.has(url.toString())) {
              dedupe.set(url.toString(), { title: String(item.title || "").slice(0, 240), url: url.toString(), snippet: String(item.description || "").slice(0, 900), provider: "Brave Search (optional fallback)" });
            }
          } catch { /* Ignore malformed results. */ }
        }
      }
    } catch { /* Search can continue with the free HTML provider. */ }
  }
  return [...dedupe.values()].slice(0, limit);
}
