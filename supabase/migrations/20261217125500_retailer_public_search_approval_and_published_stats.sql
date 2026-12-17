-- Public distributor search must not expose pending accounts, even when
-- their profile has public_listing_enabled set to true.
create or replace function public.search_public_distributors(p_query text, p_limit integer default 50)
returns table(
  account_id uuid,
  display_name text,
  legal_business_name text,
  business_city_name text,
  business_district_name text,
  business_state_name text,
  public_phone text,
  public_whatsapp text,
  public_email text,
  public_address text,
  website_url text,
  logo_url text,
  account_status text,
  verification_label text,
  public_contact_person text,
  public_contact_person_phone text,
  business_pincode text,
  business_description text
)
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
  select
    a.id,
    coalesce(nullif(dp.display_name,''),a.legal_business_name),
    a.legal_business_name,
    coalesce(nullif(a.business_city_name,''),dp.city_name),
    coalesce(nullif(a.business_district_name,''),dp.district_name),
    coalesce(nullif(a.business_state_name,''),dp.state_name),
    dp.public_phone,
    dp.public_whatsapp,
    dp.public_email,
    dp.public_address,
    dp.website_url,
    dp.logo_url,
    a.account_status,
    'Account approved'::text,
    dp.public_contact_person,
    dp.public_contact_person_phone,
    a.business_pincode,
    dp.business_description
  from public.distributor_accounts a
  join public.distributor_public_profiles dp on dp.account_id=a.id
  where dp.public_listing_enabled=true
    and a.account_status='approved'
    and (
      coalesce(trim(p_query),'')=''
      or a.legal_business_name ilike '%'||trim(p_query)||'%'
      or coalesce(dp.display_name,'') ilike '%'||trim(p_query)||'%'
      or coalesce(a.business_city_name,'') ilike '%'||trim(p_query)||'%'
      or coalesce(a.business_district_name,'') ilike '%'||trim(p_query)||'%'
      or coalesce(a.business_state_name,'') ilike '%'||trim(p_query)||'%'
      or (
        trim(coalesce(p_query,'')) ~ '^[0-9]{6}$'
        and exists (
          select 1
          from public.postal_pincode_directory requested_pin
          where requested_pin.pincode=trim(p_query)
            and requested_pin.mapping_status='unambiguous'
            and exists (
              select 1 from public.distributor_service_areas sa
              where sa.account_id=a.id and sa.verification_status='approved'
                and (
                  (sa.coverage_scope='district'
                    and lower(trim(sa.district_name))=lower(trim(requested_pin.district_name))
                    and lower(trim(sa.state_name))=lower(trim(requested_pin.state_name)))
                  or (sa.coverage_scope='pincode' and sa.pincode=trim(p_query))
                )
            )
        )
      )
    )
  order by a.legal_business_name
  limit greatest(1,least(coalesce(p_limit,50),200));
$function$;

-- Public statistics must reflect only records actually published to retailers.
create or replace function public.get_public_directory_stats()
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $function$
  select jsonb_build_object(
    'companies', (select count(*) from public.companies where is_published=true and lower(coalesce(verification_status,'')) <> 'rejected'),
    'brands', (select count(*) from public.brands where is_published=true and lower(coalesce(verification_status,'')) <> 'rejected'),
    'divisions', (select count(*) from public.divisions where is_published=true and lower(coalesce(verification_status,'')) <> 'rejected'),
    'products', (select count(*) from public.products where is_published=true and lower(coalesce(verification_status,'')) <> 'rejected'),
    'distributors', (
      select count(distinct coalesce(
        distributor_account_id::text,
        lower(regexp_replace(trim(distributor_name), '[^a-zA-Z0-9]+', '', 'g'))
      ))
      from public.distributorship_directory
      where status='active' and verification_status='verified'
    )
  );
$function$;
