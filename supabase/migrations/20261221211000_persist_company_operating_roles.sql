-- Persist company operating roles separately from corporate hierarchy links.
alter table public.companies
  add column if not exists company_type text not null default 'unknown';

alter table public.companies
  drop constraint if exists companies_company_type_check;
alter table public.companies
  add constraint companies_company_type_check
  check (company_type in (
    'manufacturer',
    'legal_manufacturer',
    'marketing_authorization_holder',
    'parent_company',
    'subsidiary',
    'distributor',
    'cfa',
    'division',
    'brand_owner',
    'unknown'
  ));

create index if not exists companies_company_type_idx
  on public.companies(company_type);

create or replace function private.apply_imported_company_operating_role()
returns trigger
language plpgsql
security definer
set search_path=public,private
as $$
declare
  v_role text;
begin
  if new.row_status <> 'imported'
     or new.imported_entity_type <> 'company'
     or new.imported_entity_id is null then
    return new;
  end if;

  v_role := regexp_replace(lower(coalesce(new.mapped_record->>'company_type','')),'[^a-z]','','g');
  v_role := case v_role
    when 'manufacturer' then 'manufacturer'
    when 'legalmanufacturer' then 'legal_manufacturer'
    when 'marketingauthorizationholder' then 'marketing_authorization_holder'
    when 'mah' then 'marketing_authorization_holder'
    when 'parent' then 'parent_company'
    when 'parentcompany' then 'parent_company'
    when 'subsidiary' then 'subsidiary'
    when 'distributor' then 'distributor'
    when 'cfa' then 'cfa'
    when 'carryingandforwardingagent' then 'cfa'
    when 'division' then 'division'
    when 'brand' then 'brand_owner'
    when 'brandowner' then 'brand_owner'
    else 'unknown'
  end;

  if v_role <> 'unknown' then
    update public.companies
      set company_type=v_role
      where id=new.imported_entity_id
        and company_type='unknown';
  end if;

  return new;
end;
$$;

drop trigger if exists universal_import_company_operating_role on public.universal_import_rows;
create trigger universal_import_company_operating_role
after update of row_status, imported_entity_type, imported_entity_id
on public.universal_import_rows
for each row
execute function private.apply_imported_company_operating_role();

revoke all on function private.apply_imported_company_operating_role() from public,anon,authenticated;
