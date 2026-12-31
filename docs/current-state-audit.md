# Pharma Grid — Verified Current-State Architecture Audit

**Audit date:** 2026-12-31  
**Repository:** `deepjthacker/pharma-grid`  
**Supabase project:** `pharma-grid` (`kbpxncgwevpyynyfqaxo`)  
**Scope:** Read-only inspection of the GitHub repository tree, selected frontend/deployment files, GitHub Actions evidence and the connected Supabase project. KutchPharmaConnect was not inspected or modified.

## Executive finding

The earlier audit incorrectly looked for the application files at repository root. The real React application is under `frontend/`. The repository contains a React/TypeScript/Vite application, a custom Supabase REST client, a GitHub Pages deployment workflow and a large set of Supabase migrations.

The frontend source explicitly targets the same Supabase project inspected in this audit. GitHub Actions also shows a successful production Pages deployment for the latest verified frontend change on 2026-12-29.

**The correct conclusion is that Pharma Grid already has an integrated frontend/backend implementation and a working deployment pipeline. The next architecture task is not to create those foundations, but to document and validate the existing contracts, reconcile migration history and review security boundaries.**

## Database model note

The live domain model and the composition/strength linkage decision are documented in [Database Domain Model](database-domain-model.md). In particular, the current schema stores ingredient strength values on product_ingredients but does not define a foreign key to ingredient_strengths; resolve the intended master-linking contract before proposing DDL.

## Architecture artifacts

- [Current architecture diagram](pharma-grid-current-architecture.svg)
- [Frontend refactoring roadmap](architecture-refactoring-roadmap.md)

## Related implementation map

See [Frontend / Backend Contract Map](frontend-backend-contract-map.md) for the current public routes, admin navigation, wrapper families, RPC/Edge Function surface and authorization validation backlog.

## 1. Verified frontend architecture

### Application technology and build

From `frontend/package.json` and `frontend/vite.config.ts`:
- React 18 and React DOM.
- TypeScript 5.7.
- Vite 6.
- Lucide React icons.
- PDF.js and fflate dependencies for catalogue-file workflows.
- Build script: `tsc -b && vite build`.
- Test script: `node --test src/*.test.mjs`.
- Vite base path is `/`; output is `frontend/dist`.

### Application entry and workspace split

`frontend/src/main.tsx` registers the service worker and lazy-loads:
- `frontend/src/PublicApp.tsx` for the public experience.
- `frontend/src/App.tsx` for admin/distributor workspace paths, workspace query values and password-recovery flows.

The admin application imports catalogue import modules, universal import modules and a broad data-access surface. The public application imports public directory search, company/distributor relationship and analytics operations.

### Supabase integration

`frontend/src/supabase.ts` contains a custom browser-side data/auth client. It calls the configured Pharma Grid Supabase project using HTTP fetch against:
- Supabase Auth endpoints.
- PostgREST table endpoints and RPCs.
- Supabase Edge Functions.
- Supabase Storage object and signed-URL endpoints.

This is a direct REST integration rather than evidence of the official Supabase JavaScript SDK being used. The browser uses a publishable/anonymous project key; authorization must therefore be enforced by RLS, function-level checks and server-side secrets. No service-role key should ever be shipped to the browser.

The client references the same project ID as the connected backend audit: `kbpxncgwevpyynyfqaxo`.

### PWA and public assets

The repository includes:
- `frontend/public/sw.js`
- `frontend/public/manifest.webmanifest`
- `frontend/public/robots.txt`
- `frontend/public/sitemap.xml`
- `frontend/public/guides/` static guide pages
- Product matching and CSV import workers/tests under `frontend/src/`.

## 2. Verified deployment architecture

The workflow is `.github/workflows/pharma-grid-pages.yml`.

It:
1. Runs on pushes to `main` affecting `frontend/**` and selected root assets/configuration, or by manual dispatch.
2. Uses Node.js 22.
3. Installs dependencies in `frontend`.
4. Runs `npm test`.
5. Runs the TypeScript/Vite production build.
6. Assembles a GitHub Pages artifact.
7. Publishes the React build at the domain root, retains a compatibility copy under `/app/`, and creates `/admin/` and `/distributor/` entry paths.
8. Deploys through GitHub Pages.

The repository's `CNAME` contains `pharmagrid.online`.

### Deployment evidence

The latest verified frontend-related commit checked was `bf39d120f11b96cff6e0b889351e5c9edb8e5c23` (2026-12-29). GitHub Actions run `52472153265`, workflow run number 973, completed with conclusion `success`. Both the build and deploy jobs completed successfully, including tests, Vite build, Pages artifact upload and GitHub Pages deployment.

The later architecture documentation commit `cef437efc0ad61bc576e007c8bbeb03ba4281176` did not trigger this workflow because the workflow path filter does not include `docs/**`. That is expected for documentation-only changes.

The external domain itself could not be fetched by the web inspection tool during this audit. A successful Pages deployment run is strong deployment evidence, but it is not an independent browser-level smoke test of every live route.

## 3. Supabase backend inventory

Verified:
- Project status: `ACTIVE_HEALTHY`.
- Region: `ap-south-1`.
- 47 public tables returned by the inventory; RLS is enabled on all 47.
- Four active Edge Functions:
  - `postal-location-test`
  - `postal-pincode-lookup`
  - `send-pharma-notification`
  - `invite-distributor`

Selected row counts:
- `products`: 72,862
- `companies`: 910
- `divisions`: 390
- `brands`: 559
- `distributor_accounts`: 22
- `distributorship_directory`: 1,428
- `admin_catalogue_import_rows`: 73,012
- `distributor_catalogue_import_rows`: 6,541
- `postal_pincode_directory`: 20,824
- `active_ingredients`: 690
- `product_ingredients`: 1,178
- `ingredient_strengths`: 1,200

