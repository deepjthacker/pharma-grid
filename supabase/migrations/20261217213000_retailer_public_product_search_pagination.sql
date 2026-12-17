drop function if exists public.search_public_medicines(text, integer);

create function public.search_public_medicines(p_query text, p_limit integer default 50, p_offset integer default 0)
returns table(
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
language sql
stable
set search_path to ''
as $function$
with search_term as (
  select
    nullif(trim(coalesce(p_query,'')),'') as term,
    nullif(regexp_replace(lower(coalesce(p_query,'')), '[^a-z0-9]+', '', 'g'),'') as normalized_term
),
candidate_products as materialized (
  select
    p.id,
    case
      when regexp_replace(lower(coalesce(p.name,'')), '[^a-z0-9]+', '', 'g') = st.normalized_term then 0
      when regexp_replace(lower(coalesce(p.name,'')), '[^a-z0-9]+', '', 'g') like st.normalized_term||'%' then 1
      when regexp_replace(lower(coalesce(b.name,'')), '[^a-z0-9]+', '', 'g') = st.normalized_term then 2
      when regexp_replace(lower(coalesce(c.name,'')), '[^a-z0-9]+', '', 'g') = st.normalized_term then 3
      else 4
    end as rank_order,
    p.name
  from public.products p
  cross join search_term st
  left join public.companies c on c.id=p.company_id
  left join public.divisions d on d.id=p.division_id
  left join public.brands b on b.id=p.brand_id
  where p.is_published=true
    and lower(coalesce(p.verification_status,'')) <> 'rejected'
    and st.term is not null
    and st.normalized_term is not null
    and (
      p.name ilike '%'||st.term||'%'
      or coalesce(p.composition,'') ilike '%'||st.term||'%'
      or coalesce(p.generic_name,'') ilike '%'||st.term||'%'
      or coalesce(c.name,'') ilike '%'||st.term||'%'
      or coalesce(d.name,'') ilike '%'||st.term||'%'
      or coalesce(b.name,'') ilike '%'||st.term||'%'
      or regexp_replace(lower(coalesce(p.name,'')), '[^a-z0-9]+', '', 'g') like '%'||st.normalized_term||'%'
      or regexp_replace(lower(coalesce(p.composition,'')), '[^a-z0-9]+', '', 'g') like '%'||st.normalized_term||'%'
      or regexp_replace(lower(coalesce(p.generic_name,'')), '[^a-z0-9]+', '', 'g') like '%'||st.normalized_term||'%'
      or regexp_replace(lower(coalesce(c.name,'')), '[^a-z0-9]+', '', 'g') like '%'||st.normalized_term||'%'
      or regexp_replace(lower(coalesce(d.name,'')), '[^a-z0-9]+', '', 'g') like '%'||st.normalized_term||'%'
      or regexp_replace(lower(coalesce(b.name,'')), '[^a-z0-9]+', '', 'g') like '%'||st.normalized_term||'%'
      or exists (
        select 1
        from public.product_ingredients pi2
        join public.active_ingredients ai2 on ai2.id=pi2.ingredient_id
        where pi2.product_id=p.id
          and pi2.verification_status='verified'
          and ai2.verification_status='verified'
          and (
            ai2.name ilike '%'||st.term||'%'
            or ai2.normalized_name ilike '%'||lower(st.term)||'%'
            or concat_ws(' ',ai2.name,pi2.strength_value::text,pi2.strength_unit,pi2.salt_form) ilike '%'||st.term||'%'
            or regexp_replace(lower(coalesce(ai2.name,'')), '[^a-z0-9]+', '', 'g') like '%'||st.normalized_term||'%'
            or regexp_replace(lower(coalesce(ai2.normalized_name,'')), '[^a-z0-9]+', '', 'g') like '%'||st.normalized_term||'%'
          )
      )
      or (
        select bool_and(
          regexp_replace(
            lower(concat_ws(' ',p.name,p.composition,p.generic_name,c.name,d.name,b.name)),
            '[^a-z0-9]+','','g'
          ) like '%'||regexp_replace(lower(token), '[^a-z0-9]+','','g')||'%'
        )
        from regexp_split_to_table(st.term, '\s+') as token
        where regexp_replace(lower(token), '[^a-z0-9]+','','g') <> ''
      )
    )
  order by rank_order,p.name
  limit greatest(1,least(coalesce(p_limit,50),100))
  offset greatest(0,coalesce(p_offset,0))
)
select
  p.id,p.name,coalesce(c.name,''),coalesce(d.name,''),coalesce(b.name,''),
  p.dosage_form,p.release_type,p.composition,p.strength_value,p.strength_unit,p.strength_text,
  p.generic_name,p.product_variant,p.verification_status,
  coalesce(ingredients.items,'[]'::jsonb),'product'::text
from candidate_products cp
join public.products p on p.id=cp.id
left join public.companies c on c.id=p.company_id
left join public.divisions d on d.id=p.division_id
left join public.brands b on b.id=p.brand_id
left join lateral (
  select jsonb_agg(jsonb_build_object(
    'ingredient_id',pi.ingredient_id,
    'ingredient_name',ai.name,
    'strength_value',pi.strength_value,
    'strength_unit',pi.strength_unit,
    'salt_form',pi.salt_form,
    'strength_basis',pi.strength_basis,
    'verification_status',pi.verification_status
  ) order by pi.sort_order,ai.name) as items
  from public.product_ingredients pi
  join public.active_ingredients ai on ai.id=pi.ingredient_id
  where pi.product_id=p.id
    and pi.verification_status='verified'
    and ai.verification_status='verified'
) ingredients on true
order by cp.rank_order,p.name;
$function$;


revoke all on function public.search_public_medicines(text, integer, integer) from public;
grant execute on function public.search_public_medicines(text, integer, integer) to anon, authenticated;
