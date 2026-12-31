# Pharma Grid — Live Database Domain Model

**Audit date:** 2026-12-31  
**Source:** Read-only PostgreSQL catalog inspection of the dedicated Pharma Grid Supabase project.  
**No database changes were made.**

## 1. Domain overview

The live database is a relational model with six principal domains:

1. Pharmaceutical master data.
2. Company and brand hierarchy.
3. Distributor accounts and commercial relationships.
4. Product composition and pack identity.
5. Import staging, matching and review.
6. Location, governance and analytics.

### Selected live row counts

| Domain table | Rows |
|---|---:|
| products | 72,862 |
| companies | 910 |
| subsidiary_companies | 0 |
| divisions | 390 |
| brands | 559 |
| active_ingredients | 690 |
| ingredient_synonyms | 21 |
| ingredient_strengths | 1,200 |
| product_ingredients | 1,178 |
| product_pack_variants | 352 |
| distributor_accounts | 22 |
| distributor_public_profiles | 22 |
| distributor_memberships | 22 |
| distributor_service_areas | 22 |
| distributorship_claims | 0 |
| distributorship_directory | 1,428 |
| distributor_catalogue_import_sessions | 1 |
| distributor_catalogue_import_rows | 6,541 |
| admin_catalogue_import_batches | 1 |
| admin_catalogue_import_rows | 73,012 |
| postal_pincode_directory | 20,824 |

Counts are a point-in-time inventory, not target capacity or data-quality scores.

## 2. Company and product hierarchy

The live foreign keys establish these relationships:

- subsidiary_companies.parent_company_id → companies.id
- divisions.company_id → companies.id
- divisions.subsidiary_company_id → subsidiary_companies.id
- brands.company_id → companies.id
- brands.subsidiary_company_id → subsidiary_companies.id
- brands.division_id → divisions.id
- products.company_id → companies.id
- products.subsidiary_company_id → subsidiary_companies.id
- products.division_id → divisions.id
- products.brand_id → brands.id

~~~mermaid
flowchart TD
  C[Company] --> S[Subsidiary company]
  C --> D[Division]
  S --> D
  C --> B[Brand]
  S --> B
  D --> B
  C --> P[Product]
  S --> P
  D --> P
  B --> P
~~~

**Important:** Foreign keys prove that referenced rows exist. They do not, by themselves, prove that a product's selected brand, division, subsidiary and company belong to one consistent hierarchy. Cross-parent consistency must be verified in database constraints/triggers and write RPCs before relying on it as a universal invariant.

The companies, subsidiary_companies, divisions, brands and products tables each carry publication/verification concepts. Preserve the distinction between canonical identity, verification status and public publication state.

## 3. Product composition and strength model

Observed relationships:
- product_ingredients.product_id → products.id
- product_ingredients.ingredient_id → active_ingredients.id
- ingredient_strengths.ingredient_id → active_ingredients.id
- ingredient_synonyms.ingredient_id → active_ingredients.id

Observed columns:
- active_ingredients: name, normalized_name, chemical_form, verification_status.
- ingredient_strengths: ingredient_id, strength_text, normalized_strength, verification_status.
- product_ingredients: product_id, ingredient_id, strength_value, strength_unit, salt_form, strength_basis, sort_order, verification_status.
- products also retains legacy/display fields including composition, generic_name, strength_value, strength_unit and strength_text.

### Data-model observation requiring a decision

There is **no foreign key from product_ingredients to ingredient_strengths** in the inspected live schema. The product composition row stores its numeric strength and unit directly, while the ingredient strength master stores normalized text separately.

This means the current model does not enforce that a product's stored ingredient strength is one of the approved strength-master records for that ingredient. It may be intentional to support arbitrary combination strengths, but the intended master-linking contract needs to be explicit.

Before any DDL, decide whether:
- ingredient_strengths is only a validated suggestion/reference catalogue, with product_ingredients.strength_value + strength_unit authoritative; or
- each product ingredient should link to a canonical ingredient_strengths.id, with a separate free-text/exception path for valid strengths not yet mastered.

A read-only duplicate check found zero duplicate groups for the pair (ingredient_id, normalized_strength) across 1,200 ingredient_strengths rows. The live database has a unique index on that pair. A separate check found zero duplicate product_ingredients groups for the same product, ingredient, strength value/unit, salt form and strength basis, but that table currently has no matching unique index.

