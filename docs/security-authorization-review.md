# Pharma Grid — Security and Authorization Review Notes

**Review date:** 2026-12-31  
**Method:** Read-only inspection of Supabase advisor findings and selected live PostgreSQL function definitions. No grants, RLS policies, function definitions or Auth settings were changed.

## Executive summary

Supabase's advisor currently reports:
- 8 `SECURITY DEFINER` functions executable by `anon`.
- 46 `SECURITY DEFINER` functions executable by `authenticated`.
- Leaked-password protection disabled.
- 24 multiple-permissive-policy findings.

A catalog query counted 51 `SECURITY DEFINER` functions in the public schema. The linter's callable-function findings and catalog count are different measures and should not be conflated.

The existence of an anonymous-executable `SECURITY DEFINER` function is not automatically a vulnerability. Public search, public profile and telemetry functions can be intentionally available to anonymous visitors. The key requirements are narrow output, explicit input validation, fixed search paths, bounded work and no access to private rows.

## 1. Anonymous-callable functions reviewed

The following eight functions are the anonymous-callable functions reported by the advisor. Their definitions were inspected in the live database.

| Function | Observed behaviour / guard | Preliminary assessment |
|---|---|---|
| `get_public_directory_stats()` | Counts published, non-rejected companies, brands, divisions and products; counts active verified distributor records | Public aggregate endpoint; expected use |
| `get_public_distributor_profile(uuid)` | Requires approved account and enabled public listing; includes only approved service areas and active verified distributorships | Public profile endpoint with publication gates |
| `get_public_location_options()` | Uses unambiguous postal PIN mappings and verified distributorship locations | Public reference-data endpoint |
| `get_public_product_distributors(uuid[])` | Reads the public product-distributor listing view; rejects requests containing more than 100 product IDs | Public listing endpoint; bounded input |
| `list_active_sponsored_distributors()` | Requires active sponsorship, approved account, public listing enabled and approved service coverage | Public sponsorship labels/IDs endpoint |
| `record_public_distributor_analytics(uuid,text,uuid)` | Whitelists event names; requires approved public profile; checks product/account relationship; deduplicates rapid repeats and caps event volume | Anonymous telemetry write with guardrails |
| `record_search_demand(text,text,int,int)` | Whitelists search types; caps term length and numeric values; deduplicates repeated terms and caps global write volume | Anonymous telemetry write with guardrails |
| `search_public_distributors(text,int)` | Returns approved public-listed accounts; caps result limit to 1–200; supports name/location/PIN search | Public discovery endpoint |

The inspected definitions set explicit search paths. Public profile/search functions filter on approval and public-listing flags. This is a positive design signal, but it does not replace testing the underlying views, column grants and RLS policies.

## 2. Admin role enforcement pattern

The private helper `private.has_admin_role(text[])` was inspected. It is a `SECURITY DEFINER` SQL function with a fixed `pg_catalog, public` search path. It checks `public.user_roles` against the current `auth.uid()` and a caller-supplied allowlist of roles.

A database privilege check found that `anon` and `authenticated` currently have `USAGE` on the `private` schema and `EXECUTE` on `private.has_admin_role`, `private.is_account_member`, `private.is_admin` and `private.product_is_excluded`. The latter three helpers check the current user's account membership/admin role or return whether a supplied account/product pair is excluded. The database connection did not expose the PostgREST `db_schemas` configuration, so direct RPC reachability through the Data API is **not established**. If `private` is included in the exposed API schemas, these helpers may be directly callable; `product_is_excluded` in particular could disclose boolean exclusion metadata for caller-supplied IDs.

Do not blindly revoke these grants: RLS policies and privileged functions may depend on the helper execute privileges. First verify the project's exposed-schema configuration and inspect dependencies. Prefer keeping `private` out of PostgREST's exposed schemas while preserving only the execute grants required by RLS/policy evaluation.

