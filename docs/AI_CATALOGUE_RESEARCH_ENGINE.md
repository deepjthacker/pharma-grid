# Pharma Grid AI Catalogue Research Engine

## Scope
The `catalogue-ai-research` Supabase Edge Function performs administrator-only external web research and structured pharmaceutical entity resolution. It does not write to the product master, company directory, distributor catalogue, or approval tables.

The Admin Product Catalogue & Imports workspace contains the research workbench. It searches the existing published product master by candidate product name automatically; an optional JSON array can override the database candidate search for controlled investigation. The response includes a proposed resolution, field-level evidence, source URLs, retrieval timestamp, and explicit mismatch reasons.

## Required server-side secrets
Configure these as Supabase Edge Function secrets for project `kbpxncgwevpyynyfqaxo`:

- `BRAVE_SEARCH_API_KEY` — Brave Search API subscription key.
- `OPENAI_API_KEY` — OpenAI API key for structured resolution.
- `CATALOGUE_RESEARCH_MODEL` — optional model override; defaults to `gpt-4.1-mini`.

Supabase-provided `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are used for JWT verification and administrator-role checks. Never put provider keys in frontend source, GitHub commits, or browser storage.

## Deployment
The code is committed to the draft PR branch under `supabase/functions/catalogue-ai-research/`. It is intentionally not deployed by this change. After review and secret configuration, deploy the function with JWT verification enabled.

## Safety behaviour
- Only users with `user_roles.role = admin` can invoke research.
- Search results and retrieved web pages are treated as untrusted evidence.
- Search sources and fetched page text are passed to the model; evidence URLs are filtered to URLs actually returned by search.
- The selected canonical ID must be one of the supplied master candidates.
- Missing critical ingredient, strength/concentration, dosage form, route, or legal manufacturer forces `REVIEW_REQUIRED`.
- Ingredient, strength, dosage form, route, legal manufacturer, and salt/ester conflicts against the selected candidate block a match.
- Distributor/CFA, manufacturer, marketing authorization holder, and division are distinct output fields.
- FDC and single-ingredient products are not interchangeable.
- No product, company, or distributor records are written or modified.
- Provider credentials are never returned to the browser.

## Current limitations
- OCR for scanned PDFs is not included in this research endpoint.
- The UI currently accepts master candidates as a JSON array; automatic retrieval of candidates from the 70k+ master catalogue is a subsequent integration step.
- External research quality depends on the configured search provider, source availability, and model. Human review remains required for ambiguous or conflicting identity.
- This implementation needs CI validation and a controlled staging invocation after secrets are configured.
