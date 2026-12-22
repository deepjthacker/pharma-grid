-- Prioritize normalized name candidates before the broad token search.
create index if not exists products_catalogue_name_key_idx
  on public.products ((lower(regexp_replace(name,'[^a-zA-Z0-9]','','g'))))
  where is_published;

create function public.catalogue_exact_name_candidates(p_name text)
returns table(id uuid)
language sql stable security invoker set search_path=public,pg_temp as $$
  select p.id from public.products p
  where p.is_published
    and length(lower(regexp_replace(coalesce(p_name,''),'[^a-zA-Z0-9]','','g')))>=2
    and lower(regexp_replace(p.name,'[^a-zA-Z0-9]','','g')) =
        lower(regexp_replace(coalesce(p_name,''),'[^a-zA-Z0-9]','','g'))
  order by p.name,p.id limit 60;
$$;
revoke all on function public.catalogue_exact_name_candidates(text) from public;
grant execute on function public.catalogue_exact_name_candidates(text) to authenticated,service_role;
