# Pharma Grid AI Catalogue Research Engine

## Scope
The `catalogue-ai-research` Supabase Edge Function performs administrator-only external web research and structured pharmaceutical entity resolution. It does not write to the product master, company directory, distributor catalogue, or approval tables.

The Admin Product Catalogue & Imports workspace contains both a single-product research workbench and a full-catalogue research runner. The runner walks the active import session in pages of up to 200 rows and the page-level action processes every eligible row on the currently loaded page, retrieves up to 60 published master candidates by OR-matching normalized product-name tokens for each row; broad retrieval is followed by deterministic identity gates and administrator review; ranks the retrieved set by exact product-name match, token overlap and exact source-company alignment before sending the best 12 candidates to AI, and submits each row for external research. The response includes a proposed resolution, field-level evidence, source URLs, retrieval timestamp, and explicit mismatch reasons.

## Required server-side secrets
Configure these as Supabase Edge Function secrets for project `kbpxncgwevpyynyfqaxo`:

- `OPENAI_API_KEY` — OpenAI API key for structured resolution.
- `SEARXNG_URL` — optional URL for a self-hosted SearXNG `/search` endpoint. If omitted, the engine uses DuckDuckGo's public HTML search endpoints without a search API key. `BRAVE_SEARCH_API_KEY` is optional and used only as a fallback if configured.
- `CATALOGUE_RESEARCH_MODEL` — optional model override; defaults to `gpt-4.1-mini`.