Coverage is currently sparse: 557 of 72,862 products (0.76%) have at least one product_ingredients row. Of 1,178 product_ingredients rows, 1,176 are marked verified and 2 are not. In the products table, only 463 rows have a non-empty legacy composition field, 462 have dosage_form, 29 have strength_text, and zero have generic_name or a complete numeric strength_value + strength_unit pair. This is a key data-coverage limitation for composition-based discovery and matching; legacy text fields are not equivalent to normalized ingredient links.

Do not add a strength FK until duplicate master values, normalization rules, unit conversions, salt forms and combination products have been audited. A naive FK could incorrectly collapse distinct strengths or block valid products.

### Product identity boundaries

Keep separate:
- Ingredient identity (e.g. ingredient master).
- Salt/chemical form (when relevant).
- Strength value and unit.
- Dosage form.
- Release type.
- Pack configuration/variant.
- Brand and manufacturer/company hierarchy.

Composition matching must not silently infer equivalence from brand text or product name alone.

## 4. Distributor and distributorship model

Core relationships:
- distributor_public_profiles.account_id → distributor_accounts.id
- distributor_memberships.account_id → distributor_accounts.id
- distributor_service_areas.account_id → distributor_accounts.id
- distributor_documents.account_id → distributor_accounts.id
- distributor_product_catalogue.account_id → distributor_accounts.id
- distributor_product_catalogue.product_id → products.id
- distributorship_claims.account_id → distributor_accounts.id
- distributorship_claims.company_id/division_id/brand_id/product_id → corresponding master tables
- distributorship_directory.distributor_account_id → distributor_accounts.id
- distributorship_directory.company_id/division_id → corresponding master tables

The database contains two distinct distributorship representations:

1. **distributorship_directory** — imported/legacy directory rows. It preserves original distributor/company/division names and source metadata, with optional links to canonical account/company/division IDs.
2. **distributorship_claims** — a distributor-submitted claim/review workflow linked to canonical master IDs.

These are not interchangeable. The directory is evidence/import history; claims are a review workflow. Linking a directory row to a canonical entity must preserve source text and not imply a verified commercial appointment unless the status/evidence supports that conclusion.

## 5. Catalogue import and review model

The live database has separate import workflows:

- **Admin product catalogue:** admin_catalogue_import_batches → admin_catalogue_import_rows. Rows retain source product/company/division/brand names, normalized values, match IDs, row status and issue notes.
- **Distributor catalogue:** distributor_catalogue_import_sessions → distributor_catalogue_import_rows. Rows can reference proposed company, selected master product and committed distributor catalogue record.
- **Universal import:** universal_import_batches → universal_import_rows.
- **Legacy distributor directory import:** distributor_import_batches → distributor_import_staged_rows.
- **Distributorship directory import:** distributorship_import_batches → distributorship_directory.

The architecture should preserve these stages:
1. Source file and batch metadata.
2. Parsed source rows.
3. Candidate matching.
4. Human review/override.
5. Canonical write/commit.
6. Published directory/product state.

Never treat a staged row or a suggested match as an approved canonical relationship.

## 6. Location model

The relational location hierarchy includes:
- location_states
- location_districts.state_id → location_states.id
- location_cities.district_id → location_districts.id
- location_pincodes.district_id/state_id → location_districts/location_states
- postal_pincode_directory as a larger PIN reference directory.

Distributor accounts and service areas store structured location references alongside display-name/PIN fields. Keep the actual business address PIN distinct from the wider service coverage area; a distributor's business location does not prove delivery coverage.

## 7. Governance and authorization

- user_roles stores platform roles.
- distributor_memberships connects authenticated users to distributor accounts.
- audit_events records selected distributor/admin events.
- directory_disputes, directory_entry_proposals and product_match_reviews support review/governance workflows.
- Analytics tables record public distributor interactions and search demand.

All 47 public tables returned by the current table inventory had RLS enabled. RLS enabled does not prove the policies are correct; role/action behaviour must be tested with anonymous, distributor, delegated-admin and super-admin sessions.

## 8. Data-model decisions before future schema changes

1. Establish the authoritative source for composition/strength: normalized product_ingredients vs legacy fields on products.
2. Decide whether product ingredient rows should reference ingredient_strengths.id or whether strength remains a typed value/unit pair.
3. Verify company/subsidiary/division/brand/product parent consistency beyond simple foreign-key existence.
4. Document when a distributorship directory row can be linked to an account and when it can be considered verified.
5. Define canonical source-of-truth rules across admin, distributor and universal import staging.
6. Reconcile the live migration ledger (187 entries) against repository SQL migration files (93 files) before changing schema.

## Safety boundary

This document is descriptive. No DDL, data correction, migration replay, merge, RLS policy or production write was performed.
