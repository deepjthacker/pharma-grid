# Pharma Grid

**Connecting India's Pharmaceutical Distribution Network.**

Pharma Grid is a React + TypeScript web application for pharmaceutical product discovery, company/division/brand relationships and distributor discovery. The production frontend is built with Vite and deployed to GitHub Pages at **https://pharmagrid.online/**.

## Current application architecture

- **Frontend:** React 18, TypeScript and Vite in `frontend/`.
- **Public experience:** `frontend/src/PublicApp.tsx`.
- **Admin and distributor workspaces:** `frontend/src/App.tsx`.
- **Data/auth integration:** `frontend/src/supabase.ts`, using the Pharma Grid Supabase project through Auth, PostgREST, Edge Functions and Storage HTTP endpoints.
- **Backend:** Supabase PostgreSQL, Row Level Security, Auth, Storage and Edge Functions.
- **Deployment:** `.github/workflows/pharma-grid-pages.yml` builds, tests and deploys the frontend to GitHub Pages.
- **PWA:** service worker and web manifest under `frontend/public/`.

## Local development

Requirements: Node.js 22 or a compatible current LTS release and npm.

```bash
cd frontend
npm install
npm run dev
```

## Validation and production build

Run from the `frontend/` directory:

```bash
npm test
npm run typecheck
npm run build
```

The GitHub Actions workflow runs the product-matching tests and production build before deploying. Do not deploy manually over the production site without checking the workflow and current main branch.

## Architecture documentation

- [Architecture baseline](docs/architecture.md)
- [Verified current-state audit](docs/current-state-audit.md)
- [Frontend/backend contract map](docs/frontend-backend-contract-map.md)
- [Live database domain model](docs/database-domain-model.md)
- [Security and authorization review](docs/security-authorization-review.md)
- [Edge Function source provenance](supabase/functions/README.md)
- [Architecture diagram](docs/pharma-grid-architecture.svg)
- [Verified current architecture diagram](docs/pharma-grid-current-architecture.svg)
- [Frontend refactoring roadmap](docs/architecture-refactoring-roadmap.md)
- [Data-access module map](docs/data-access-module-map.md)
- [Migration reconciliation](docs/migration-reconciliation.md)
- [GitHub/Supabase migration reconciliation](docs/migration-reconciliation.md)

## Data integrity and security boundaries

- Company, subsidiary, division, brand, product and distributor identities must remain distinct where their legal or commercial roles differ.
- Similar names are candidates for review, not permission to merge records automatically.
- Preserve original source values and provenance during imports and matching.
- Public browser code may use only a publishable/anonymous Supabase key. Never expose service-role credentials or privileged secrets in frontend code.
- Enforce authorization through database RLS and server-side function checks; hiding a frontend control is not authorization.
- Do not run destructive schema, migration-history, import or data-cleanup operations without a verified backup and explicit review.

## Project separation

Pharma Grid uses its own Supabase project. **KutchPharmaConnect is a separate legacy project.** Do not connect its credentials or production database to Pharma Grid, and do not import its data without explicit review and approval.

## Deployment

The GitHub Actions workflow deploys the application to GitHub Pages using the custom domain in `CNAME`. Changes to `frontend/**` and the workflow's listed site assets trigger the production workflow on `main`.
