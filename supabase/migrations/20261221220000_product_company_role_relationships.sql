-- A product may have distinct legal manufacturer, marketer, MAH, brand owner and division ownership.
-- Keep the existing products.company_id as the catalogue's current company association;
-- this relation table records explicitly evidenced product-level legal/commercial roles.
create table if not exists public.product_company_roles (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete restrict,
  company_id uuid not null references public.companies(id) on delete restrict,
  role text not null check (role in (
    'legal_manufacturer',
    'marketing_authorization_holder',
    'marketer',
    'brand_owner',
    'division_owner',
    'contract_manufacturer',
    'packager'
  )),
  division_id uuid references public.divisions(id) on delete restrict,
  brand_id uuid references public.brands(id) on delete restrict,
  is_primary boolean not null default false,
  source_url text not null check (source_url ~* '^https?://'),
  evidence_note text,
  verification_status text not null default 'unverified'
    check (verification_status in ('unverified','pending','verified','rejected')),
  effective_from date,
  effective_to date,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_company_roles_dates check (effective_to is null or effective_from is null or effective_to >= effective_from),
  constraint product_company_roles_verified_audit check (
    (verification_status='verified' and verified_by is not null and verified_at is not null)
    or verification_status<>'verified'
  )
);

create index if not exists product_company_roles_product_idx
  on public.product_company_roles(product_id,role,verification_status);
create index if not exists product_company_roles_company_idx
  on public.product_company_roles(company_id,role);
create unique index if not exists product_company_roles_unique_relation_idx
  on public.product_company_roles(product_id,company_id,role,coalesce(division_id,'00000000-0000-0000-0000-000000000000'::uuid),coalesce(brand_id,'00000000-0000-0000-0000-000000000000'::uuid));
create unique index if not exists product_company_roles_one_verified_primary_idx
  on public.product_company_roles(product_id,role)
  where is_primary and verification_status='verified';

alter table public.product_company_roles enable row level security;
revoke all on public.product_company_roles from public,anon,authenticated;
grant select,insert,update on public.product_company_roles to authenticated;
drop policy if exists product_company_roles_admin_select on public.product_company_roles;
create policy product_company_roles_admin_select on public.product_company_roles
  for select to authenticated using ((select private.is_admin()));
drop policy if exists product_company_roles_admin_insert on public.product_company_roles;
create policy product_company_roles_admin_insert on public.product_company_roles
  for insert to authenticated with check ((select private.is_admin()));
drop policy if exists product_company_roles_admin_update on public.product_company_roles;
create policy product_company_roles_admin_update on public.product_company_roles
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create or replace function public.admin_upsert_product_company_role(
  p_product_id uuid,
  p_company_id uuid,
  p_role text,
  p_source_url text,
  p_evidence_note text default null,
  p_division_id uuid default null,
  p_brand_id uuid default null,
  p_is_primary boolean default false,
  p_effective_from date default null,
  p_effective_to date default null
)
returns public.product_company_roles
language plpgsql
security definer
set search_path=public,private
as $$
declare
  v_role public.product_company_roles;
  v_existing_id uuid;
begin
  if not private.is_admin() then raise exception 'Administrator access required'; end if;
  if p_role not in ('legal_manufacturer','marketing_authorization_holder','marketer','brand_owner','division_owner','contract_manufacturer','packager') then
    raise exception 'Unsupported product-company role';
  end if;
  if p_source_url !~* '^https?://' then raise exception 'A public evidence URL is required'; end if;
  if p_effective_to is not null and p_effective_from is not null and p_effective_to<p_effective_from then
    raise exception 'Effective-to date cannot precede effective-from date';
  end if;
  if not exists(select 1 from public.products where id=p_product_id) then raise exception 'Product not found'; end if;
  if not exists(select 1 from public.companies where id=p_company_id) then raise exception 'Company not found'; end if;
  if p_division_id is not null and not exists(
    select 1 from public.divisions where id=p_division_id and company_id=p_company_id
  ) then raise exception 'Selected division does not belong to the selected company'; end if;
  if p_brand_id is not null and not exists(
    select 1 from public.brands where id=p_brand_id and company_id=p_company_id
  ) then raise exception 'Selected brand does not belong to the selected company'; end if;

  select id into v_existing_id
  from public.product_company_roles
  where product_id=p_product_id and company_id=p_company_id and role=p_role
    and coalesce(division_id,'00000000-0000-0000-0000-000000000000'::uuid)=coalesce(p_division_id,'00000000-0000-0000-0000-000000000000'::uuid)
    and coalesce(brand_id,'00000000-0000-0000-0000-000000000000'::uuid)=coalesce(p_brand_id,'00000000-0000-0000-0000-000000000000'::uuid)
  limit 1;

  if v_existing_id is null then
    insert into public.product_company_roles(
      product_id,company_id,role,source_url,evidence_note,division_id,brand_id,is_primary,
      verification_status,effective_from,effective_to,created_by
    ) values (
      p_product_id,p_company_id,p_role,p_source_url,nullif(btrim(p_evidence_note),''),p_division_id,p_brand_id,
      coalesce(p_is_primary,false),'unverified',p_effective_from,p_effective_to,auth.uid()
    ) returning * into v_role;
  else
    update public.product_company_roles
    set source_url=p_source_url,evidence_note=nullif(btrim(p_evidence_note),''),
        is_primary=coalesce(p_is_primary,false),effective_from=p_effective_from,effective_to=p_effective_to,
        updated_at=now()
    where id=v_existing_id returning * into v_role;
  end if;
  return v_role;
end;
$$;
revoke all on function public.admin_upsert_product_company_role(uuid,uuid,text,text,text,uuid,uuid,boolean,date,date) from public,anon;
grant execute on function public.admin_upsert_product_company_role(uuid,uuid,text,text,text,uuid,uuid,boolean,date,date) to authenticated;

create or replace function public.admin_set_product_company_role_verification(
  p_role_id uuid,
  p_status text
)
returns public.product_company_roles
language plpgsql
security definer
set search_path=public,private
as $$
declare v_role public.product_company_roles;
begin
  if not private.is_admin() then raise exception 'Administrator access required'; end if;
  if p_status not in ('verified','rejected','unverified','pending') then raise exception 'Invalid verification status'; end if;
  if p_status='verified' then
    select * into v_role from public.product_company_roles where id=p_role_id for update;
    if not found then raise exception 'Product-company role not found'; end if;
    if v_role.is_primary then
      update public.product_company_roles set is_primary=false,updated_at=now()
      where product_id=v_role.product_id and role=v_role.role and verification_status='verified' and id<>p_role_id;
    end if;
  end if;
  update public.product_company_roles
  set verification_status=p_status,
      verified_by=case when p_status='verified' then auth.uid() else null end,
      verified_at=case when p_status='verified' then now() else null end,
      updated_at=now()
  where id=p_role_id returning * into v_role;
  if not found then raise exception 'Product-company role not found'; end if;
  return v_role;
end;
$$;
revoke all on function public.admin_set_product_company_role_verification(uuid,text) from public,anon;
grant execute on function public.admin_set_product_company_role_verification(uuid,text) to authenticated;

comment on table public.product_company_roles is
  'Evidence-backed product-level company roles. Manufacturer, marketer, MAH and brand/division ownership remain separate; AI research never writes or verifies these rows.';
