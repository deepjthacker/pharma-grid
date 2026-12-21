import { assertEquals } from "jsr:@std/assert@1";
import { resolveVerifiedFormerLegalNameAlias } from "./company-alias-resolution.ts";

const alias = (company_id: string, alias_name: string, alias_type = "former_legal_name", verification_status = "verified") => ({
  company_id, alias_name, alias_type, verification_status,
});

Deno.test("resolves one verified former legal name to its company", () => {
  assertEquals(
    resolveVerifiedFormerLegalNameAlias("Acme Pharma Limited", [alias("company-a", "Acme Pharma Pvt Ltd")]),
    { status: "matched", company_id: "company-a", alias_name: "Acme Pharma Pvt Ltd" },
  );
});

Deno.test("does not use unverified, rejected, trading or generic aliases for exact identity", () => {
  assertEquals(resolveVerifiedFormerLegalNameAlias("Acme Pharma", [alias("a", "Acme Pharma", "former_legal_name", "unverified")]).status, "none");
  assertEquals(resolveVerifiedFormerLegalNameAlias("Acme Pharma", [alias("a", "Acme Pharma", "trading_name")]).status, "none");
  assertEquals(resolveVerifiedFormerLegalNameAlias("Acme Pharma", [alias("a", "Acme Pharma", "known_alias")]).status, "none");
});

Deno.test("returns ambiguous when a verified former name points to multiple companies", () => {
  assertEquals(
    resolveVerifiedFormerLegalNameAlias("Acme Pharma", [alias("a", "Acme Pharma"), alias("b", "Acme Pharma Ltd")]).status,
    "ambiguous",
  );
});

Deno.test("ignores unrelated and empty names", () => {
  assertEquals(resolveVerifiedFormerLegalNameAlias("Other Pharma", [alias("a", "Acme Pharma")]).status, "none");
  assertEquals(resolveVerifiedFormerLegalNameAlias("", [alias("a", "Acme Pharma")]).status, "none");
});