The live schema covers product identity/composition, company hierarchy, distributor accounts and memberships, distributorship claims/directory, service areas, postal PINs, catalogue imports/reviews, support, analytics and audit events.

## 4. Migration-history reconciliation — high priority

The GitHub tree contains **93 SQL migration files** under `supabase/migrations/`. The connected Supabase migration ledger contains **187 applied migration entries**.

Comparing migration names (not timestamp prefixes):
- 84 live migration names have an exact name match in repository SQL files.
- 103 live migration names do not have an exact name match in the repository.
- 9 repository migration filenames do not have an exact name match in the live ledger.

This is a significant migration-history divergence. It may reflect renamed/retimestamped migrations, migrations applied through another workflow, missing historical files or a different baseline. The counts alone do not prove which case applies and must not be used to replay migrations.

**Control:** Do not run `supabase db push`, reset, repair migration history or apply any DDL until every unmatched migration has been reconciled by SQL content, timestamp/version and live schema effect. Establish a single canonical migration source and a documented baseline first.

## 5. Repository/backend differences to reconcile

The root `README.md` and `frontend/README.md` still describe the frontend as a concept/foundation with no connected database or production application. That is contradicted by the actual `frontend/src/supabase.ts` client, live Supabase data and successful Pages deployment evidence.

The `main` branch at the audit baseline contained source folders for `invite-distributor` and `send-pharma-notification`, while the live project listed four active Edge Functions. This PR adds read-only source snapshots of the two postal functions from the live project, including their deployed version metadata. These snapshots are not deployed by this PR; compare them against future live versions before any replacement.

The workflow builds from `frontend/` and publishes the site root. The repository's root-level README instructions to open a root `index.html` do not describe the current build/deploy process.

## 6. Security and operational findings

Supabase project checks returned:
- 8 `SECURITY DEFINER` functions callable by the `anon` role.
- 46 `SECURITY DEFINER` functions callable by the `authenticated` role.
- Leaked-password protection disabled.
- 24 multiple-permissive-policy findings.

A direct catalog query counted 51 `SECURITY DEFINER` functions in the public schema. This is not the same as the linter's callable-function count.

These are review findings, not proof of exploitable vulnerabilities. Public RPCs may be intentionally exposed. Each function must be reviewed for explicit grants, fixed `search_path`, role checks, input validation, row scoping and auditability. Do not bulk-revoke or rewrite policies.

## Composition data coverage finding

The live normalized composition relation contains 1,178 product_ingredients rows across 557 products out of 72,862 total products (0.76%); 1,176 rows are marked verified. Only 463 products have a non-empty legacy composition field, 462 have dosage_form and 29 have strength_text. The ingredient strength master has 1,200 rows and a unique index on (ingredient_id, normalized_strength), with zero duplicate groups in the read-only check. Normalized ingredient linking is therefore a small subset of the product catalogue; legacy text fields must not be treated as equivalent to verified ingredient links.

See [Database Domain Model](database-domain-model.md) for the live relationships and strength-link design decision.

## Security review details

See [Security and Authorization Review Notes](security-authorization-review.md) for the targeted review of anonymous-callable RPCs, the admin role helper and the authorization test backlog.

## 7. Current-state architecture matrix

| Layer | Verified implementation | Remaining work |
|---|---|---|
| Public application | React/TypeScript public app and directory search | Route inventory, UX and runtime smoke tests |
| Admin workspace | Admin app, data access, product/company/distributor/catalogue modules | Permission matrix and workflow tests |
| Distributor portal | Distributor workspace and account/profile/catalogue operations | Owner/staff scoping and end-to-end verification |
| Supabase integration | Custom Auth/PostgREST/Functions/Storage REST client | Central contract documentation, error handling and type safety |
| Domain database | 47 public tables, 72k+ products, company/distributor hierarchy | Integrity constraints and canonical entity rules review |
| Catalogue intelligence | Import, matching, review and resumable import modules | Full import lifecycle tests and provenance checks |
| Authentication and RLS | Auth-backed roles, RLS and privileged RPCs | Function-by-function security review |
| Edge Functions | Four active functions in the live project | Reconcile two functions absent from repository source |
| PWA | Manifest, service worker and static assets | Cache invalidation/offline behaviour tests |
| CI/deployment | GitHub Actions build/test/Pages deploy workflow | Add explicit smoke tests and docs path strategy |
| Migration governance | 93 repository SQL files; 187 live ledger entries | Reconcile 103/9 unmatched migration names before DDL |
| Observability/recovery | Audit and analytics tables | Verify logs, backup/restore and incident procedures |

## 8. Next architecture implementation sequence

1. **Correct repository documentation.** Replace outdated README claims with the actual frontend/backend/deployment architecture and the KutchPharmaConnect separation boundary.
2. **Build a route-to-contract inventory.** Document public routes, admin screens and distributor workflows against the exact functions in `frontend/src/supabase.ts`.
3. **Reconcile migrations.** Compare SQL content and effects for the unmatched migration names. Do not replay or repair history blindly.
4. **Reconcile Edge Function source.** Identify the source and deployment lineage for the two live postal functions absent from this repository.
5. **Create authorization matrix and RPC review.** Validate anonymous, distributor, admin and super-admin access; test denied paths as well as successful paths.
6. **Add release gates.** Build, type-check, unit tests, route smoke tests, RLS/security checks and deployment confirmation.
7. **Preserve production data.** No schema, RLS, data, account, storage, Edge Function or deployment changes were made during this audit.

## Scope boundary

KutchPharmaConnect remains separate. No KPC repository, credentials, database or production data were accessed or modified.
