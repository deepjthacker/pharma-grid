# Pharma Grid — Frontend Architecture Refactoring Roadmap

**Purpose:** Reduce change risk and make the existing production frontend easier to maintain without changing public behaviour, business rules or live database structure.

## 1. Current code-shape evidence

The inspected frontend currently concentrates substantial code in a small number of files:

| File | Current size |
|---|---:|
| `frontend/src/App.tsx` | 442,758 bytes |
| `frontend/src/styles.css` | 226,932 bytes |
| `frontend/src/supabase.ts` | 135,417 bytes |
| `frontend/src/PublicApp.tsx` | 88,841 bytes |
| `frontend/src/DistributorCatalogueImports.tsx` | 44,255 bytes |
| `frontend/src/UniversalImportCentre.tsx` | 39,359 bytes |

The current app works through a small number of large modules. The main risk is not file size alone; it is that UI state, domain workflow, data access, authorization assumptions and presentation can become difficult to change independently.

## 2. Target frontend structure

Proposed structure (incremental target, not a request to move everything at once):

```text
frontend/src/
  app/
    bootstrap/
    routing/
    providers/
    layouts/
  features/
    public-directory/
    product-discovery/
    company-directory/
    distributor-directory/
    distributor-portal/
    admin-dashboard/
    admin-directory/
    product-matching/
    composition-management/
    catalogue-imports/
    universal-import/
    analytics/
    support/
  components/
    ui/
    forms/
    tables/
    feedback/
  data/
    client/
    auth/
    public/
    distributors/
    admin/
    products/
    imports/
    storage/
    analytics/
  domain/
    companies/
    products/
    compositions/
    distributors/
    imports/
  workers/
  styles/
  test/
```

The target is a modular monolith: one deployable frontend with clear internal boundaries. Do not introduce micro-frontends or multiple deployables for this product at its current scale.

## 3. Refactoring principles

1. **No behaviour change during extraction.** Preserve route paths, labels, workflows, validation rules, API payloads and response shapes.
2. **Keep a compatibility facade.** Initially retain `frontend/src/supabase.ts` as a barrel that re-exports the new domain modules. Existing imports continue working while code moves safely.
3. **Separate transport from domain operations.** One shared request client should own headers, session refresh, timeout, JSON parsing and error normalization. Domain modules should own the specific API calls and data contracts.
4. **Keep authorization server-side.** Frontend modules may hide unavailable controls, but all protected operations remain enforced by RLS or server-side RPC/Edge Function checks.
5. **Do not infer domain identity from fuzzy text.** Company, subsidiary, division, brand and product relationships must retain explicit IDs and reviewed links.
6. **Keep imports staged and auditable.** Parsing, candidate matching, human decisions and canonical writes remain separate steps with source-row provenance.
7. **No database DDL as part of frontend refactoring.** Migration history must be reconciled separately before schema changes.

## 4. Recommended extraction sequence

### Phase A — Establish safety net

- Confirm `npm test`, `npm run typecheck` and `npm run build` pass on the untouched baseline.
- Add tests around the shared API request helper: success, non-JSON error, expired session, refresh failure, timeout and network failure.
- Add route smoke tests for public collections, detail pages, `/admin` and `/distributor`.
- Add authorization regression tests for cross-account access and delegated-admin boundaries.

**Exit gate:** Baseline tests are reproducible and a failing test can identify a regression before refactoring.

### Phase B — Extract the data-access layer

Move functions from `supabase.ts` into domain modules in small groups:

1. `data/client`: shared request transport and session handling.
2. `data/auth`: sign-in, sign-up, recovery, session refresh and role lookup.
3. `data/public`: public search, entity detail, public statistics and distributor discovery.
4. `data/distributors`: distributor self-service, claims, service areas, profile and documents.
5. `data/admin`: admin roles, reviews, directory and support operations.
6. `data/products`: product master, ingredient, strength, composition and matching.
7. `data/imports`: legacy, distributor and universal import workflows.
8. `data/analytics` and `data/storage`: telemetry and file operations.

Keep the old `supabase.ts` exports intact until all consumers have migrated and tests pass.

### Phase C — Extract application features

Extract from `App.tsx` by existing admin navigation groups:
- Review Centre.
- Directory Management.
- Distributor Management.
- Data & Import Centre.
- Analytics & Reports.
- Platform Settings.

Extract the distributor workspace separately from admin screens. Keep shared page shell, navigation, session provider and modal/feedback primitives in the app layer.

Extract `PublicApp.tsx` into route handlers and feature pages while preserving canonical URLs and SEO metadata.

### Phase D — Design-system and CSS boundaries

- Establish design tokens for colour, spacing, typography, radius, elevation and focus states.
- Separate shared component styles from public/admin feature styles.
- Preserve the existing visual identity during extraction.
- Check mobile layouts, keyboard focus, contrast and reduced-motion behaviour.
- Avoid global selector changes that unintentionally alter unrelated screens.

### Phase E — Production hardening

- Add a route smoke-test job to GitHub Actions.
- Add a test for the production build output and required root, `/admin/`, `/distributor/` and `/app/` entry paths.
- Add dependency audit and secret scanning.
- Add a release checklist for service-worker cache versioning and rollback.
- Confirm that documentation-only commits and application commits have intentional CI behaviour.

## 5. Definition of done for each extraction

A refactoring step is complete only when:
- The previous behaviour is preserved.
- No duplicate business logic is introduced.
- Types and API response shapes remain explicit.
- `npm test`, `npm run typecheck` and `npm run build` pass.
- Public, admin and distributor route smoke tests pass where relevant.
- No migration, RLS policy, account, data or storage change was required.
- The change is isolated in a small pull request with a clear rollback path.

## 6. Work intentionally deferred

Do not begin these until their own evidence/review is complete:
- Migration ledger repair or migration replay (187 live ledger entries vs 93 repository SQL files).
- Changes to the 8 anonymous-callable or 46 authenticated-callable `SECURITY DEFINER` findings.
- Changes to storage bucket policies.
- Deployment or replacement of the postal Edge Functions; this PR synchronizes source snapshots only and does not deploy them.
- Any fuzzy company/product merge or bulk catalogue cleanup.

## Recommendation

Start with **Phase A and Phase B**. The data-access layer is the highest-leverage boundary: extracting it behind a compatibility facade reduces the coupling between the 442 KB application component and the 135 KB transport/domain module without changing the live schema or user-facing workflow.
