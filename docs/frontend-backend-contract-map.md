# Pharma Grid — Frontend / Backend Contract Map

**Source reviewed:** `frontend/src/main.tsx`, `frontend/src/PublicApp.tsx`, `frontend/src/App.tsx`, `frontend/src/supabase.ts`, `frontend/src/DistributorCatalogueImports.tsx`, `frontend/src/UniversalImportCentre.tsx`, and `.github/workflows/pharma-grid-pages.yml`.

This document records the current code-level contract surface. It is not a substitute for database grants, RLS policies or server-side authorization review.

## 1. Runtime routing

`frontend/src/main.tsx` selects the app entry:
- Public paths load `PublicApp`.
- `/admin`, `/distributor`, workspace query values and password recovery load `App`.

### Public directory routes

The public app recognises collection routes:
- `/products/`
- `/distributors/`
- `/companies/`
- `/divisions/`
- `/brands/`

It also parses entity-detail routes:
- `/product/:slug/`
- `/company/:slug/` and `/companies/:slug/`
- `/division/:slug/` and `/divisions/:slug/`
- `/brand/:slug/` and `/brands/:slug/`
- `/distributor/:slug/` and `/distributors/:slug/`
- `/composition/:slug/` and `/compositions/:slug/`
- `/city/:slug/` and `/cities/:slug/`

Public route data is loaded through the public API wrapper family in `supabase.ts`: directory search, public product search, entity detail, related products, company distributors, city distributors, product distributors, product substitutes, public location options and public directory/network statistics. Public distributor interactions also call analytics wrappers.

## 2. Admin workspace route inventory

The admin navigation currently declares these pages:

| Page key | Admin function |
|---|---|
| `home` | Dashboard |
| `reports` | Data dispute reports |
| `demand` | Search demand |
| `admin-roles` | Admin role management |
| `support` | Distributor support |
| `applications` | Distributor registrations |
| `directory-proposals` | New directory proposals |
| `all-distributors` | All distributors |
| `catalogue-imports` | Product Catalogue & Imports |
| `changes` | Distributorship reviews |
| `distributorship-directory` | Distributorship directory |
| `matches` | Product matching & duplicates |
| `directory` | Directory data |
| `directory-companies` | Companies |
| `directory-subsidiaries` | Subsidiaries |
| `directory-divisions` | Divisions |
| `directory-brands` | Brands |
| `products` | All products |
| `composition` | Composition masters |
| `universal-import` | Universal Import Centre |
| `imports` | Legacy product master import |
| `territories` | Delivery areas |
| `analytics` | Platform analytics |

The navigation groups these pages into Dashboard, Review Centre, Directory Management, Distributor Management, Data & Import Centre, Analytics & Reports and Platform Settings.

## 3. Backend wrapper domains

The shared `frontend/src/supabase.ts` module exports 174 declarations (including types and API wrappers). The principal operation families are:

### Authentication and account lifecycle
- `loadAuthSession`, `signUpWithEmail`, `signInWithEmail`, `sendPasswordRecoveryEmail`, `updateAccountPassword`, `acceptDistributorInvitation`, `signOut`.
- Admin role operations: `getMyAdminRole`, `fetchAdminRoles`, `assignAdminRole`, `removeAdminRole`.

### Public discovery
- `searchPublicDirectory`, `searchPublicProducts`, `fetchPublicDirectoryRecord`.
- `fetchPublicEntityProducts`, `fetchPublicCompanyDistributors`, `fetchPublicCityDistributors`.
- `fetchPublicProductDistributors`, `fetchPublicProductSubstitutes`, `fetchPublicLocationOptions`.
- `fetchPublicDirectoryStats`, `fetchPublicNetworkStats`, `recordSearchDemand`, `trackDistributorEvent`.

### Distributor self-service
- Registration/workspace/profile: `submitDistributorRegistration`, `fetchMyDistributorWorkspace`, `saveMyDistributorProfile`.
- Catalogue and product availability: `setMyDistributorProductAvailability`, `searchDistributorDirectory`, `searchDistributorDirectoryBatch`.
- Claims and corrections: `submitMyDistributorClaim`, `submitDirectoryEntryProposal`, `fetchMyDirectoryEntryProposals`, `withdrawMyDistributorClaim`.
- Service coverage: `lookupPostalPincode`, `addMyDistributorServiceArea`, `fetchVerifiedServiceAreaDistricts`, `addMyDistributorServiceDistrict`, `removeMyDistributorServiceArea`.
- Documents and support: `fetchMyDistributorDocuments`, `uploadMyDistributorDocument`, `createMyDistributorDocumentUrl`, `submitMyDistributorSupportRequest`, `fetchMyDistributorSupportRequests`.

