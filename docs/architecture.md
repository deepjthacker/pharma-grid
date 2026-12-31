# Pharma Grid — System Architecture

**Status:** Architecture baseline and implementation target  
**Repository:** `deepjthacker/pharma-grid`  
**Scope:** Pharma Grid only. KutchPharmaConnect is a separate legacy project and is not part of this architecture.

## 1. Important current-state boundary

The repository's current README describes this codebase as a **responsive frontend concept**, not a live directory. It explicitly says that sample labels are illustrative and that no KutchPharmaConnect production data, database, credentials, or user accounts are connected.

Therefore, the architecture below distinguishes:
- **Current repository baseline:** a frontend concept/prototype.
- **Target architecture:** the production system Pharma Grid should evolve into.

This document does not claim that the target services or workflows already exist. Each component must be verified against source code and deployed infrastructure before being marked implemented.

## 2. Target architecture

```mermaid
flowchart TB
  subgraph CLIENT["1 · Browser experience"]
    ENTRY["Static web entry · responsive shell"]
    PUBLIC["Public directory"]
    ADMIN["Admin workspace"]
    DIST["Distributor portal"]
    PWA["Service worker · optional PWA cache"]
    ENTRY --> PUBLIC
    ENTRY --> ADMIN
    ENTRY --> DIST
    PWA -. "client-side caching only" .-> ENTRY
  end

  subgraph APP["2 · Application and domain layer"]
    SEARCH["Search and discovery"]
    DIRECTORY["Company · division · brand · product directory"]
    NETWORK["Distributor · territory · distributorship relationships"]
    CATALOGUE["Catalogue import and product matching"]
    REVIEW["Verification · duplicate review · audit trail"]
    SEARCH --> DIRECTORY
    SEARCH --> NETWORK
    CATALOGUE --> REVIEW
  end

  subgraph INTEGRATION["3 · Backend integration boundary"]
    API["Typed data-access layer"]
    AUTHCLIENT["Authentication/session adapter"]
    API --> AUTHCLIENT
  end

  subgraph SUPABASE["4 · Supabase platform (target)"]
    DB[("PostgreSQL · RLS")]
    AUTH["Auth"]
    STORAGE["Storage"]
    EDGE["Edge Functions"]
    DB --- AUTH
    EDGE --> DB
    EDGE --> STORAGE
  end

  subgraph OPS["5 · Delivery and operations"]
    GH["GitHub · source control and CI"]
    PAGES["GitHub Pages · static hosting"]
    OBS["Operational logs · analytics · alerts"]
    GH --> PAGES
  end

  PUBLIC --> SEARCH
  ADMIN --> DIRECTORY
  ADMIN --> CATALOGUE
  DIST --> NETWORK
  DIRECTORY --> API
  NETWORK --> API
  REVIEW --> API
  API --> DB
  AUTHCLIENT --> AUTH
  CATALOGUE --> STORAGE
  EDGE --> OBS
  PAGES --> ENTRY
```

## 3. Responsibility by layer

### Browser experience
- Public directory: searchable companies, divisions, brands, products and distributor discovery.
- Admin workspace: master-data governance, imports, matching decisions, verification and audit review.
- Distributor portal: account onboarding, profile, service areas, catalogue submissions and submission status.
- Service worker: browser caching/offline shell only. It must not be represented as a backend or database integration.

### Application and domain layer
Keep business rules out of page components where practical. Domain modules should own:
- Company hierarchy and identity.
- Company/division/brand/product relationships.
- Distributor identity, service territories and distributorship evidence.
- Product composition and strength normalization.
- Import parsing, candidate matching, duplicate detection and human review.
- Publication and verification policy.

### Backend integration boundary
Use one explicit data-access boundary for database reads/writes, authentication and storage. UI components should not scatter raw database requests or duplicate authorization rules. Keep request/response types and error handling centralized.

