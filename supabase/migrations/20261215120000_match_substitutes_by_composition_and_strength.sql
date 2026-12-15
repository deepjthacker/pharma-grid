-- Substitute eligibility is determined by the complete structured composition
-- and exact normalized strengths only. Ingredient order is canonicalized.
CREATE OR REPLACE FUNCTION public.find_product_substitutes(p_product_id uuid, p_limit integer DEFAULT 20)
RETURNS TABLE(product_id uuid, product_name text, company_name text, composition text, dosage_form text, release_type text, verification_status text)
LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
  WITH product_signatures AS (
    SELECT p.id, p.name, p.company_id, p.composition, p.dosage_form, p.release_type, p.verification_status,
      sig.signature, sig.component_count, sig.all_verified
    FROM public.products p
    CROSS JOIN LATERAL (
      SELECT
        COALESCE(jsonb_agg(
          jsonb_build_array(
            pi.ingredient_id,
            CASE
              WHEN lower(regexp_replace(trim(coalesce(pi.strength_unit,'')),'[^a-z0-9]+','','g')) IN ('mcg','ug','microgram','micrograms') THEN pi.strength_value / 1000
              WHEN lower(regexp_replace(trim(coalesce(pi.strength_unit,'')),'[^a-z0-9]+','','g')) IN ('g','gram','grams') THEN pi.strength_value * 1000
              ELSE pi.strength_value
            END,
            CASE
              WHEN lower(regexp_replace(trim(coalesce(pi.strength_unit,'')),'[^a-z0-9]+','','g')) IN ('mg','milligram','milligrams','mcg','ug','microgram','micrograms','g','gram','grams') THEN 'mg'
              WHEN lower(regexp_replace(trim(coalesce(pi.strength_unit,'')),'[^a-z0-9]+','','g')) IN ('iu','unit','units','u','internationalunit','internationalunits') THEN 'iu'
              ELSE lower(regexp_replace(trim(coalesce(pi.strength_unit,'')),'[^a-z0-9]+','','g'))
            END,
            lower(regexp_replace(trim(coalesce(pi.salt_form,'')),'[^a-z0-9]+','','g')),
            lower(regexp_replace(trim(coalesce(pi.strength_basis,'')),'[^a-z0-9]+','','g'))
          )
          ORDER BY pi.ingredient_id,
            lower(regexp_replace(trim(coalesce(pi.salt_form,'')),'[^a-z0-9]+','','g')),
            pi.strength_value,
            lower(regexp_replace(trim(coalesce(pi.strength_unit,'')),'[^a-z0-9]+','','g')),
            lower(regexp_replace(trim(coalesce(pi.strength_basis,'')),'[^a-z0-9]+','','g'))
        ), '[]'::jsonb) AS signature,
        count(pi.id)::integer AS component_count,
        coalesce(bool_and(
          pi.verification_status = 'verified'
          AND ai.verification_status = 'verified'
          AND pi.strength_value IS NOT NULL
          AND nullif(trim(pi.strength_unit),'') IS NOT NULL
        ), false) AS all_verified
      FROM public.product_ingredients pi
      JOIN public.active_ingredients ai ON ai.id = pi.ingredient_id
      WHERE pi.product_id = p.id
    ) sig
    WHERE p.is_published = true
      AND p.verification_status = 'verified'
  ),
  base AS (
    SELECT * FROM product_signatures
    WHERE id = p_product_id AND component_count > 0 AND all_verified
  )
  SELECT candidate.id, candidate.name, coalesce(company.name,''), candidate.composition,
         candidate.dosage_form, candidate.release_type, candidate.verification_status
  FROM base
  JOIN product_signatures candidate
    ON candidate.id <> base.id
   AND candidate.signature = base.signature
   AND candidate.component_count = base.component_count
   AND candidate.all_verified
  LEFT JOIN public.companies company ON company.id = candidate.company_id
  ORDER BY candidate.name
  LIMIT greatest(1, least(coalesce(p_limit,20),50));
$function$;
