# Migration history reconciliation

**Scope:** read-only comparison of the repository migration directory and the live Supabase migration ledger for project `pharma-grid` (`kbpxncgwevpyynyfqaxo`).

**Checked:** 31 December 2026  
**Repository ref:** `docs/architecture-current-state-audit`  
**Live project status:** `ACTIVE_HEALTHY` (PostgreSQL 17)

## Executive result

| Source | Count |
|---|---:|
| SQL migration files in `supabase/migrations` on the inspected repository branch | 93 |
| Migration records in the live Supabase ledger | 187 |
| Repository files whose migration name matches a live ledger name | 84 |
| Repository files with no same-name live ledger record | 9 |
| Live ledger records with no same-name repository file | 103 |

A matching migration name is a **history/name match**, not proof that the SQL file contents are byte-for-byte identical to the SQL originally applied. The ledger exposes the applied version and name, not the historical SQL body.

The earlier rough comparison should therefore not be interpreted as “103 missing migrations to replay.” The correct conclusion is that the checked-out repository does not contain source files for 103 named entries in the live ledger, while nine repository files have no same-name live ledger entry.

## Matching method and limitations

1. Enumerated `.sql` files in `supabase/migrations` on the audit branch.
2. Retrieved the live migration ledger with the Supabase migration-list operation.
3. Compared the filename suffix after the leading numeric timestamp with the ledger `name`.
4. Counted timestamp differences separately from name matches.

The comparison does **not** establish:
- whether a differently named migration performs equivalent SQL;
- whether a repository-only migration's effects were applied under another migration name;
- whether a live-only migration was authored in another repository, applied manually, or later removed from Git;
- whether the live schema has drifted from the intended schema.

To prove functional equivalence, the original SQL bodies (or an authoritative historical source) are required. The live ledger alone cannot supply them.

## Repository-only names (9)

These files exist in the inspected repository branch but have no same-name entry in the live ledger:

| Repository migration file | Initial assessment |
|---|---|
| `20261215120000_match_substitutes_by_composition_and_strength.sql` | Possible overlap with earlier live substitute/composition migrations. Inspect the function definition and current live function before deciding whether this is unapplied or superseded. |
| `20261215140000_public_directory_stats.sql` | Possible overlap with live public directory statistics RPC work. Verify function signature and definition before classifying. |
| `20261218013000_distributor_support_request_workflow.sql` | Live ledger contains `add_distributor_support_request_workflow` under a different version. Likely timestamp/name-source mismatch; compare SQL effects before treating as equivalent. |
| `20261218020000_distributor_district_service_coverage.sql` | Live ledger contains multiple district-coverage migrations. Likely broader/renamed lineage; requires SQL-level mapping. |
| `20261218064200_enforce_audited_distributor_account_review.sql` | Possible overlap with live `require_audited_distributor_verification_override`. Do not assume equivalence. |
| `20261218064300_optimize_distributor_service_area_member_rls.sql` | No same-name live ledger entry. Needs direct policy/index/plan comparison. |
| `20261218133000_refine_catalogue_import_review_filters.sql` | No same-name live ledger entry. Inspect current import-review query and later migration history for supersession. |
| `20261219055500_optimize_public_medicine_search.sql` | Possible overlap with earlier public medicine search optimization migrations. Needs SQL-level comparison. |
| `20261221211000_persist_company_operating_roles.sql` | No same-name live ledger entry; this is later than the newest live ledger version returned by the check. Treat as **not recorded as applied** until verified in the live schema. |

## Read-only schema probes against the nine repository-only files

A follow-up read-only catalog check provides additional evidence, but it does not prove that the historical SQL bodies are identical:

