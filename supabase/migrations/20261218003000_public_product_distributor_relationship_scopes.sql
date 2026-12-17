CREATE OR REPLACE VIEW public.product_distributor_listings AS
SELECT
  p.id AS product_id,
  a.id AS account_id,
  a.legal_business_name,
  NULL::text AS contact_person,
  NULL::text AS contact_mobile,
  dp.public_address AS business_address,
  a.business_pincode,
  a.business_city_name,
  a.business_district_name,
  a.business_state_name,
  dp.display_name,
  dp.public_phone,
  dp.public_whatsapp,
  dp.public_email,
  dp.public_address,
  dp.website_url,
  dp.logo_url,
  COALESCE((
    SELECT string_agg(DISTINCT pd.pincode, ', '::text ORDER BY pd.pincode)
    FROM public.distributor_service_areas sa
    JOIN public.postal_pincode_directory pd
      ON pd.mapping_status='unambiguous'
     AND (
       (sa.coverage_scope='district'
        AND lower(trim(pd.district_name))=lower(trim(sa.district_name))
        AND lower(trim(pd.state_name))=lower(trim(sa.state_name)))
       OR
       (sa.coverage_scope='pincode' AND pd.pincode=sa.pincode::text)
     )
    WHERE sa.account_id=a.id AND sa.verification_status='approved'
  ),'') AS service_pincodes,
  COALESCE((
    SELECT string_agg(DISTINCT sa.district_name||', '||sa.state_name,'; ' ORDER BY sa.district_name||', '||sa.state_name)
    FROM public.distributor_service_areas sa
    WHERE sa.account_id=a.id AND sa.verification_status='approved' AND sa.coverage_scope='district'
  ),'') AS service_districts,
  array_agg(DISTINCT c.scope ORDER BY c.scope) AS relationship_scopes
FROM public.products p
JOIN public.distributorship_claims c
  ON c.status='approved'
 AND (
   (c.scope='product' AND c.product_id=p.id)
   OR (c.scope='brand' AND c.brand_id=p.brand_id)
   OR (c.scope='division' AND c.division_id=p.division_id)
   OR (c.scope='company' AND c.company_id=p.company_id)
 )
JOIN public.distributor_accounts a
  ON a.id=c.account_id AND a.account_status='approved'
JOIN public.distributor_public_profiles dp
  ON dp.account_id=a.id AND dp.public_listing_enabled=true
WHERE p.is_published=true
  AND lower(coalesce(p.verification_status,''))<>'rejected'
  AND NOT private.product_is_excluded(a.id,p.id)
GROUP BY
  p.id,a.id,a.legal_business_name,dp.public_address,a.business_pincode,
  a.business_city_name,a.business_district_name,a.business_state_name,
  dp.display_name,dp.public_phone,dp.public_whatsapp,dp.public_email,
  dp.website_url,dp.logo_url;

REVOKE ALL ON public.product_distributor_listings FROM PUBLIC, anon, authenticated;
