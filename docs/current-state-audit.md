# Pharma Grid — Current-State Architecture Audit

**Audit date:** 2026-12-31  
**Repository:** `deepjthacker/pharma-grid`  
**Supabase project:** `pharma-grid` (`kbpxncgwevpyynyfqaxo`)  
**Scope:** Read-only inspection of GitHub default branch and the connected Supabase project. KutchPharmaConnect was not inspected or modified.

## Executive finding

The architecture baseline in `docs/architecture.md` is now behind the live backend state. The Supabase project is active and contains a substantial production schema and data. However, the repository README still describes the GitHub repository as a frontend concept, and the expected application entry files and build manifests were not found at the tested root paths. The repository-to-production deployment relationship therefore remains unverified.

**Do not treat the GitHub repository and the live Supabase project as a proven, fully connected application until the frontend source, deployment configuration, and runtime configuration have been traced.**

## Evidence snapshot

### GitHub repository

Verified on `main`:
- `README.md` describes a responsive frontend concept and says no production database, credentials, accounts or KutchPharmaConnect data are connected.
- `docs/architecture.md` and `docs/pharma-grid-architecture.svg` exist.
- The following expected paths returned 404: `package.json`, `index.html`, `vite.config.ts`, `vite.config.js`, `src/main.tsx`, `src/main.jsx`, `src/App.tsx`, `src/App.jsx`, `src/lib/supabase.ts`, `src/integrations/supabase/client.ts`, and `.github/workflows/deploy.yml`.
- GitHub code search for `index.html`, `*.html`, `supabase`, `service worker`, `vite` and `distributor` returned no indexed matches. Search indexing is not a complete tree listing, so this is not proof that no other files exist.

**Status:** Frontend source tree, build pipeline, GitHub Pages configuration and the production site's exact source commit are not yet verified.

### Supabase project

Verified:
- Project status: `ACTIVE_HEALTHY`.
- Region: `ap-south-1`.
- Public schema contains 47 tables in the current table inventory; RLS is enabled on every table returned by that inventory.
- Materialized data counts include:
  - `products`: 72,862
  - `companies`: 910
  - `divisions`: 390
  - `brands`: 559
  - `distributor_accounts`: 22
  - `distributorship_directory`: 1,428
  - `admin_catalogue_import_rows`: 73,012
  - `distributor_catalogue_import_rows`: 6,541
  - `postal_pincode_directory`: 20,824
- Four active Edge Functions were listed:
  - `postal-location-test`
  - `postal-pincode-lookup`
  - `send-pharma-notification`
  - `invite-distributor`
- Database inventory includes company, subsidiary, division, brand, product, ingredient, strength, distributor, service-area, distributorship, import-staging, review, audit and analytics domains.

**Status:** A substantial backend exists. This is not consistent with the README's statement that no production database is connected, so the repository documentation and deployment lineage need reconciliation.

## Security and operational findings

Supabase project checks returned the following warnings:
- 8 `SECURITY DEFINER` functions callable by the `anon` role.
- 46 `SECURITY DEFINER` functions callable by the `authenticated` role.
- Leaked-password protection is disabled.
- 24 cases of multiple permissive RLS policies were flagged for the same role/action combination.

These are **review findings, not proof of exploitable vulnerabilities**. Some public RPCs may be intentionally exposed, and multiple permissive policies may be logically correct. Each function must be inspected for caller validation, fixed `search_path`, explicit grants, input validation and row-level authorization before changing permissions. Do not bulk-revoke or rewrite policies.

A direct catalog query also counted 51 `SECURITY DEFINER` functions in the public schema. This count is not the same as the linter's callable-function findings.

## Architecture status matrix

| Layer | Observed state | Status |
|---|---|---|
| Public frontend and routes | Repository source and deployed route mapping not established | Unverified |
| Admin workspace | Backend structures and admin RPCs exist; frontend linkage not established | Partial / unverified |
| Distributor portal | Accounts, memberships, profiles, service areas, claims and import sessions exist | Backend present; UI linkage unverified |
| Domain data model | Extensive live tables and relationships exist | Implemented in database; constraints need review |
| Catalogue intelligence | Staging/import tables, matching and review functions exist | Backend present; end-to-end flow unverified |
| Authentication and authorization | Auth-backed roles, RLS and many privileged RPCs exist | Implemented in part; security review required |
| File storage | Private distributor document bucket is referenced by schema comments; bucket policies and usage need separate verification | Partial / unverified |
| Edge Functions | Four active functions listed | Implemented; caller/configuration review required |
| CI and deployment | No expected workflow file found at tested path; workflow run for architecture-doc merge was absent | Unverified |
| Observability and recovery | Analytics/audit tables exist; monitoring, backup and restore evidence not established | Partial / unverified |

## Required architecture corrections

1. **Reconcile source of truth.** Identify the exact GitHub repository, branch and commit that build the currently served `pharmagrid.online` application. Confirm whether this repository is the actual production frontend or only a documentation/prototype repository.
2. **Inventory the complete repository tree.** Locate the real entry point, routes, package/build manifest, environment-variable references, Supabase client, generated types, migrations and CI/deployment workflow.
3. **Map frontend features to backend contracts.** For each route and workflow, record the exact tables, views, RPCs, Edge Functions, storage buckets and auth roles used.
4. **Create a role/action authorization matrix.** Cover anonymous visitor, authenticated distributor owner/manager/staff, admin and super-admin. Validate both allowed and denied access.
5. **Review privileged RPCs individually.** Start with the eight anonymous-callable `SECURITY DEFINER` functions, then the authenticated-callable functions. Confirm intentional exposure and authorization before any permission changes.
6. **Reconcile schema history.** Compare the live migration list with migration files in GitHub. Identify drift and establish one migration source of truth before future DDL.
7. **Establish deployment gates.** Require reproducible build, type-check, tests, security checks and deployment verification. Confirm GitHub Pages custom-domain and base-path behaviour.
8. **Preserve data.** No schema, RLS, data, account, storage or Edge Function changes were made during this audit.

## Next implementation gate

Do not add another domain table or rewrite the schema yet. The next task is to trace the actual frontend source and deployment pipeline, then build a route-to-backend integration map. Once that is verified, architecture diagrams can be revised to show the real system rather than a generic target design.
