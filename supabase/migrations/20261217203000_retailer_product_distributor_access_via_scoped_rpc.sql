alter view public.product_distributor_listings set (security_invoker = true);
revoke select on public.product_distributor_listings from anon, authenticated;

create or replace function public.get_public_product_distributors(p_product_ids uuid[])
returns setof public.product_distributor_listings
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if coalesce(cardinality(p_product_ids), 0) > 100 then
    raise exception 'A maximum of 100 product IDs may be requested at once';
  end if;

  return query
    select v.*
    from public.product_distributor_listings v
    where v.product_id = any(coalesce(p_product_ids, array[]::uuid[]));
end;
$function$;

revoke all on function public.get_public_product_distributors(uuid[]) from public;
grant execute on function public.get_public_product_distributors(uuid[]) to anon, authenticated;