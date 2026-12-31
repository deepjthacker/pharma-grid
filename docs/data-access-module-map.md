# Pharma Grid data-access module map

**Status:** design and extraction map; no source-code movement in this document-only step.  
**Source inspected:** `frontend/src/supabase.ts` on `docs/architecture-current-state-audit`.

## Why this boundary comes first

The current `supabase.ts` is approximately 135 KB and 1,602 lines. It combines:
- Supabase Auth HTTP calls and browser session persistence;
- a custom PostgREST request helper;
- Storage and Edge Function requests;
- public discovery queries;
- distributor portal and distributor admin workflows;
- product, ingredient, composition and pack-variant operations;
- legacy, distributor and universal import workflows;
- analytics and support operations.

The file has no module imports of its own, which means the current operations are implemented in one module rather than composed from domain modules. A large number of components import directly from this file. A safe extraction should therefore preserve the existing import path as a compatibility facade until consumers are moved incrementally.

## Target module map

| Target module | Existing functions/types to move | Main consumers |
|---|---|---|
| `data/client` | URL/key configuration, session serialization, `toSession`, `authRequest`, `apiRequest`, request/error handling | All data modules |
| `data/auth` | `AuthUser`, `AuthSession`, `loadAuthSession`, sign-up/sign-in/recovery/password update/sign-out | App shell, public auth entry points |
| `data/admin/roles` | Admin role lookup, list/assign/remove roles | Admin settings |
| `data/admin/reviews` | Directory disputes, admin queue, product-match review, distributor claim review and directory proposal review | Review Centre |
| `data/admin/distributors` | Admin distributor listing, 360 view, create/update/delete, document review, profile and invitation operations | Distributor Management |
| `data/distributors/workspace` | Registration, workspace, profile, product availability, claims, service areas, documents, support requests | Distributor portal |
| `data/distributors/catalogue` | Distributor catalogue sessions, upload/download, row staging, paging, decisions, pause/resume, submission and admin override | Product Catalogue & Imports |
| `data/public/directory` | Public record lookup, public search, entity products, company distributors, city distributors, public location options and public stats | PublicApp |
| `data/products/catalogue` | Product page/search, product editor, pack variants, aliases and product identity notes | Directory Management |
| `data/products/composition` | Ingredient masters, strength options, product ingredient rows, composition preview/import and substitutes | Composition Management |
| `data/imports/legacy-catalogue` | Admin catalogue import batch/staging/chunk operations and match candidates | Legacy product master import |
| `data/imports/universal` | Universal import profile, batch, mapping, staging, review, row decisions and completion | Universal Import Centre |
| `data/analytics` | Distributor events, search demand, dashboard summary, sponsorship and public network statistics | Analytics and public metrics |
| `data/storage` | Distributor document/logo and catalogue file upload, download and signed URL operations | Distributor portal and admin |

This is a first-pass ownership map based on exported function names and current source ordering. Before moving a function, inspect its callers and any private helper dependencies. A function should have one owning module; avoid duplicate implementations.

## Non-negotiable compatibility contract

1. Keep `frontend/src/supabase.ts` as a barrel during the migration:
   - re-export the existing public types and functions from their new modules;
   - do not change consumer import paths in the first extraction;
   - do not rename public functions or alter argument/return shapes.
2. Keep the existing AuthSession representation and current session storage key initially. A session-storage redesign is a separate security change requiring explicit testing and rollout.
3. Preserve current PostgREST endpoint paths, RPC names, payload keys, `Prefer` headers and response parsing.
4. Preserve current Storage bucket names, object paths, signed URL lifetime and Edge Function names.
5. Do not move authorization decisions into the browser. Database RLS and server-side RPC/Edge Function checks remain authoritative.
6. Keep source-row provenance and staged import/review/commit boundaries unchanged.
7. Do not change database schema, migration history, RLS, grants, data, or Edge Functions as part of this frontend extraction.

## Transport-layer risks to test before extraction

The current transport helpers are small but security- and reliability-sensitive:
- `apiRequest` refreshes an expired session through `loadAuthSession`; concurrent requests may independently attempt refresh.
- Auth, REST, Storage and Edge Function calls each implement some response parsing/error handling separately.
- Requests do not show a shared timeout or cancellation policy in the inspected helper.
- Error extraction differs between Auth, REST, Storage and Edge Function requests.
- Session state is persisted in browser `localStorage`; this is an existing architectural choice, not a claim of an observed exploit.

Do not “clean up” these behaviours while moving files. First add tests that capture existing behaviour. Improvements such as single-flight token refresh, AbortSignal support, consistent typed errors, or a different session-storage model should be separate, reviewed changes.

## Recommended extraction order

1. **Baseline:** run the existing test, typecheck and production build commands; record exact results.
2. **Transport tests:** add focused tests for response parsing, HTTP failures, refresh success/failure, network rejection and expiry boundary. Introduce an injectable fetch seam only if it can be done without changing runtime behaviour.
3. **Auth extraction:** move types/session/Auth functions and retain the facade exports.
4. **Public read modules:** extract public directory and public product reads. These are lower-risk than write-heavy admin workflows.
5. **Distributor workspace:** extract portal profile, claims, service area, support and document operations.
6. **Admin workflows:** extract review, directory, product and distributor admin functions.
7. **Imports:** extract legacy, universal and distributor catalogue workflows last; these have the most complex staged state and retry behaviour.
8. **Consumer migration:** update imports feature by feature only after facade-backed tests and builds pass.

## Validation for every extraction PR

Run from `frontend/`:
```bash
npm test
npm run typecheck
npm run build
```

Also verify:
- public search and detail routes;
- admin sign-in, role gating and representative review actions;
- distributor sign-in, profile and service-area operations;
- import staging, saved decisions, pause/resume and completion;
- no unintended database writes during read-only tests;
- no changes to API request paths or payload contracts.

## Explicitly out of scope

- Replacing the custom HTTP client with `@supabase/supabase-js`;
- changing authentication/session storage;
- changing RLS or grants;
- rewriting import matching or composition rules;
- applying/replaying database migrations;
- deploying Edge Functions;
- changing the GitHub Pages deployment model.

These are separate architecture decisions. The first goal is to make the existing system modular without changing its behaviour.