### Admin directory and governance
- Company/division/brand/product data, ingredient masters, strength masters and product composition management.
- Distributor account, profile, document, service-area and coverage management.
- Directory proposal review, distributorship claim linking/review and dispute handling.
- Admin role assignment, sponsorship, support request review, dashboard and analytics.

### Product and catalogue intelligence
- Product identity and composition review: `fetchProductMatchingData`, `saveProductMatchReviews`, `reviewProductMatch`, `fetchProductEditorOptions`, `fetchProductIngredients`, `saveAdminProductIngredients`.
- Product master management: `fetchAdminProductPage`, `bulkUpdateAdminProducts`, `saveAdminProduct`, `saveProductIdentityNotes`, `saveAdminPackVariant`, `addAdminProductAlias`.
- Legacy catalogue import: `createCatalogueImportBatch`, `stageCatalogueImportRows`, `finishCatalogueImportStaging`, `processCatalogueImportChunk`, `findCatalogueProductMatches`.
- Distributor catalogue import: `createDistributorCatalogueImportSession`, `stageDistributorCatalogueImportRows`, `activateDistributorCatalogueImportSession`, `fetchDistributorCatalogueImportPage`, `saveDistributorCatalogueImportDecision`, `submitDistributorCatalogueImportSession`, `adminOverrideDistributorCatalogueImportRow`, `adminFinalizeDistributorCatalogueImportSession`, `retryDistributorCatalogueImportSession`.
- Universal import: `createUniversalImportBatch`, `saveUniversalImportMapping`, `stageUniversalImportRows`, `finishUniversalImportReview`, `setUniversalImportRowDecision`, `completeUniversalImportBatch`.

## 4. Explicit RPC and Edge Function surface

The custom client contains explicit RPC calls for role management, dispute/report handling, search demand, sponsorship, distributor registration and profile, service coverage, public product/distributor lookup, analytics, support requests, admin directory review, product matching, ingredient/composition import, legacy catalogue import, universal import and resumable distributor catalogue import.

Explicit Edge Function calls in the inspected frontend source:
- `invite-distributor`
- `send-pharma-notification`

The live Supabase project lists two additional active functions:
- `postal-location-test`
- `postal-pincode-lookup`

These postal functions are not called by the inspected frontend source: `lookupPostalPincode` reads Pharma Grid's `postal_pincode_directory` table directly through PostgREST, while `postal-location-test` is a standalone diagnostic. Their source snapshots are included in this branch under `supabase/functions/`; establish caller and deployment lineage before modifying or replacing them.

## 5. Storage contract

The frontend uses Supabase Storage HTTP endpoints for:
- Private `distributor-documents` object upload, delete and signed URL creation.
- `distributor-logos` object upload/public URL retrieval.

The bucket existence, public/private settings, object policies, size limits and MIME restrictions must be verified against the live Storage configuration. Do not infer bucket security from the frontend implementation.

## 6. Authorization contract that still needs formalization

The code-level workspaces indicate at least these principals:
- Anonymous public visitor.
- Authenticated distributor account member.
- Authenticated admin with delegated role.
- Super-admin.

The database also has distributor membership and role records. Before changing policy or RPC grants, create a matrix for each principal against each operation family. Verify both positive and negative cases, especially:
- A distributor must not access another account's profile, imports, claims or documents.
- A delegated admin must not gain super-admin-only role assignment or platform controls.
- Anonymous users must only access intentionally public discovery and analytics endpoints.
- Public profile data must not expose private contact/compliance fields or unpublished records.

## 7. Next validation tasks

1. Map each exported wrapper to the exact SQL function/table/view and its RLS/grant contract.
2. Test every public, distributor and admin route with realistic role sessions.
3. Verify storage bucket configuration and document access isolation.
4. Reconcile the two live postal Edge Functions with version-controlled source.
5. Reconcile migration files with the live migration ledger before any schema write.
6. Add automated route smoke tests and authorization regression tests to the Pages workflow.
