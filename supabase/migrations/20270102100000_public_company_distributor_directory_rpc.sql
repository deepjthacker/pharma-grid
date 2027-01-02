-- Public, column-scoped read access for verified company distributorship directory records.
-- Do not grant anon direct SELECT on distributorship_directory: it contains internal
-- provenance and review fields that are not part of the public directory contract.

create or replace function public.get_public_company_distributors(
  p_company_id uuid,
  p_company_name text
)
returns table (
  id uuid,
  distributor_name text,
  company_name text,
  company_id uuid,
  division_name text,
  category text,
  location_city text,
  location_district text,
  territory text,
  verification_status text,
  distributor_account_id uuid
)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    dd.id,
    dd.distributor_name,
    dd.company_name,
    dd.company_id,
    dd.division_name,
    dd.category,
    dd.location_city,
    dd.location_district,
    dd.territory,
    dd.verification_status,
    dd.distributor_account_id
  from public.distributorship_directory as dd
  where lower(coalesce(dd.status, '')) = 'active'
    and lower(coalesce(dd.verification_status, '')) = 'verified'
    and (
      (p_company_id is not null and dd.company_id = p_company_id)
      or (
        dd.company_id is null
        and nullif(btrim(coalesce(p_company_name, '')), '') is not null
        and regexp_replace(
              regexp_replace(lower(coalesce(dd.company_name, '')), '[^a-z0-9]+', '', 'g'),
              'limited$', 'ltd'
            )
            =
            regexp_replace(
              regexp_replace(lower(btrim(p_company_name)), '[^a-z0-9]+', '', 'g'),
              'limited$', 'ltd'
            )
      )
    )
  order by dd.distributor_name asc
  limit 1000;
$function$;

revoke all on function public.get_public_company_distributors(uuid, text) from public;
grant execute on function public.get_public_company_distributors(uuid, text) to anon, authenticated;

comment on function public.get_public_company_distributors(uuid, text) is
  'Returns only active, verified company distributorship directory fields for public company/product pages. Does not expose directory source, review notes, or other internal metadata.';