| Repository-only migration | Live database observation | Classification |
|---|---|---|
| `match_substitutes_by_composition_and_strength` | `public.find_product_substitutes(uuid, integer)` exists; the live ledger also contains earlier composition/substitute migrations. | Effect appears present. Compare the live function definition with the file before deciding whether this file is redundant or a later refinement. |
| `public_directory_stats` | `public.get_public_directory_stats()` exists. | Effect appears present. Compare its live definition and grants before classifying. |
| `distributor_support_request_workflow` | `public.distributor_support_requests`, `admin_list_distributor_support_requests` and `admin_review_distributor_support_request` exist. The live ledger has an `add_distributor_support_request_workflow` entry with a different name/version. | Strong evidence of a renamed/timestamp-different applied counterpart; still compare SQL definitions and policies. |
| `distributor_district_service_coverage` | `public.distributor_service_areas` exists and the live ledger contains several district-coverage changes. | Broad effect exists; inspect columns, constraints, policies and triggers to map the exact migration lineage. |
| `enforce_audited_distributor_account_review` | Two live overloads of `public.admin_review_distributor_account` exist, including one with an independent-verification override argument. | Strong evidence of a later/equivalent live implementation; compare the function body and grants. |
| `optimize_distributor_service_area_member_rls` | The relation exists, but relation existence alone does not validate policy/index equivalence. | Unresolved. Compare live policies and indexes with the migration SQL. |
| `refine_catalogue_import_review_filters` | No equivalence established by the initial catalog probe. | Unresolved. Inspect its target objects and compare current columns/functions/indexes. |
| `optimize_public_medicine_search` | `public.search_public_medicines(text, integer, integer)` exists and the live ledger has multiple earlier public-search optimization entries. | Effect appears present; compare the function definition and indexes before classifying. |
| `persist_company_operating_roles` | No `public.companies.company_type` column, no `universal_import_company_operating_role` trigger and no `private.apply_imported_company_operating_role()` function were found. | **Not present in the inspected live schema.** Do not apply automatically; review the intended company-role model and migration's trigger/security implications first. |

The catalog probes are current-state observations. They do not reveal the original migration SQL body, and absence from the catalog does not rule out an alternative implementation.

## Live-only names (103)

The following ledger records have no same-name SQL file in the inspected repository branch. This is a source-history gap, not a list of changes to replay.

