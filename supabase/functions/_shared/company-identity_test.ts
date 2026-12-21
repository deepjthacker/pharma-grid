import { assertEquals } from "jsr:@std/assert@1";
import { companyRoleConflict, normalizeCompanyRole, normalizeLegalCompanyName, sameLegalCompanyName } from "./company-identity.ts";

Deno.test("normalizes Indian legal suffixes without changing core company identity", () => {
  assertEquals(
    normalizeLegalCompanyName("Sun Pharmaceutical Industries Limited"),
    normalizeLegalCompanyName("SUN PHARMACEUTICAL INDUSTRIES LTD."),
  );
  assertEquals(
    normalizeLegalCompanyName("ABC Pharma Pvt. Ltd."),
    normalizeLegalCompanyName("ABC Pharma Private Limited"),
  );
  assertEquals(normalizeLegalCompanyName("AstraZeneca"), "astrazeneca");
});

Deno.test("does not collapse different legal entities or parent and subsidiary names", () => {
  assertEquals(sameLegalCompanyName("Acme Pharma Limited", "Acme Pharma"), true);
  assertEquals(sameLegalCompanyName("Acme Pharma Limited", "Acme Lifesciences"), false);
  assertEquals(sameLegalCompanyName("Acme Pharma", "Acme Pharma Research"), false);
  assertEquals(sameLegalCompanyName("", "Acme Pharma"), null);
});

Deno.test("normalizes punctuation and ampersands but preserves meaningful words", () => {
  assertEquals(
    normalizeLegalCompanyName("A & B Healthcare Pvt Ltd"),
    normalizeLegalCompanyName("A and B Healthcare"),
  );
  assertEquals(
    sameLegalCompanyName("Sun Pharma", "Sun Pharmaceutical"),
    false,
  );
});

Deno.test("keeps company operating roles distinct", () => {
  assertEquals(normalizeCompanyRole("Manufacturer"), "legal_manufacturer");
  assertEquals(normalizeCompanyRole("Legal Manufacturer"), "legal_manufacturer");
  assertEquals(companyRoleConflict("Manufacturer", "manufacturer"), false);
  assertEquals(normalizeCompanyRole("CFA"), "cfa");
  assertEquals(normalizeCompanyRole("Marketing Authorization Holder"), "marketing_authorization_holder");
  assertEquals(companyRoleConflict("Distributor", "legal_manufacturer"), true);
  assertEquals(companyRoleConflict("Subsidiary", "subsidiary"), false);
  assertEquals(companyRoleConflict("unmapped value", "subsidiary"), null);
});