Supabase-provided `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are used for JWT verification and administrator-role checks. Never put provider keys in frontend source, GitHub commits, or browser storage.

## Deployment
The code is committed to the draft PR branch under `supabase/functions/catalogue-ai-research/`. It is intentionally not deployed by this change. After review and secret configuration, deploy the function with JWT verification enabled.

## Safety behaviour
- Only users with `user_roles.role = admin` can invoke research.
- Search results and retrieved web pages are treated as untrusted evidence.
- Search sources and fetched page text are passed to the model; evidence URLs are filtered to URLs actually returned by search.
- Exact product and company matches must cite at least two independent registrable domains, include at least one successfully fetched source, and support at least two field-evidence entries. Multiple pages or subdomains of the same organization count as one source domain.
- The response includes an `evidence_quality` summary with independent-domain count, fetched-domain count, government-domain count, and whether the exact-match evidence gate passed. Government domains are identified separately; their presence is not itself proof that a source supports a claim.
- The selected canonical ID must be one of the supplied master candidates.
- Missing critical ingredient, strength/concentration, dosage form, route, or legal manufacturer forces `REVIEW_REQUIRED`.
- Ingredient, strength, dosage form, route, release type, legal manufacturer, and salt/ester conflicts against the selected candidate block a match. Deterministic normalization covers a deliberately small ingredient-alias dictionary, common dosage-form abbreviations, mass-unit conversion (for example 0.5 g and 500 mg), and simple mass-per-volume concentration conversion (for example 125 mg/5 mL and 25 mg/mL). Unknown ingredient names and unsupported strength formats are not guessed; ambiguous comparisons force review.
- Distributor/CFA, manufacturer, marketing authorization holder, and division are distinct output fields.
- FDC and single-ingredient products are not interchangeable.
- No product, company, or distributor records are written or modified.
- Provider credentials are never returned to the browser.

## Current limitations
- Scanned PDF pages now fall back to browser-side English OCR using Tesseract.js after PDF.js detects sparse or absent selectable text. OCR quality depends on scan clarity; review remains mandatory.
- The Aakash-style two-column catalogue parser supports split and collapsed headers, independent left/right company context, source-page tracking, and conservative wrapped product-name continuation when column positions remain available. Ambiguous unpositioned continuation text is not attached to a product. Clear trailing pack tokens are separated only in the collapsed-per-column layout.
- Full-catalogue research is browser-driven rather than a durable server-side job queue. A browser close or expired session stops the run; saved row history allows it to resume later.
- Master candidate retrieval is automated but currently uses product-name token search and a maximum of 60 published products. Legal company-name normalization handles punctuation, ampersands and common legal suffixes (Pvt Ltd, Private Limited, Ltd, LLP, etc.) for exact-name comparison only. Verified former legal-name aliases are supported in the company-directory research flow; they are not inferred from similar names. Parent companies, subsidiaries, divisions, brand owners and distributors are never collapsed into one legal entity.
- External research quality depends on the configured search provider, source availability, and model. Human review remains required for ambiguous or conflicting identity.
- The full-catalogue runner passed GitHub Actions validation on commit `b278b24aed9db001f449ce1b5edff60960997e7d`. The OCR integration is under CI validation on the current branch. A controlled staging invocation is still required after the database migration and provider secrets are configured.


## Persistent administrator research history

The full-catalogue runner attaches each research request to its staged import row. The Edge Function verifies that the supplied row exists and that both its product name and supplied company identity match the staged row, then stores the resolution JSON and source metadata in `catalogue_ai_research_runs` using the service role. The migration is `20261221180000_persist_catalogue_ai_research_history.sql`.

The table is append-only from the application perspective: authenticated users receive SELECT only, guarded by an administrator-role RLS policy. The Edge Function is the only application writer. Research history is evidence, not an approval, match decision, product creation, or catalogue publication. Deleting an import row/session cascades its attached research history.

The UI reloads the latest research record per staged row after page navigation or refresh. Full-catalogue processing is sequential, can be paused after the current row, and can be resumed: rows with saved research history are skipped on the next run. This is a browser-driven resumable workflow, not yet a server-side background job; the administrator must keep the import page open while processing. The Edge Function response distinguishes `research_history_saved` from `catalogue_write_performed`; no product or distributor catalogue record is changed by research.


## PDF and company-directory ingestion

PDF extraction is shared by the distributor catalogue importer and Universal Import Centre. PDF.js extracts selectable text; sparse/image-only pages fall back to browser-side Tesseract.js English OCR. The Universal Import Centre can classify and stage a company-directory PDF under the Company Directory profile. Admins must mark each row as a new entity, link it to an existing company, or skip it before import.

The company-directory importer creates only administrator-approved company rows, leaves them in the unverified state, and does not overwrite existing company master details. Parent/child company relationships are stored in `company_entity_relationships` after all company rows are resolved, so parent rows may occur anywhere in the source file. Division and brand values are stored against the selected company. The migration is `20261221193000_company_directory_import_and_relationships.sql`; it is part of the draft PR and has not been applied to the production Supabase project.


## Company entity web research

The Company Directory review workspace now has row-level web research through `company-directory-ai-research`. It searches for official legal identity, website, headquarters, contacts, parent company, subsidiaries, divisions and brands. Results and field-level source evidence are saved in `universal_import_company_research_runs`.

The company research function is administrator-only and shares the same keyless public-web discovery layer and `OPENAI_API_KEY` with product research. Exact company matching requires an existing database candidate, field-level evidence, confidence of at least 98%, and the shared independent-source evidence gate. Distributor, CFA, division, brand-owner and unknown entity roles cannot be automatically linked to a legal company candidate. Research never writes to the company master.

An administrator may explicitly apply researched fields to the staged row for review, then separately mark it as a new company or link it to an existing company. The staging update is not a master-data write. The history table migration is `20261221200000_universal_company_research_history.sql`.

The GitHub validation workflow now typechecks both Supabase Edge Functions with Deno in addition to frontend tests, TypeScript checks and the production build.


## Keyless public web discovery

Both research functions now use the shared `supabase/functions/_shared/web-search.ts` module. Search discovery does not require a Brave subscription or any search API key: it first uses an optional self-hosted SearXNG endpoint when `SEARXNG_URL` is configured, then DuckDuckGo's public HTML search endpoints. A configured `BRAVE_SEARCH_API_KEY` is only an optional fallback; it is not required.

The search module normalizes results into title, URL, snippet and provider fields, deduplicates URLs, and passes the results through the existing direct-page fetch and evidence-validation flow. Public HTML search endpoints are best-effort: they may rate-limit, block automated traffic, change their markup, or return no results. A self-hosted SearXNG instance can provide a more controlled discovery endpoint, but requires hosting. OpenAI remains a separate requirement for structured AI analysis; removing the search API key does not make the AI model call free.


The keyless DuckDuckGo adapter submits browser-like form requests to the Lite endpoint first and the HTML endpoint second. It parses both Lite `.result-link` and HTML `.result__a` layouts, unwraps DuckDuckGo redirect URLs, rejects non-HTTP(S) destinations, and detects common bot-check pages. Parser fixtures run as Deno tests in CI. This improves compatibility but does not guarantee the public provider will accept every server IP or request; rate limits and markup changes remain possible.
\n\n## Independent-source evidence quality\n\nThe shared `supabase/functions/_shared/evidence-quality.ts` module evaluates evidence URLs against the retrieved source set. It collapses common second-level public suffixes (including `.co.in` and `.gov.in`) to avoid counting subdomains as separate publishers, counts successfully fetched independent domains, and separately reports government and model-labelled official/regulatory domains. Both research functions downgrade an AI-proposed `EXACT_MATCH` to `REVIEW_REQUIRED` unless at least two independent domains are cited, at least one source was fetched successfully, and at least two evidence entries are present. These checks validate source diversity and retrieval—not the truth of a claim—so administrator review remains necessary. Tests are in `evidence-quality_test.ts` and run alongside web-search parser tests in CI.\n

## External request and response limits

The research functions use manual redirect handling for source-page fetches, reject unsafe URL forms and private/local IP literals before fetching, accept only HTML/plain-text pages, cap extracted page content to 180 KB, and apply per-page request timeouts. Response bodies are read through a bounded streaming reader that cancels the remainder after the configured byte limit. OpenAI analysis requests also have a request timeout. These controls reduce oversized-response and hanging-request risks; they do not constitute full DNS-rebinding protection for arbitrary public hostnames.


## Legal company identity safeguards
- `company-identity.ts` applies conservative legal-name normalization for punctuation, ampersands and common legal suffixes.
- An AI-proposed exact match is accepted only when the staged name and supplied candidate name agree after that normalization, in addition to the independent evidence, candidate-ID and confidence gates.
- Parent, subsidiary, division, brand-owner, manufacturer, marketing-authorization-holder, distributor and CFA roles remain distinct. A staged relationship-role conflict downgrades the result to review. Similar names alone do not create an alias or hierarchy link.
- Tests cover common Indian legal suffix variants and ensure distinct entities remain distinct.


### Verified company legal-name aliases

- Added `company_name_aliases` for audited former legal names, trading names and known aliases.
- Only an administrator-verified `former_legal_name` alias can participate in exact legal-entity matching. Trading names and generic aliases remain research clues, not legal-identity proof.
- Alias collisions are intentionally allowed in storage so the resolver can return an ambiguous/review result instead of selecting one company.
- Alias verification requires an evidence URL and records the verifying administrator and timestamp. Parent, subsidiary, division and brand relationships remain separate hierarchy records and are never converted into aliases.
- The migration is part of the draft PR and has not been applied to the live Supabase project.


### Company role versus hierarchy relationship

- Company-directory intake now maps `company_type` (operating role) separately from `relationship_type` (parent/subsidiary/acquisition/division/brand hierarchy link).
- Research role-conflict checks compare the staged `company_type` only. A subsidiary can itself be a legal manufacturer; being a subsidiary is not treated as a contradictory operating role.
- The company-directory administrator import retains both source fields in the staged record for review.
- Company alias records are included in the full administrator directory backup; the backup tolerates the alias table being absent until the migration is applied.


### Persisted company operating roles

- Company records now have a controlled `company_type` operating-role field, distinct from `company_entity_relationships.relationship_type`.
- Supported roles include manufacturer, legal manufacturer, marketing authorization holder (MAH), parent company, subsidiary, distributor, CFA, division, brand owner and unknown.
- Universal company-directory imports persist a supplied operating role only when the target company role is still unknown. Existing verified/manual roles are not overwritten by an import.
- Administrators can review and correct the operating role in the Companies editor.
- Company research checks both the staged role and the selected master company's stored role against web-researched evidence. A conflict blocks exact-match acceptance and requires review.
- The new migration adds the role column and a narrow trigger on imported company rows. It is included in the draft PR only and has not been applied to production.


### Product-to-company legal-role safeguards

- Product master candidate lookup now returns the linked company's persisted operating role.
- The research candidate payload identifies a legal manufacturer only when the linked company is explicitly classified as `manufacturer` or `legal_manufacturer`; a generic company name, brand owner, subsidiary or distributor is not silently relabelled as the manufacturer.
- A marketing authorization holder is passed as a separate role only when the linked company is explicitly classified as `marketing_authorization_holder`.
- Product exact-match validation compares legal manufacturer names using conservative legal-suffix normalization. A missing legal-manufacturer role on the selected master candidate forces administrator review rather than relying on a catalogue company heading.
- If a master candidate has an explicit MAH, researched MAH identity must also agree. Manufacturer and MAH are never assumed to be the same legal entity.
- This intentionally reduces automatic exact-match recall until company roles are correctly populated. It is preferable to a false cross-company product link.


### Release-type normalization and complete candidate identity

- Release modifiers are normalized independently from dosage form (for example, `SR Tablet` and `Sustained Release Tablet` both have dosage form `tablet`, while their release type remains `sustained_release`).
- Explicit aliases include IR, SR, ER/XR, CR, MR, DR, PR and enteric-coated/gastro-resistant terminology. SR and ER remain distinct.
- Exact-match validation now requires strength/concentration, dosage form, route and release type on both the selected master candidate and researched identity. Missing candidate-side identity is a review condition, not a wildcard.
- Research must explicitly identify release type. Unknown release identity cannot pass an exact match.
- For salt/ester identity, both the selected master candidate and researched identity must contain an explicit value. Use `none` only when reliable evidence confirms that no salt/ester applies; null means unknown and forces review.
- This intentionally exposes gaps in existing master product metadata instead of silently treating missing fields as equivalent.


### Persisted route and salt/ester fields

- Added nullable `route` and `salt_ester` fields to both `products` and `distributor_catalogue_import_rows` in migration `20261221213000_product_route_and_salt_identity.sql`.
- Catalogue imports can now capture explicit route and salt/ester columns; the batch research runner passes them into the model request and compares master candidate values.
- The single-product research workbench includes a salt/ester input and passes route/salt data independently.
- Existing product rows are intentionally left NULL. NULL means unknown and cannot be treated as equivalent to another route or salt identity.
- This migration is in the draft PR only; it has not been applied to production.


### Product-level legal and commercial company-role registry

- Added `product_company_roles`, an evidence-backed relation between a product and a legal company. Supported roles are legal manufacturer, marketing authorization holder (MAH), marketer, brand owner, division owner, contract manufacturer and packager.
- Each relationship stores its own source URL, evidence note, optional division/brand scope, effective dates, primary-role flag and verification audit.
- The same product can therefore have different companies as manufacturer, MAH, marketer and brand owner. The existing `products.company_id` association is not silently reinterpreted or overwritten.
- Only administrators can read or maintain these role records. The admin upsert RPC validates that selected divisions and brands belong to the selected company.
- New role relationships are always created as `unverified`. Verification is a separate administrator action; a verified primary role is unique per product and role.
- Product candidate search now retrieves the role registry. Only verified role rows are passed to AI research. Ambiguous multiple legal manufacturers or MAHs without a unique primary are passed as unresolved, not arbitrarily selected.
- Research separately resolves legal manufacturer, MAH, marketer and brand owner. Conflicts against already verified marketer/brand-owner relationships force review.
- AI research does not write, create, verify or change product-company role records. All updates remain explicit administrator actions.


### Validation checkpoint

- Full CI passed on commit `540a78dfc34e3e43e53b27bcd6c492b0ed7b4b50` (run #191): Edge Function type-check, Deno tests, frontend tests and production build all succeeded.
- The product-company role registry, administrator UI and company operating-role migration were committed after that checkpoint. They require a fresh validation run on the latest branch head before the PR can be considered validated.

### PDF catalogue extraction and source-context safeguards

- PDF ingestion distinguishes bulk-stock lists, two-column product catalogues and company directories before staging rows. A company directory is routed to the company-directory import path instead of being interpreted as a product catalogue.
- Two-column catalogue extraction maintains independent left/right company context, product pack text, source page and source column. A company heading on one side is never copied to the other side.
- Header detection tolerates PDF text layers that merge `Sr. Name` and `Pur Pack` labels into fewer cells, rather than requiring every header word to arrive as a separate text item.
- If the company label is absent, the staged company remains blank for administrator review. Missing pack text also remains blank; neither field is inferred from the adjacent column.
- Wrapped product-name fragments are joined only when the extracted row retains distinct left/right column positions and a prior product row exists on that same side. Unpositioned single-cell continuation lines are deliberately not attached to an arbitrary product; they require manual review.
- Company headings in collapsed two-cell PDF text layers are assigned to the right column when they occur in the second cell; layouts with separate serial/name/pack cells retain the corresponding right-column position.
- Page boundaries reset company context so a heading from one page cannot silently populate products on the next page.
- Scanned pages use OCR only when selectable text is insufficient. OCR output is still staged for review and is not treated as verified product/company identity.
- A real 233-page Aakash Medical Agencies product-list PDF and a 2-page Medident Agency company-list PDF are available as reference inputs. The extracted text confirms the two-column Aakash layout and the separate company-directory layout. The Library provides extracted text but not authorized raw PDF bytes for local browser-parser execution, so end-to-end PDF.js/OCR behavior against those exact files remains unverified.
- Regression tests cover independent company columns, collapsed right-column headings, page-boundary resets, and unresolved company/pack fields.


### Research request input limits

- The catalogue research Edge Function rejects request bodies larger than 200 KB using bounded streaming reads, including when the declared content length is absent or inaccurate.
- Master candidates are capped at 12 and reduced to an explicit field allowlist with bounded string and array lengths before they enter the model prompt. This prevents unrelated client-supplied fields or oversized candidate payloads from expanding the prompt or being treated as trusted context.
- The browser remains an untrusted caller: the function independently validates administrator identity and confirms the staged row's product/company identity before saving research history.
