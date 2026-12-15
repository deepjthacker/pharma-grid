CREATE OR REPLACE FUNCTION public.search_public_medicines(p_query text, p_limit integer DEFAULT 50)
RETURNS TABLE(
  id uuid,
  name text,
  company_name text,
  division_name text,
  brand_name text,
  dosage_form text,
  release_type text,
  composition text,
  strength_value numeric,
  strength_unit text,
  strength_text text,
  generic_name text,
  product_variant text,
  verification_status text,
  structured_composition jsonb,
  record_type text
)
LANGUAGE sql
STABLE
SET search_path TO ''
AS $function$
  WITH search_term AS (
    SELECT nullif(trim(coalesce(p_query,'')),'') AS term
  ),
  candidate_products AS MATERIALIZED (
    SELECT
      p.id,
      CASE
        WHEN lower(p.name)=lower(st.term) THEN 0
        WHEN lower(p.name) LIKE lower(st.term)||'%' THEN 1
        WHEN lower(coalesce(b.name,''))=lower(st.term) THEN 2
        WHEN lower(coalesce(c.name,''))=lower(st.term) THEN 3
        ELSE 4
      END AS rank_order,
      p.name
    FROM public.products p
    CROSS JOIN search_term st
    LEFT JOIN public.companies c ON c.id=p.company_id
    LEFT JOIN public.divisions d ON d.id=p.division_id
    LEFT JOIN public.brands b ON b.id=p.brand_id
    WHERE p.is_published=true
      AND lower(coalesce(p.verification_status,'')) <> 'rejected'
      AND st.term IS NOT NULL
      AND (
        p.name ILIKE '%'||st.term||'%'
        OR coalesce(p.composition,'') ILIKE '%'||st.term||'%'
        OR coalesce(p.generic_name,'') ILIKE '%'||st.term||'%'
        OR coalesce(c.name,'') ILIKE '%'||st.term||'%'
        OR coalesce(d.name,'') ILIKE '%'||st.term||'%'
        OR coalesce(b.name,'') ILIKE '%'||st.term||'%'
        OR EXISTS (
          SELECT 1
          FROM public.product_ingredients pi2
          JOIN public.active_ingredients ai2 ON ai2.id=pi2.ingredient_id
          WHERE pi2.product_id=p.id
            AND pi2.verification_status='verified'
            AND ai2.verification_status='verified'
            AND (
              ai2.name ILIKE '%'||st.term||'%'
              OR ai2.normalized_name ILIKE '%'||lower(st.term)||'%'
              OR concat_ws(' ',ai2.name,pi2.strength_value::text,pi2.strength_unit,pi2.salt_form) ILIKE '%'||st.term||'%'
            )
        )
      )
    ORDER BY rank_order,p.name
    LIMIT greatest(1,least(coalesce(p_limit,50),100))
  )
  SELECT
    p.id,
    p.name,
    coalesce(c.name,'') AS company_name,
    coalesce(d.name,'') AS division_name,
    coalesce(b.name,'') AS brand_name,
    p.dosage_form,
    p.release_type,
    p.composition,
    p.strength_value,
    p.strength_unit,
    p.strength_text,
    p.generic_name,
    p.product_variant,
    p.verification_status,
    coalesce(ingredients.items,'[]'::jsonb) AS structured_composition,
    'product'::text AS record_type
  FROM candidate_products cp
  JOIN public.products p ON p.id=cp.id
  LEFT JOIN public.companies c ON c.id=p.company_id
  LEFT JOIN public.divisions d ON d.id=p.division_id
  LEFT JOIN public.brands b ON b.id=p.brand_id
  LEFT JOIN LATERAL (
    SELECT jsonb_agg(jsonb_build_object(
      'ingredient_id',pi.ingredient_id,
      'ingredient_name',ai.name,
      'strength_value',pi.strength_value,
      'strength_unit',pi.strength_unit,
      'salt_form',pi.salt_form,
      'strength_basis',pi.strength_basis,
      'verification_status',pi.verification_status
    ) ORDER BY pi.sort_order,ai.name) AS items
    FROM public.product_ingredients pi
    JOIN public.active_ingredients ai ON ai.id=pi.ingredient_id
    WHERE pi.product_id=p.id
      AND pi.verification_status='verified'
      AND ai.verification_status='verified'
  ) ingredients ON true
  ORDER BY cp.rank_order,p.name;
$function$;
