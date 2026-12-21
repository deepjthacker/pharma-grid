-- Persist a company's operating/legal role separately from its hierarchy relationships.
alter table public.companies
  add column if not exists company_type text not null default 'unknown';

alter table public.companies
  drop constraint if exists companies_company_type_check;
alter table public.companies
  add constraint companies_company_type_check check (company_type in (
    'manufacturer','legal_manufacturer','marketing_authorization_holder',
    'parent_company','subsidiary','distributor','cfa','division','brand_owner','unknown'
  ));

create index if not exists companies_company_type_idx on public.companies(company_type);

create or replace function private.normalize_company_operating_role(p_value text)
returns text
language sql
immutable
set search_path=pg_catalog
as $$
  select case regexp_replace(lower(btrim(coalesce(p_value,''))),'[^a-z]+',' ','g')
    when 'manufacturer' then 'manufacturer'
    when 'legal manufacturer' then 'legal_manufacturer'
    when 'marketing authorization holder' then 'marketing_authorization_holder'
    when 'mah' then 'marketing_authorization_holder'
    when 'parent' then 'parent_company'
    when 'parent company' then 'parent_company'
    when 'subsidiary' then 'subsidiary'
    when 'distributor' then 'distributor'
    when 'cfa' then 'cfa'
    when 'carrying and forwarding agent' then 'cfa'
    when 'division' then 'division'
    when 'brand' then 'brand_owner'
    when 'brand owner' then 'brand_owner'
    else 'unknown'
  end
$$;

create or replace function private.apply_imported_company_operating_role()
returns trigger
language plpgsql
security definer
set search_path=public,private
as $$
declare
  v_role text;
begin
  if new.row_status='imported'
     and new.imported_entity_type='company'
     and new.imported_entity_id is not null
     and (tg_op='INSERT' or old.row_status is distinct from new.row_status
          or old.imported_entity_type is distinct from new.imported_entity_type
          or old.imported_entity_id is distinct from new.imported_entity_id) then
    v_role:=private.normalize_company_operating_role(new.mapped_record->>'company_type');
    if v_role<>'unknown' then
      update public.companies
      set company_type=v_role
      where id=new.imported_entity_id and company_type='unknown';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists universal_import_company_operating_role on public.universal_import_rows;
create trigger universal_import_company_operating_role
after insert or update of row_status,imported_entity_type,imported_entity_id
on public.universal_import_rows
for each row execute function private.apply_imported_company_operating_role();

revoke all on function private.normalize_company_operating_role(text) from public,anon,authenticated;
revoke all on function private.apply_imported_company_operating_role() from public,anon,authenticated;
