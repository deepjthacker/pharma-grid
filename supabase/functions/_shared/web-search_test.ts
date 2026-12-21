import { assertEquals } from "jsr:@std/assert@1";
import { isSafePublicWebUrl, parseDuckDuckGoResults } from "./web-search.ts";

Deno.test("parses DuckDuckGo HTML result links and snippets", () => {
  const html = `
    <div class="result results_links">
      <div class="result__body">
        <h2><a class="result__a" href="https://examplepharma.in/about">Example Pharma Limited</a></h2>
        <a class="result__snippet">Official pharmaceutical manufacturer &amp; exporter.</a>
      </div>
    </div>`;
  assertEquals(parseDuckDuckGoResults(html), [{
    title: "Example Pharma Limited",
    url: "https://examplepharma.in/about",
    snippet: "Official pharmaceutical manufacturer & exporter.",
    provider: "DuckDuckGo HTML search"
  }]);
});

Deno.test("parses DuckDuckGo Lite result-link table entries", () => {
  const html = `
    <table>
      <tr><td><a class="result-link" href="https://examplepharma.in/products">Example Pharma Products</a></td></tr>
      <tr><td class="result-snippet">Product catalogue and company details.</td></tr>
    </table>`;
  const hits = parseDuckDuckGoResults(html, "DuckDuckGo Lite");
  assertEquals(hits.length, 1);
  assertEquals(hits[0].title, "Example Pharma Products");
  assertEquals(hits[0].url, "https://examplepharma.in/products");
  assertEquals(hits[0].provider, "DuckDuckGo Lite");
});

Deno.test("unwraps DuckDuckGo redirects and decodes HTML entities", () => {
  const target = encodeURIComponent("https://examplepharma.in/company?a=1&b=2");
  const html = '<a class="result__a" href="https://duckduckgo.com/l/?uddg=' + target + '&amp;rut=tracking">Example &amp; Pharma</a>';
  const hits = parseDuckDuckGoResults(html);
  assertEquals(hits[0].title, "Example & Pharma");
  assertEquals(hits[0].url, "https://examplepharma.in/company?a=1&b=2");
});

Deno.test("rejects non-web and malformed result destinations", () => {
  const html = `
    <a class="result__a" href="javascript:alert(1)">Bad Script</a>
    <a class="result-link" href="data:text/html,hello">Bad Data</a>
    <a class="result__a" href="https://good.example/path">Good Result</a>`;
  const hits = parseDuckDuckGoResults(html);
  assertEquals(hits.length, 1);
  assertEquals(hits[0].url, "https://good.example/path");
});

Deno.test("returns an empty list for irrelevant markup", () => {
  assertEquals(parseDuckDuckGoResults("<html><body>No search results</body></html>"), []);
});

Deno.test("allows ordinary public HTTP and HTTPS destinations", () => {
  assertEquals(isSafePublicWebUrl("https://examplepharma.in/about"), true);
  assertEquals(isSafePublicWebUrl("http://203.0.114.10/catalogue"), true);
});

Deno.test("blocks private, loopback, link-local and local-only destinations", () => {
  for (const url of [
    "http://127.0.0.1/admin",
    "http://10.0.0.8/",
    "http://172.20.0.5/",
    "http://192.168.1.1/",
    "http://169.254.169.254/latest/meta-data/",
    "http://[::1]/",
    "http://[fd00::1]/",
    "http://[fe80::1]/",
    "http://localhost/",
    "http://db.internal/"
  ]) assertEquals(isSafePublicWebUrl(url), false, url);
});

Deno.test("blocks credentials and non-web schemes", () => {
  assertEquals(isSafePublicWebUrl("https://user:pass@example.com/"), false);
  assertEquals(isSafePublicWebUrl("file:///etc/passwd"), false);
});

Deno.test("limits untrusted response body reads", async () => {
  const response = new Response("0123456789");
  const text = await (await import("./web-search.ts")).readTextLimited(response, 4);
  assertEquals(text, "0123");
});
