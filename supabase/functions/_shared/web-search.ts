export type WebSearchHit = { title: string; url: string; snippet: string; provider: string };

/** Read at most maxBytes from an untrusted response body and cancel the remaining stream. */
export async function readTextLimited(response: Response, maxBytes: number): Promise<string> {
  const limit = Math.max(1, Math.min(2_000_000, Math.floor(maxBytes)));
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let output = "";
  try {
    while (total < limit) {
      const { done, value } = await reader.read();
      if (done) break;
      const remaining = limit - total;
      const chunk = value.subarray(0, remaining);
      total += chunk.byteLength;
      output += decoder.decode(chunk, { stream: total < limit });
      if (chunk.byteLength < value.byteLength) break;
    }
  } finally {
    try { await reader.cancel(); } catch { /* The stream may already be closed. */ }
  }
  return output + decoder.decode();
}

const decodeHtml = (value: string) => value
  .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
  .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));

const stripMarkup = (value: string) => decodeHtml(value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());

/** Reject local/private IP literals and local-only hostnames before fetching untrusted search results. */
export function isSafePublicWebUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return false;
    const rawHost = url.hostname.toLowerCase();
    const host = rawHost.startsWith("[") && rawHost.endsWith("]") ? rawHost.slice(1, -1) : rawHost.replace(/\.$/, "");
    if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return false;
    if (host.includes(":")) {
      // IPv6: reject unspecified, loopback, link-local, unique-local and IPv4-mapped addresses.
      if (host === "::" || host === "::1" || /^(fc|fd|fe[89ab])/i.test(host) || host.startsWith("::ffff:")) return false;
      return true;
    }
    const octets = host.split(".").map(Number);
    if (octets.length === 4 && octets.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)) {
      const [a, b] = octets;
      if (a === 0 || a === 10 || a === 127 || a >= 224 ||
          (a === 100 && b >= 64 && b <= 127) ||
          (a === 169 && b === 254) ||
          (a === 172 && b >= 16 && b <= 31) ||
          (a === 192 && ((b === 0 && octets[2] === 0) || b === 168)) ||
          (a === 198 && (b === 18 || b === 19)) ||
          (a === 203 && b === 0 && octets[2] === 113)) return false;
    }
    return true;
  } catch { return false; }
}

const safeWebUrl = (value: string, base = "https://duckduckgo.com"): string | null => {
  try {
    const parsed = new URL(decodeHtml(value), base);
    const redirected = parsed.searchParams.get("uddg");
    const target = new URL(redirected || parsed.toString());
    if (!isSafePublicWebUrl(target.toString())) return null;
    return target.toString();
  } catch { return null; }
};

/** Parse both DuckDuckGo HTML (.result__a) and Lite (.result-link) server-rendered result layouts. */
export function parseDuckDuckGoResults(html: string, provider = "DuckDuckGo HTML search"): WebSearchHit[] {
  const hits: WebSearchHit[] = [];
  const anchors = html.match(/<a\b[^>]*class=["'][^"']*(?:result__a|result-link)[^"']*["'][^>]*>[\s\S]*?<\/a>/gi) || [];
  for (const anchor of anchors) {
    const href = anchor.match(/\bhref=["']([^"']+)["']/i)?.[1];
    const title = stripMarkup(anchor.replace(/^<a\b[^>]*>/i, "").replace(/<\/a>$/i, ""));
    const url = href ? safeWebUrl(href) : null;
    if (!url || !title) continue;
    const anchorIndex = html.indexOf(anchor);
    const previousResult = Math.max(html.lastIndexOf("<tr", anchorIndex), html.lastIndexOf("result__body", anchorIndex));
    const contextStart = previousResult >= 0 ? previousResult : Math.max(0, anchorIndex - 1200);
    const context = html.slice(contextStart, Math.min(html.length, anchorIndex + anchor.length + 2200));
    const snippetMatch = context.match(/class=["'][^"']*(?:result__snippet|result-snippet)[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|td|div|span|p)>/i);
    hits.push({
      title: title.slice(0, 240),
      url,
      snippet: snippetMatch ? stripMarkup(snippetMatch[1]).slice(0, 900) : "",
      provider
    });
  }
  return hits;
}

async function requestDuckDuckGo(endpoint: string, query: string): Promise<string | null> {
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml",
        "Accept-Language": "en-IN,en;q=0.9",
        "Content-Type": "application/x-www-form-urlencoded",
        "Referer": endpoint,
        "Sec-Fetch-Mode": "navigate",
        "Sec-Fetch-Site": "same-origin"
      },
      body: new URLSearchParams({ q: query, kl: "in-en" }),
      signal: AbortSignal.timeout(9000),
      redirect: "manual"
    });
    if (!response.ok) return null;
    const html = await readTextLimited(response, 500000);
    if (/anomaly-modal|bots use duckduckgo|select all squares|captcha/i.test(html)) return null;
    return html;
  } catch { return null; }
}

