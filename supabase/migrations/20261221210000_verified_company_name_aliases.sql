-- Verified former legal names are aliases of the same legal entity, not hierarchy links.
create table if not exists public.company_name_aliases (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  alias_name text not null check (length(btrim(alias_name)) between 2 and 180),
  normalized_name text not null check (length(btrim(normalized_name)) between 2 and 180),
  alias_type text not null check (alias_type in ('former_legal_name','trading_name','known_alias')),
  source_url text not null check (source_url ~* '^https?://'),
  verification_status text not null default 'unverified' check (verification_status in ('unverified','verified','rejected')),
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint company_name_aliases_verified_audit check (
    (verification_status = 'verified' and verified_by is not null and verified_at is not null)
    or verification_status <> 'verified'
  )
);

-- Deliberately allow the same alias to point to multiple companies; resolution must detect collisions.
create index if not exists company_name_aliases_normalized_verified_idx
  on public.company_name_aliases(normalized_name, alias_type)
  where verification_status = 'verified';
create index if not exists company_name_aliases_company_idx
  on public.company_name_aliases(company_id);
create unique index if not exists company_name_aliases_company_normalized_type_idx
  on public.company_name_aliases(company_id,normalized_name,alias_type);

alter table public.company_name_aliases enable row level security;
revoke all on public.company_name_aliases from public, anon, authenticated;
grant select, insert, update on public.company_name_aliases to authenticated;
drop policy if exists company_name_aliases_admin_select on public.company_name_aliases;
create policy company_name_aliases_admin_select on public.company_name_aliases
  for select to authenticated using ((select private.is_admin()));
drop policy if exists company_name_aliases_admin_insert on public.company_name_aliases;
create policy company_name_aliases_admin_insert on public.company_name_aliases
  for insert to authenticated with check ((select private.is_admin()));
drop policy if exists company_name_aliases_admin_update on public.company_name_aliases;
create policy company_name_aliases_admin_update on public.company_name_aliases
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create or replace function public.admin_set_company_name_alias_verification(
  p_alias_id uuid,
  p_status text
)
returns public.company_name_aliases
language plpgsql
security definer
set search_path=public,private
as $$
declare
  v_alias public.company_name_aliases;
begin
  if not private.is_admin() then raise exception 'Administrator access required'; end if;
  if p_status not in ('verified','rejected','unverified') then
    raise exception 'Invalid alias verification status';
  end if;
  update public.company_name_aliases
  set verification_status=p_status,
      verified_by=case when p_status='verified' then auth.uid() else null end,
      verified_at=case when p_status='verified' then now() else null end,
      updated_at=now()
  where id=p_alias_id
  returning * into v_alias;
  if not found then raise exception 'Company alias not found'; end if;
  return v_alias;
end;
$$;
revoke all on function public.admin_set_company_name_alias_verification(uuid,text) from public,anon;
grant execute on function public.admin_set_company_name_alias_verification(uuid,text) to authenticated;
