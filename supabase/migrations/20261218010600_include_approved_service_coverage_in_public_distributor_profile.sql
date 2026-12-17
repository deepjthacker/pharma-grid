CREATE OR REPLACE FUNCTION public.get_public_distributor_profile(p_account_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
 SELECT jsonb_build_object(
  'account_id',a.id,
  'name',coalesce(nullif(dp.display_name,''),a.legal_business_name),
  'display_name',coalesce(nullif(dp.display_name,''),a.legal_business_name),
  'legal_business_name',a.legal_business_name,
  'record_type','distributor',
  'business_city_name',coalesce(nullif(a.business_city_name,''),dp.city_name),
  'business_district_name',coalesce(nullif(a.business_district_name,''),dp.district_name),
  'business_state_name',coalesce(nullif(a.business_state_name,''),dp.state_name),
  'business_pincode',a.business_pincode,
    'service_areas',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'pincode',sa.pincode,
        'coverage_scope',sa.coverage_scope,
        'district_name',sa.district_name,
        'state_name',sa.state_name
      ) ORDER BY sa.coverage_scope,sa.pincode,sa.district_name)
      FROM public.distributor_service_areas sa
      WHERE sa.account_id=a.id AND sa.verification_status='approved'
    ),'[]'::jsonb),
  'public_phone',dp.public_phone,
  'public_whatsapp',dp.public_whatsapp,
  'public_email',dp.public_email,
  'public_address',dp.public_address,
  'website_url',dp.website_url,
  'logo_url',dp.logo_url,
  'business_description',dp.business_description,
  'public_contact_person',dp.public_contact_person,
  'public_contact_person_phone',dp.public_contact_person_phone,
  'account_status','approved',
  'verification_status','account_approved',
  'verification_label','Account approved',
  'service_areas',coalesce((
    SELECT jsonb_agg(jsonb_build_object('pincode',sa.pincode,'district_name',sa.district_name,'state_name',sa.state_name) ORDER BY sa.pincode)
    FROM public.distributor_service_areas sa
    WHERE sa.account_id=a.id AND sa.verification_status='approved' AND sa.coverage_scope='pincode'
  ),'[]'::jsonb),
  'companies',coalesce((
   SELECT jsonb_agg(jsonb_build_object(
    'id',g.company_id,'company_id',g.company_id,'company_name',g.company_name,
    'division_names',g.division_names,'territories',g.territories,'categories',g.categories,
    'location_city',g.location_city,'location_district',g.location_district,'verification_status','verified'
   ) ORDER BY g.company_name)
   FROM (
    SELECT d.company_id,d.company_name,
     coalesce(array_agg(DISTINCT d.division_name) FILTER(WHERE nullif(trim(d.division_name),'') IS NOT NULL),ARRAY[]::text[]) AS division_names,
     coalesce(array_agg(DISTINCT d.territory) FILTER(WHERE nullif(trim(d.territory),'') IS NOT NULL),ARRAY[]::text[]) AS territories,
     coalesce(array_agg(DISTINCT d.category) FILTER(WHERE nullif(trim(d.category),'') IS NOT NULL),ARRAY[]::text[]) AS categories,
     min(d.location_city) AS location_city,min(d.location_district) AS location_district
    FROM public.distributorship_directory d
    WHERE d.distributor_account_id=a.id AND d.status='active' AND d.verification_status='verified'
    GROUP BY d.company_id,d.company_name
   ) g
  ),'[]'::jsonb)
 )
 FROM public.distributor_accounts a
 JOIN public.distributor_public_profiles dp ON dp.account_id=a.id
 WHERE a.id=p_account_id AND a.account_status='approved' AND dp.public_listing_enabled=true;
$function$