async function searchDuckDuckGo(query: string): Promise<WebSearchHit[]> {
  // Lite is tried first because it has a simpler result table; HTML is the fallback.
  const endpoints = [
    { url: "https://lite.duckduckgo.com/lite/", provider: "DuckDuckGo Lite" },
    { url: "https://html.duckduckgo.com/html/", provider: "DuckDuckGo HTML" }
  ];
  for (const endpoint of endpoints) {
    const html = await requestDuckDuckGo(endpoint.url, query);
    if (!html) continue;
    const results = parseDuckDuckGoResults(html, endpoint.provider);
    if (results.length) return results;
  }
  return [];
}

async function searchSearXNG(query: string): Promise<WebSearchHit[]> {
  const configured = Deno.env.get("SEARXNG_URL");
  if (!configured) return [];
  try {
    const base = new URL(configured);
    if (!["https:", "http:"].includes(base.protocol) || base.username || base.password) return [];
    const endpoint = base.pathname.endsWith("/search") ? base : new URL("search", base.toString().replace(/\/?$/, "/"));
    endpoint.searchParams.set("q", query);
    endpoint.searchParams.set("format", "json");
    const response = await fetch(endpoint, { headers: { "Accept": "application/json" }, signal: AbortSignal.timeout(8000), redirect: "manual" });
    if (!response.ok) return [];
    const data = await response.json();
    return (Array.isArray(data.results) ? data.results : []).slice(0, 8).flatMap((item: any) => {
      const url = safeWebUrl(String(item.url || ""), endpoint.origin);
      if (!url) return [];
      return [{ title: String(item.title || "").slice(0, 240), url, snippet: String(item.content || "").slice(0, 900), provider: "SearXNG" }];
    });
  } catch { return []; }
}

/** Keyless public-web discovery. Optional self-hosted SearXNG is preferred when configured. */
export async function searchPublicWeb(query: string, limit = 8): Promise<WebSearchHit[]> {
  const boundedLimit = Math.max(1, Math.min(20, Math.floor(limit) || 8));
  const dedupe = new Map<string, WebSearchHit>();
  for (const provider of [() => searchSearXNG(query), () => searchDuckDuckGo(query)]) {
    const hits = await provider();
    for (const hit of hits) if (!dedupe.has(hit.url)) dedupe.set(hit.url, hit);
    if (dedupe.size >= boundedLimit) break;
  }
  // Brave remains an optional fallback only; Pharma Grid does not require its key.
  const braveKey = Deno.env.get("BRAVE_SEARCH_API_KEY");
  if (dedupe.size < boundedLimit && braveKey) {
    try {
      const response = await fetch("https://api.search.brave.com/res/v1/web/search?q=" + encodeURIComponent(query) + "&count=" + Math.min(8, boundedLimit), {
        headers: { "X-Subscription-Token": braveKey, "Accept": "application/json" }, signal: AbortSignal.timeout(8000), redirect: "manual"
      });
      if (response.ok) {
        const data = await response.json();
        for (const item of data.web?.results || []) {
          const url = safeWebUrl(String(item.url || ""));
          if (url && !dedupe.has(url)) dedupe.set(url, { title: String(item.title || "").slice(0, 240), url, snippet: String(item.description || "").slice(0, 900), provider: "Brave Search (optional fallback)" });
        }
      }
    } catch { /* Search can continue with the free HTML provider. */ }
  }
  return [...dedupe.values()].slice(0, boundedLimit);
}
