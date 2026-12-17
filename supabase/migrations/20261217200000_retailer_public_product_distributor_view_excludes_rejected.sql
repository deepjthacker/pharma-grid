create or replace view public.product_distributor_listings as
select distinct
  p.id as product_id,
  a.id as account_id,
  a.legal_business_name,
  null::text as contact_person,
  null::text as contact_mobile,
  dp.public_address as business_address,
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
  coalesce((
    select string_agg(distinct pd.pincode, ', ' order by pd.pincode)
    from public.distributor_service_areas sa
    join public.postal_pincode_directory pd
      on pd.mapping_status = 'unambiguous'
      and (
        (sa.coverage_scope = 'district'
          and lower(trim(pd.district_name)) = lower(trim(sa.district_name))
          and lower(trim(pd.state_name)) = lower(trim(sa.state_name)))
        or (sa.coverage_scope = 'pincode' and pd.pincode = sa.pincode::text)
      )
    where sa.account_id = a.id and sa.verification_status = 'approved'
  ), '') as service_pincodes,
  coalesce((
    select string_agg(distinct sa.district_name || ', ' || sa.state_name, '; '
      order by sa.district_name || ', ' || sa.state_name)
    from public.distributor_service_areas sa
    where sa.account_id = a.id
      and sa.verification_status = 'approved'
      and sa.coverage_scope = 'district'
  ), '') as service_districts
from public.products p
join public.distributorship_claims c
  on c.status = 'approved'
  and (
    (c.scope = 'product' and c.product_id = p.id)
    or (c.scope = 'brand' and c.brand_id = p.brand_id)
    or (c.scope = 'division' and c.division_id = p.division_id)
    or (c.scope = 'company' and c.company_id = p.company_id)
  )
join public.distributor_accounts a
  on a.id = c.account_id and a.account_status = 'approved'
join public.distributor_public_profiles dp
  on dp.account_id = a.id and dp.public_listing_enabled = true
where p.is_published = true
  and lower(coalesce(p.verification_status, '')) <> 'rejected'
  and not private.product_is_excluded(a.id, p.id);