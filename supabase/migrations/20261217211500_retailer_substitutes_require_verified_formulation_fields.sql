create or replace function public.find_product_substitutes(p_product_id uuid, p_limit integer default 20)
returns table(
  product_id uuid,
  product_name text,
  company_name text,
  composition text,
  dosage_form text,
  release_type text,
  verification_status text
)
language sql
stable
set search_path to 'public'
as $function$
  with product_signatures as (
    select p.id,p.name,p.company_id,p.composition,p.dosage_form,p.release_type,p.verification_status,
      sig.signature,sig.component_count,sig.all_verified
    from public.products p
    cross join lateral (
      select
        coalesce(jsonb_agg(
          jsonb_build_array(
            pi.ingredient_id,
            case
              when lower(regexp_replace(trim(coalesce(pi.strength_unit,'')),'[^a-z0-9]+','','g')) in ('mcg','ug','microgram','micrograms') then pi.strength_value / 1000
              when lower(regexp_replace(trim(coalesce(pi.strength_unit,'')),'[^a-z0-9]+','','g')) in ('g','gram','grams') then pi.strength_value * 1000
              else pi.strength_value
            end,
            case
              when lower(regexp_replace(trim(coalesce(pi.strength_unit,'')),'[^a-z0-9]+','','g')) in ('mg','milligram','milligrams','mcg','ug','microgram','micrograms','g','gram','grams') then 'mg'
              when lower(regexp_replace(trim(coalesce(pi.strength_unit,'')),'[^a-z0-9]+','','g')) in ('iu','unit','units','u','internationalunit','internationalunits') then 'iu'
              else lower(regexp_replace(trim(coalesce(pi.strength_unit,'')),'[^a-z0-9]+','','g'))
            end,
            lower(regexp_replace(trim(coalesce(pi.salt_form,'')),'[^a-z0-9]+','','g')),
            lower(regexp_replace(trim(coalesce(pi.strength_basis,'')),'[^a-z0-9]+','','g'))
          )
          order by pi.ingredient_id,
            lower(regexp_replace(trim(coalesce(pi.salt_form,'')),'[^a-z0-9]+','','g')),
            pi.strength_value,
            lower(regexp_replace(trim(coalesce(pi.strength_unit,'')),'[^a-z0-9]+','','g')),
            lower(regexp_replace(trim(coalesce(pi.strength_basis,'')),'[^a-z0-9]+','','g'))
        ), '[]'::jsonb) as signature,
        count(pi.id)::integer as component_count,
        coalesce(bool_and(
          pi.verification_status='verified'
          and ai.verification_status='verified'
          and pi.strength_value is not null
          and nullif(trim(pi.strength_unit),'') is not null
        ),false) as all_verified
      from public.product_ingredients pi
      join public.active_ingredients ai on ai.id=pi.ingredient_id
      where pi.product_id=p.id
    ) sig
    where p.is_published=true
      and p.verification_status='verified'
      and nullif(trim(p.dosage_form),'') is not null
      and nullif(trim(p.release_type),'') is not null
  ),
  base as (
    select * from product_signatures
    where id=p_product_id and component_count>0 and all_verified
  )
  select candidate.id,candidate.name,coalesce(company.name,''),candidate.composition,
         candidate.dosage_form,candidate.release_type,candidate.verification_status
  from base
  join product_signatures candidate
    on candidate.id<>base.id
   and candidate.signature=base.signature
   and candidate.component_count=base.component_count
   and candidate.all_verified
   and lower(regexp_replace(trim(coalesce(candidate.dosage_form,'')),'[^a-z0-9]+','','g'))
       = lower(regexp_replace(trim(coalesce(base.dosage_form,'')),'[^a-z0-9]+','','g'))
   and lower(regexp_replace(trim(coalesce(candidate.release_type,'')),'[^a-z0-9]+','','g'))
       = lower(regexp_replace(trim(coalesce(base.release_type,'')),'[^a-z0-9]+','','g'))
  left join public.companies company on company.id=candidate.company_id
  order by candidate.name
  limit greatest(1,least(coalesce(p_limit,20),50));
$function$;