### Supabase platform
Target responsibilities:
- PostgreSQL: canonical master data, relationships, import batches, review decisions and audit records.
- Auth: administrator and distributor identity/session.
- Row Level Security: enforce least-privilege access at the database boundary.
- Storage: uploaded source catalogues and approved supporting documents.
- Edge Functions: privileged or asynchronous workflows only where required; validate caller permissions and inputs server-side.

### Delivery and operations
- GitHub is the source of truth.
- CI should run type-check, lint, tests and production build before deployment.
- GitHub Pages serves the static frontend.
- Track deployment status, runtime errors, import failures and security-relevant events.

## 4. Core domain model

| Domain | Core records | Key rule |
|---|---|---|
| Company identity | companies, company_aliases, company_relationships | Do not merge a parent, subsidiary or successor solely because names are similar. |
| Product hierarchy | divisions, brands, products | Preserve the distinction between legal manufacturer, marketing authorization holder, division and brand. |
| Composition | ingredients, product_compositions, strengths | Normalize ingredient identity and strength independently of pack or release-form text. |
| Distributor network | distributors, distributor_profiles, service_areas | Keep distributor identity separate from public listing/contact visibility. |
| Commercial relationships | distributorships, distributorship_evidence | Model distributor ↔ company as many-to-many; allow division, territory, status, verification and source evidence at relationship level. |
| Catalogue intelligence | import_batches, import_rows, match_candidates, review_decisions | Imports must be resumable and auditable; uncertain matches require review. |
| Governance | audit_events, publication_state | Record who changed what, when, and why. |

## 5. Data-flow rules

1. A distributor submits a catalogue or distributorship claim.
2. The source file is stored with an import-batch identifier and provenance.
3. Parsing produces staged rows; it does not directly publish records.
4. Matching proposes canonical company/product candidates with confidence and reasons.
5. Ambiguous candidates enter an admin review queue. No fuzzy-only auto-merge.
6. Approved decisions write canonical relationships and preserve source evidence.
7. Public pages expose only records meeting the publication policy; contact details additionally respect the public-profile visibility setting.

## 6. Security and data-integrity requirements

- RLS is mandatory for every user-accessible table; test both allowed and denied access paths.
- Never expose service-role credentials in frontend bundles.
- Distributor users may edit only their own permitted profile and submissions.
- Admin-only master-data mutations must be checked server-side or through secure database policies.
- Keep source text and provenance separate from canonical linked IDs.
- Do not silently overwrite original import values during normalization.
- Use soft retirement/status transitions for master records; preserve audit history.
- Keep public listing, verification status and account activation as separate concepts.

## 7. Implementation sequence

1. **Inventory and baseline:** inspect the actual repository tree, build tooling, routes, data access and deployed services. Mark every diagram component as implemented, partial or planned.
2. **Domain contracts:** define canonical entities, foreign keys, relationship cardinality and RLS matrix before schema changes.
3. **Data-access boundary:** consolidate typed reads/writes and authentication handling.
4. **Workspaces:** separate public, admin and distributor route/layout boundaries while sharing domain services.
5. **Catalogue pipeline:** stage → parse → match → review → commit, with resumability and auditability.
6. **Operational readiness:** automated tests, CI gates, deployment checks, error monitoring and backup/restore validation.

## 8. Acceptance criteria

- The architecture diagram matches the real source tree and deployed services.
- Every domain relationship has explicit cardinality and ownership.
- RLS tests prove that public, distributor and admin roles cannot cross their authorization boundaries.
- Import processing is idempotent, resumable and traceable to source files.
- No ambiguous company or product match is silently merged.
- GitHub Actions passes checks before production deployment.
- Public pages show only approved/published fields and never leak private distributor data.

## 9. What this document does not do

This is an architecture baseline, not an implementation claim. It does not create database tables, alter Supabase policies, migrate KutchPharmaConnect data, or change production application behaviour. Those changes require separate source/schema inspection and staged implementation.
