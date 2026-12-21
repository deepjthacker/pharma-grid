import { normalizeLegalCompanyName } from "./company-identity.ts";

export type VerifiedCompanyAlias = {
  company_id: string;
  alias_name: string;
  alias_type: string;
  verification_status: string;
};

export type CompanyAliasResolution =
  | { status: "none"; company_id: null; alias_name: null }
  | { status: "matched"; company_id: string; alias_name: string }
  | { status: "ambiguous"; company_id: null; alias_name: string };

export function resolveVerifiedFormerLegalNameAlias(
  stagedName: unknown,
  aliases: VerifiedCompanyAlias[],
): CompanyAliasResolution {
  const normalized = normalizeLegalCompanyName(stagedName);
  if (!normalized) return { status: "none", company_id: null, alias_name: null };
  const matches = aliases.filter((alias) =>
    alias.verification_status === "verified" &&
    alias.alias_type === "former_legal_name" &&
    normalizeLegalCompanyName(alias.alias_name) === normalized &&
    Boolean(alias.company_id)
  );
  const companyIds = [...new Set(matches.map((alias) => alias.company_id))];
  if (companyIds.length > 1) return { status: "ambiguous", company_id: null, alias_name: matches[0]?.alias_name ?? null };
  if (companyIds.length === 1) return { status: "matched", company_id: companyIds[0], alias_name: matches[0].alias_name };
  return { status: "none", company_id: null, alias_name: null };
}
