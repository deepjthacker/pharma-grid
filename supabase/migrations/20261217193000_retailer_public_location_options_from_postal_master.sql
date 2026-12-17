create or replace function public.get_public_location_options()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
with pin_locations as (
  select distinct trim(state_name) as state_name, trim(district_name) as district_name
  from public.postal_pincode_directory
  where mapping_status = 'unambiguous'
    and nullif(trim(state_name),'') is not null
    and nullif(trim(district_name),'') is not null
),
states as (
  select distinct state_name,
    'state:' || trim(both '-' from regexp_replace(lower(state_name),'[^a-z0-9]+','-','g')) as state_id
  from pin_locations
),
districts as (
  select distinct p.state_name,p.district_name,s.state_id,
    'district:' || trim(both '-' from regexp_replace(lower(p.state_name),'[^a-z0-9]+','-','g')) || ':' ||
      trim(both '-' from regexp_replace(lower(p.district_name),'[^a-z0-9]+','-','g')) as district_id
  from pin_locations p join states s using(state_name)
),
district_resolution as (
  select
    case when regexp_replace(lower(district_name),'[^a-z0-9]+','','g') in ('kutch','kachchh') then 'kachchh'
      else regexp_replace(lower(district_name),'[^a-z0-9]+','','g') end as district_key,
    count(distinct state_id) as state_count,min(state_id) as state_id,min(district_id) as district_id,
    min(district_name) as district_name,min(state_name) as state_name
  from districts group by 1
),
city_rows as (
  select distinct trim(d.location_city) as city_name,
    case when regexp_replace(lower(trim(d.location_district)),'[^a-z0-9]+','','g') in ('kutch','kachchh') then 'kachchh'
      else regexp_replace(lower(trim(d.location_district)),'[^a-z0-9]+','','g') end as district_key
  from public.distributorship_directory d
  where d.status='active' and d.verification_status='verified'
    and nullif(trim(d.location_city),'') is not null and nullif(trim(d.location_district),'') is not null
),
payload as (
  select
    coalesce((select jsonb_agg(jsonb_build_object('id',state_id,'name',state_name) order by state_name) from states),'[]'::jsonb) as states,
    coalesce((select jsonb_agg(jsonb_build_object('id',district_id,'name',district_name,'state_id',state_id) order by state_name,district_name) from districts),'[]'::jsonb) as districts,
    coalesce((select jsonb_agg(jsonb_build_object('id','city:' || trim(both '-' from regexp_replace(lower(c.city_name),'[^a-z0-9]+','-','g')) || ':' || r.district_id,'name',c.city_name,'district_id',r.district_id) order by c.city_name)
      from city_rows c join district_resolution r using(district_key) where r.state_count=1),'[]'::jsonb) as cities
)
select jsonb_build_object('states',states,'districts',districts,'cities',cities) from payload;
$function$;
revoke all on function public.get_public_location_options() from public;
grant execute on function public.get_public_location_options() to anon, authenticated;