- `20261208055604_product_identity_matching_foundation`
- `20261208060640_product_match_review_actions`
- `20261208060655_secure_product_match_review_rpc`
- `20261208060812_allow_distinct_product_match_reviews`
- `20261210044324_add_admin_product_pack_variants`
- `20261210045950_admin_catalogue_bulk_import`
- `20261210050236_conservative_catalogue_name_matching`
- `20261211042250_catalogue_review_matching`
- `20261211042423_index_catalogue_match_candidates`
- `20261211042557_catalogue_company_match_review`
- `20261211042613_honor_company_match_during_catalogue_import`
- `20261211042721_add_catalogue_import_identity_columns`
- `20261211042724_stage_catalogue_identity_fields`
- `20261211042726_process_catalogue_identity_fields`
- `20261211042736_compare_catalogue_composition_and_release`
- `20261211042934_compare_catalogue_generic_identity`
- `20261211043004_fix_catalogue_match_generic_candidate_field`
- `20261211043213_deduplicate_catalogue_by_full_product_identity`
- `20261211043244_attach_pack_variants_to_existing_catalogue_matches`
- `20261211043247_preserve_new_pack_sizes_on_duplicate_product`
- `20261211043325_include_existing_pack_variants_in_catalogue_matches`
- `20261211043606_defer_matched_pack_writes_until_import_confirmation`
- `20261211043608_process_matched_pack_variants_on_confirmation`
- `20261211043723_match_company_names_across_spacing_variants`
- `20261211063033_add_exact_composition_product_substitutes`
- `20261211063350_match_compositions_independent_of_ingredient_order`
- `20261211071851_increase_catalogue_import_chunk_timeout`
- `20261211100312_structured_composition_management`
- `20261211100438_tighten_exact_composition_matching`
- `20261211100551_include_product_variant_in_substitute_identity`
- `20261211100636_refine_composition_rls_policies`
- `20261211100640_restore_public_verified_composition_reads`
- `20261212105011_ingredient_strength_master_option_two`
- `20261212121021_preserve_distributor_history_on_account_delete`
- `20261212124117_add_company_official_directory_details`
- `20261212124301_add_city_to_distributorship_claims`
- `20261212124532_allow_admin_to_create_coverage_claims`
- `20261213074917_email_delivery_events`
- `20261213104956_distributor_portal_self_service_foundation`
- `20261213105050_require_reapproval_for_legal_profile_changes`
- `20261213105306_publish_approved_product_distributor_directory`
- `20261213105743_add_admin_distributor_profile_rpc`
- `20261213105854_enable_distributor_declared_service_areas_and_tighten_events`
- `20261213110026_avoid_duplicate_service_area_public_policy`
- `20261213110052_allow_admin_to_clear_optional_distributor_fields`
- `20261213110322_allow_distributors_to_remove_rejected_claims`
- `20261213110429_audit_admin_distributor_status_edits`
- `20261213110445_handle_suspended_distributor_admin_status`
- `20261213110516_store_service_area_pin_lookup_details`
- `20261213110533_allow_india_post_validated_service_area_pins`
- `20261213111754_add_distributor_directory_entry_proposals`
- `20261213115714_lock_admin_role_management_to_existing_super_admin`
- `20261213115900_add_directory_disputes_demand_analytics_and_sponsorship`
- `20261213115940_add_super_admin_role_assignment_controls`
- `20261213120231_allow_data_manager_to_review_data_reports`
- `20261213120239_add_super_admin_sponsorship_listing`
- `20261213120348_expose_active_sponsored_distributor_labels`
- `20261213120529_scope_delegated_admin_report_access`
- `20261213120549_refine_no_distributor_search_metric`
- `20261213122031_add_private_distributor_document_vault`
- `20261213122200_add_admin_distributor_communication_history`
- `20261213122257_audit_distributor_profile_edits`
- `20261214054914_distributor_product_catalogue_selections`
- `20261214130751_admin_verification_security_and_sponsorship_hardening`
- `20261214130933_service_area_review_refresh_verified_location_names`
- `20261214131007_public_distributor_view_security_invoker_and_eligible_sponsorship`
- `20261214131035_secure_invoker_public_directory_column_scoped_grants`
- `20261214131109_require_approved_service_area_for_public_distributor_listing`
- `20261214133817_public_product_discovery_without_delivery_area_gate`
- `20261214134642_public_directory_includes_unverified_distributor_profiles`
- `20261214135225_expand_public_directory_profiles_and_descriptions`
- `20261214143350_add_public_medicine_search_across_product_company_brand_composition`
- `20261214143522_index_and_refine_public_medicine_search`
- `20261214144056_public_directory_publish_all_non_rejected_records`
- `20261215050854_secure_public_medicine_search_visibility`
- `20261215050954_use_invoker_for_public_medicine_search`
- `20261215061336_grant_public_read_access_to_location_reference_tables`
- `20261215062848_add_distributor_import_staging`
- `20261215104949_allow_shared_distributor_mobile_numbers`
- `20261215111958_create_distributorship_directory`
- `20261216135329_search_public_medicines_ignore_punctuation_spacing`
- `20261217061837_create_postal_pincode_directory`
- `20261217063803_distributor_product_catalogue_admin_upload`
- `20261217065445_admin_add_distributor_service_area_by_pincode`
- `20261217065453_fix_admin_add_distributor_service_area_mapping_count`
- `20261217065843_district_wide_distributor_service_area_coverage`
- `20261217070311_backfill_existing_distributor_district_coverage`
- `20261217070403_automatic_district_coverage_on_distributor_approval`
- `20261217070512_resolve_any_verified_district_on_service_area_approval`
- `20261217071133_product_first_distributor_catalogue_matching`
- `20261217071148_batch_product_first_catalogue_matching`
- `20261217071327_fix_catalogue_product_search_token_normalization`
- `20261217071420_preserve_catalogue_source_names_and_master_company`
- `20261217073850_admin_submit_distributor_catalogue_proposals`
- `20261217073941_validate_catalogue_product_proposal_company_link`
- `20261218052909_add_distributor_support_request_workflow`
- `20261218110002_conditional_distributor_document_approval`
- `20261218110122_fix_distributor_service_area_upsert_key`
- `20261218110146_keep_business_pin_separate_from_district_coverage`
- `20261218110201_upsert_district_only_service_area_on_approval`
- `20261218110219_match_existing_district_coverage_unique_index`
- `20261218110326_fix_postal_validation_trigger_table_branching`
- `20261221113440_increase_distributor_catalogue_import_limit_to_25k`

## Recommended reconciliation actions

1. **Freeze replay:** do not run `db push`, `apply_migration`, migration replay, or hand-written DDL to make counts align.
2. **Recover authoritative history:** locate the original SQL sources for the 103 live-only entries in the development history, previous branches, PR commits, CI artifacts, or an approved backup. Do not synthesize SQL from migration names.
3. **Resolve the nine repository-only files:** compare each file's SQL effects against the live schema and functions. Classify each as applied under another name, superseded, intentionally abandoned, or genuinely unapplied.
4. **Handle the latest repository-only migration separately:** inspect `persist_company_operating_roles` against the live schema and frontend usage. Do not apply it merely because it is absent from the ledger.
5. **Create a canonical baseline only after review:** if original SQL cannot be recovered, document a schema baseline and a new forward-only migration strategy. Preserve the existing live ledger; do not rewrite history.
6. **Add CI guardrails:** future migrations should be committed with the schema change, named once, and checked against the live migration ledger before deployment.

## Architecture implications

The migration history gap is a repository provenance problem and a deployment-risk issue. It does not by itself prove that the live database is incorrect. The application architecture work can continue independently, but database refactoring should wait until the affected schema/function history is traceable.

No production SQL, data, schema, grants, RLS policies, Edge Functions, or deployment settings were changed during this reconciliation.
