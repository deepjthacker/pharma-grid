# Catalogue background processing and validation

## Processing
The administrator queues eligible, unresearched rows from an import session. The default limit is 25 rows for a pilot and can be increased to 25,000. A scheduled worker claims one row per invocation. The database retains the queue and leases, so closing the browser does not stop the worker. The administrator can pause new claims, resume or retry failed rows. In-flight work may finish after a pause. A lease expires after 15 minutes and a row gets up to three attempts with backoff.

A saved result is associated with its job. If a worker stops after saving, the next attempt recovers that result. A provider request may still be repeated after interruption before saving, so exactly-once billing is not guaranteed. Research remains evidence for administrator review and does not publish or link products.

## Staging rollout
1. Apply the draft PR migrations in order to a staging project, including the research-history and queue migrations.
2. Deploy the catalogue research and worker functions to staging and confirm the existing provider configuration.
3. Configure the scheduled worker invocation using the deployment environment's project URL and worker service identity. The optional `supabase/operations/catalogue_research_schedule.sql` expects the named Vault entries `catalogue_project_url` and `catalogue_worker_token`, plus Cron and network extensions. Run it only in the intended staging project. It schedules one invocation per minute.
4. Queue a small test session. Close the browser, reopen it, and check progress. Exercise pause, resume, failed attempts, expired leases and recovery of a saved result.
5. Measure time and spend before increasing concurrency or schedule frequency. At one row per minute, 25,000 rows require at least about 17.4 days. Provider latency, retries and service limits can extend this. Overlapping invocations may process different leases.

The schedule is not activated by the migration. No live deployment or database changes are included in this PR.

## Model usage and estimates
Successful saved research records include model, token counts, cached-input tokens, elapsed milliseconds and an optional USD estimate. Configure `CATALOGUE_MODEL_PRICING_JSON` for the model in use with rates per million tokens, for example `{"model-name":{"input":1,"cachedInput":0.5,"output":2}}`. These example rates are illustrative only. Use the current provider rates. Missing or invalid rates yield an unknown estimate. Cached input uses the input rate when a cached rate is omitted.

The progress total covers saved, priced rows only. Failed or repeated provider calls, search, hosting and taxes are excluded. Compare estimates against provider billing before forecasting full-catalogue spend.

## Supplier PDF validation
In the administrator catalogue research panel, select the original supplier PDF and an independently reviewed JSON array. Each row uses `product_name`, `company_name`, `pack_size`, `source_page` and `source_column` where applicable. Leave genuinely absent values blank. The browser runs the actual PDF extraction and OCR path and reports exact row precision and recall, including duplicate handling. Export the comparison as JSONL for further inspection. For bulk-stock layouts, source columns or pages may be absent and should be labelled consistently.

Use representative text PDFs, scanned pages, two-column layouts and company directories. Company directories are outside the product-row comparison and should be checked in the company importer. Record the PDF version and reviewed page range separately. The full PDF is compared, so labels must cover the same scope.

## Research accuracy
Create a JSONL file of independently labelled records, one object per line. Each record contains `expected` and `actual` objects with `match_status` and, for exact matches, `matched_canonical_id`. Optional identity fields are compared after case and whitespace normalization. Include `usage_metrics` in the actual object when available. Missing predictions count against recall. An exact prediction with the wrong canonical ID counts as both a false positive and a missed expected match.

From the frontend directory run:
```
node scripts/evaluate-catalogue.mjs research research-labelled.jsonl
node scripts/evaluate-catalogue.mjs extraction catalogue-extraction-evaluation.jsonl
```

Report exact-match precision and recall, status confusion, per-field accuracy, sample size and pricing coverage. Include hard negatives and unresolved cases. Independent labels are required for accuracy claims. A staged template CSV cannot establish PDF or AI accuracy.

## Observed baseline
A read-only project query found 6,541 staged rows in a template CSV, with no company, pack or composition values populated. It is useful for a workload baseline only. The original Aakash and Medident PDF bytes were not available for end-to-end execution in this work. No measured supplier-PDF or AI accuracy is claimed.
