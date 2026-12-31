# Pharma Grid Frontend

This folder contains the production React + TypeScript application built with Vite.

## Application structure

- `src/main.tsx` — application entry point; selects the public app or workspace app based on route/workspace context and registers the service worker.
- `src/PublicApp.tsx` — public product, company, division, brand and distributor discovery experience.
- `src/App.tsx` — admin and distributor workspace application.
- `src/supabase.ts` — shared browser-side integration with the dedicated Pharma Grid Supabase project (Auth, PostgREST, RPC, Edge Functions and Storage).
- `src/DistributorCatalogueImports.tsx` — distributor catalogue import workflow.
- `src/UniversalImportCentre.tsx` — universal import workflow.
- `src/productMatching.mjs` and tests — product identity matching rules.
- `public/sw.js` and `public/manifest.webmanifest` — PWA service worker and manifest.

## Technology

- React 18 and React DOM
- TypeScript
- Vite
- Lucide React
- PDF.js and fflate for catalogue file processing
- Supabase PostgreSQL/Auth/Storage/Edge Functions through the project's REST integration

## Local development

Requirements: Node.js 22 or a compatible current LTS release.

```bash
npm install
npm run dev
```

## Validation

```bash
npm test
npm run typecheck
npm run build
```

## Production deployment

The GitHub Actions workflow at `../.github/workflows/pharma-grid-pages.yml` installs dependencies, runs tests, performs a TypeScript/Vite production build, assembles the GitHub Pages artifact and deploys it. The production site uses the domain-root base path.

## Security

- The browser may contain a publishable/anonymous project key; it must never contain a Supabase service-role key or other privileged secret.
- Database access must remain protected by RLS and server-side authorization checks.
- Admin-only operations must validate the caller's role in the database or Edge Function. Client-side route guards are not sufficient.
- Never log access tokens, passwords, private document URLs or other sensitive account data.

## Project boundary

This frontend connects only to the dedicated Pharma Grid Supabase project. Do not connect KutchPharmaConnect credentials or its production database.