Eight privileged functions that do not directly reference `auth.uid()` in their own body were inspected:
- `admin_assign_user_role`
- `admin_remove_user_role`
- `admin_list_user_roles`
- `admin_list_directory_disputes`
- `admin_list_distributor_sponsorships`
- `admin_list_distributor_support_requests`
- `admin_review_distributor_support_request`
- `admin_search_demand_summary`

These functions delegate authorization to `private.has_admin_role` with explicit role allowlists. Role assignment and removal are restricted to the admin role; review, support and analytics functions use narrower role sets. This explains why absence of a literal `auth.uid()` check in those function bodies is not, by itself, evidence of missing authorization.

This was a targeted sample, not a full review of all 46 authenticated-callable functions.

## 3. Priority follow-up checks

### P0 — Verify effective grants and schema exposure
- Confirm whether the `private` schema is excluded from the PostgREST exposed-schema list. Database-level checks show `USAGE` and helper-function `EXECUTE` grants exist for `anon` and `authenticated`; direct API reachability is not yet verified.
- If `private` is exposed, remove it from the exposed schema list or apply a carefully dependency-checked grant change. Preserve helper execution needed by RLS policies.
- Confirm only intended roles can execute each privileged public RPC.
- Review every `SECURITY DEFINER` function for fixed search path and fully qualified object references.

### P0 — Test negative authorization paths
Use separate test identities for:
- Anonymous visitor.
- Distributor account A owner/member.
- Distributor account B owner/member.
- Delegated review/data/distributor/analytics administrator.
- Super-admin.

Verify that account A cannot read or modify account B's profile, documents, imports, service areas, claims or support requests. Verify delegated admins cannot perform super-admin-only role assignment or sponsorship controls.

### P1 — Review multiple permissive RLS policies
The advisor reports 24 cases. For each table/action, compare the effective OR-combined policy logic and confirm the result is intentional. Do not remove policies merely to silence the linter; multiple policies may represent separate admin and member access paths.

### P1 — Enable leaked-password protection
Leaked-password protection is currently disabled. Enable it after confirming the Auth configuration and user sign-in/reset experience. This is an Auth security setting; no change was made in this review.

### P1 — Verify storage isolation
The frontend uses:
- Private `distributor-documents` for compliance documents and signed URLs.
- `distributor-logos` for distributor logos and public image URLs.

Verify bucket visibility, MIME/size limits, path conventions and object policies. A distributor must not be able to read, replace or delete another distributor's private documents.

## 4. Browser session and PWA caching

The custom frontend auth client persists the complete Supabase session, including access and refresh tokens, in browser `localStorage` under the Pharma Grid session key. This is a common SPA pattern, but it means an exploitable same-origin cross-site scripting (XSS) flaw could expose a reusable refresh token. Treat this as a material browser threat-model item:
- Keep user-generated content escaped and avoid unsafe HTML injection.
- Add a restrictive Content Security Policy compatible with the Vite app and required Supabase endpoints.
- Review dependencies and add automated dependency/security checks.
- Keep tokens out of logs, URLs, analytics payloads and error messages.
- Consider a backend-for-frontend with HttpOnly, Secure, SameSite cookies if the platform later adds a trusted server runtime; GitHub Pages alone cannot issue secure HttpOnly session cookies.

The service worker in `frontend/public/sw.js` caches same-origin navigation responses and `/assets/` resources. It explicitly bypasses non-GET requests and cross-origin requests, so Supabase Auth, PostgREST, Edge Function and Storage calls are not cached by this service worker. Continue testing cache invalidation and stale-shell behaviour on releases.

## 5. Important interpretation

- Advisor warnings are risk signals, not proof of exploitation.
- Public anonymous RPCs can be appropriate when intentionally designed as public endpoints.
- A fixed search path is necessary but not sufficient; output scope and authorization still matter.
- Frontend route guards are not authorization. Database RLS and server-side checks are authoritative.
- No security setting, grant, RLS policy, database function, storage bucket or user account was modified in this review.
