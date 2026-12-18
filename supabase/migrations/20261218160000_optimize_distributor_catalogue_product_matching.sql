CREATE OR REPLACE FUNCTION public.admin_match_distributor_catalogue_rows(
  p_rows jsonb,
  p_limit_per_row integer DEFAULT 12,
  p_search_all_companies boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_row jsonb;
  v_product_query text;
  v_query text;
  v_source_company text;
  v_result jsonb := '[]'::jsonb;
  v_candidates jsonb;
  v_index integer := 0;
BEGIN
  IF v_user IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = v_user
      AND ur.role IN ('admin', 'data_manager', 'distributor_manager')
  ) THEN
    RAISE EXCEPTION 'Administrator permission required';
  END IF;

  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 10000 THEN
    RAISE EXCEPTION 'Provide a valid row array (maximum 10,000 rows)';
  END IF;

  FOR v_row IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
    v_index := v_index + 1;
    v_product_query := lower(trim(coalesce(v_row->>'product_name', '')));
    v_query := lower(trim(concat_ws(
      ' ',
      nullif(v_row->>'product_name', ''),
      nullif(v_row->>'strength', ''),
      nullif(v_row->>'pack_size', '')
    )));
    v_query := regexp_replace(
      v_query,
      '([0-9]+)[[:space:]]+(mcg|ug|μg|mg|gm|g|ml|l|iu|units?)',
      E'\\1\\2',
      'gi'
    );
    v_source_company := lower(trim(coalesce(v_row->>'company_name', '')));

    IF length(v_product_query) < 3 OR length(v_query) < 3 THEN
      v_candidates := '[]'::jsonb;
    ELSE
      WITH query_tokens AS (
        SELECT DISTINCT token
        FROM regexp_split_to_table(
          regexp_replace(v_query, '[^a-z0-9]+', ' ', 'g'),
          '[[:space:]]+'
        ) AS t(token)
        WHERE (length(token) >= 2 OR token ~ '^[a-z]$')
          AND token NOT IN ('inj', 'injection', 'tab', 'tablet', 'cap', 'capsule', 'syp', 'syrup', 'drop', 'drops')
      ),
      candidate_products AS (
        SELECT p.id
        FROM public.products p
        WHERE p.is_published = true
          AND lower(coalesce(p.verification_status, '')) <> 'rejected'
          AND p.name OPERATOR(extensions.%) v_product_query
          AND (
            p_search_all_companies
            OR (
              v_source_company <> ''
              AND (
                EXISTS (
                  SELECT 1 FROM public.companies c
                  WHERE c.id = p.company_id
                    AND regexp_replace(lower(coalesce(c.name, '')), '[^a-z0-9]', '', 'g')
                      = regexp_replace(v_source_company, '[^a-z0-9]', '', 'g')
                )
                OR EXISTS (
                  SELECT 1 FROM public.subsidiary_companies sc
                  WHERE sc.id = p.subsidiary_company_id
                    AND regexp_replace(lower(coalesce(sc.name, '')), '[^a-z0-9]', '', 'g')
                      = regexp_replace(v_source_company, '[^a-z0-9]', '', 'g')
                )
              )
            )
          )
        ORDER BY extensions.similarity(p.name, v_product_query) DESC
        LIMIT 500
      ),
      normalized_products AS (
        SELECT
          p.id, p.name, p.company_id, p.subsidiary_company_id, p.division_id, p.brand_id,
          p.strength_text, p.strength_value, p.strength_unit, p.dosage_form,
          p.release_type, p.composition, p.product_variant, p.verification_status,
          c.name AS company,
          sc.name AS subsidiary,
          coalesce(packs.pack_variants, ARRAY[]::text[]) AS pack_variants,
          regexp_replace(
            regexp_replace(
              lower(concat_ws(
                ' ',
                p.name,
                p.strength_text,
                p.strength_value::text,
                p.strength_unit,
                coalesce(array_to_string(packs.pack_variants, ' '), '')
              )),
              '([0-9]+)[[:space:]]+(mcg|ug|μg|mg|gm|g|ml|l|iu|units?)',
              E'\\1\\2',
              'gi'
            ),
            '[^a-z0-9]+',
            ' ',
            'g'
          ) AS normalized_name
        FROM candidate_products cp
        JOIN public.products p ON p.id = cp.id
        LEFT JOIN public.companies c ON c.id = p.company_id
        LEFT JOIN public.subsidiary_companies sc ON sc.id = p.subsidiary_company_id
        LEFT JOIN LATERAL (
          SELECT array_agg(DISTINCT pv.pack_description ORDER BY pv.pack_description) AS pack_variants
          FROM public.product_pack_variants pv
          WHERE pv.product_id = p.id
            AND lower(coalesce(pv.verification_status, '')) <> 'rejected'
        ) packs ON true
      ),
      scored AS (
        SELECT
          p.*,
          count(DISTINCT qt.token)::integer AS score,
          (SELECT count(*) FROM query_tokens)::integer AS total_tokens
        FROM normalized_products p
        CROSS JOIN query_tokens qt
        WHERE (' ' || p.normalized_name || ' ') LIKE '% ' || qt.token || ' %'
        GROUP BY
          p.id, p.name, p.company_id, p.subsidiary_company_id, p.division_id, p.brand_id,
          p.strength_text, p.strength_value, p.strength_unit, p.dosage_form,
          p.release_type, p.composition, p.product_variant, p.verification_status,
          p.company, p.subsidiary, p.pack_variants, p.normalized_name
      )
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id,
        'product_id', s.id,
        'product_name', s.name,
        'company_id', s.company_id,
        'subsidiary_company_id', s.subsidiary_company_id,
        'division_id', s.division_id,
        'brand_id', s.brand_id,
        'company_name', coalesce(s.company, s.subsidiary, ''),
        'subsidiary_company_name', coalesce(s.subsidiary, ''),
        'strength_text', coalesce(s.strength_text, concat_ws(' ', s.strength_value::text, s.strength_unit)),
        'strength_value', s.strength_value,
        'strength_unit', s.strength_unit,
        'dosage_form', s.dosage_form,
        'release_type', s.release_type,
        'composition', s.composition,
        'product_variant', s.product_variant,
        'verification_status', s.verification_status,
        'pack_variants', s.pack_variants,
        'match_score', s.score,
        'all_terms_matched', true
      ) ORDER BY s.score DESC, s.name), '[]'::jsonb)
      INTO v_candidates
      FROM (
        SELECT *
        FROM scored
        WHERE score = total_tokens AND total_tokens > 0
        ORDER BY score DESC, name
        LIMIT greatest(1, least(coalesce(p_limit_per_row, 12), 30))
      ) s;
    END IF;

    v_result := v_result || jsonb_build_array(jsonb_build_object(
      'row_number', coalesce((v_row->>'row_number')::integer, v_index),
      'product_name', v_row->>'product_name',
      'company_name', v_row->>'company_name',
      'search_all_companies', p_search_all_companies,
      'candidates', coalesce(v_candidates, '[]'::jsonb)
    ));
  END LOOP;

  RETURN v_result;
END;
$function$;