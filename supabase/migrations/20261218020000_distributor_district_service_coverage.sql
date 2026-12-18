-- District-wide distributor delivery coverage, retaining exact-PIN exceptions.
alter table public.distributor_service_areas alter column pincode drop not null;
alter table public.distributor_service_areas drop constraint if exists distributor_service_areas_account_id_pincode_key;
create unique index if not exists distributor_service_areas_account_pincode_unique on public.distributor_service_areas(account_id,pincode) where coverage_scope='pincode' and pincode is not null;
create unique index if not exists distributor_service_areas_account_district_unique on public.distributor_service_areas(account_id,lower(trim(district_name)),lower(trim(state_name))) where coverage_scope='district';

drop policy if exists distributor_service_areas_member_insert on public.distributor_service_areas;
create policy distributor_service_areas_member_insert on public.distributor_service_areas for insert to authenticated
with check (
 (private.is_account_member(account_id) or exists(select 1 from public.distributor_accounts a where a.id=distributor_service_areas.account_id and a.created_by=auth.uid()))
 and verification_status='self_declared'
 and coverage_scope in ('pincode','district')
 and exists(select 1 from public.distributor_accounts a where a.id=distributor_service_areas.account_id and a.account_status in ('pending','approved'))
 and (
   (coverage_scope='pincode' and pincode ~ '^[0-9]{6}$' and exists(select 1 from public.postal_pincode_directory pd where pd.pincode=distributor_service_areas.pincode and pd.mapping_status='unambiguous'))
   or
   (coverage_scope='district' and pincode is null and exists(select 1 from public.postal_pincode_directory pd where lower(trim(pd.district_name))=lower(trim(distributor_service_areas.district_name)) and lower(trim(pd.state_name))=lower(trim(distributor_service_areas.state_name)) and pd.mapping_status='unambiguous'))
 )
);

drop policy if exists distributor_service_areas_member_select on public.distributor_service_areas;
create policy distributor_service_areas_member_select on public.distributor_service_areas for select to authenticated
using (private.is_admin() or private.is_account_member(account_id) or exists(select 1 from public.distributor_accounts a where a.id=distributor_service_areas.account_id and a.created_by=auth.uid()));
drop policy if exists distributor_service_areas_member_delete on public.distributor_service_areas;
create policy distributor_service_areas_member_delete on public.distributor_service_areas for delete to authenticated
using (private.is_account_member(account_id) or exists(select 1 from public.distributor_accounts a where a.id=distributor_service_areas.account_id and a.created_by=auth.uid()));

drop policy if exists postal_pincode_directory_authenticated_read on public.postal_pincode_directory;
create policy postal_pincode_directory_authenticated_read on public.postal_pincode_directory for select to authenticated using (true);

create or replace function public.list_verified_service_area_districts()
returns table(district_name text,state_name text,pincode_count bigint)
language sql stable security invoker set search_path=pg_catalog,public as $$
 select min(pd.district_name),min(pd.state_name),count(distinct pd.pincode)
 from public.postal_pincode_directory pd
 where pd.mapping_status='unambiguous'
 group by lower(trim(pd.district_name)),lower(trim(pd.state_name))
 order by min(pd.state_name),min(pd.district_name);
$$;
revoke all on function public.list_verified_service_area_districts() from public,anon;
grant execute on function public.list_verified_service_area_districts() to authenticated;

drop policy if exists distributor_service_areas_admin_insert on public.distributor_service_areas;
create policy distributor_service_areas_admin_insert on public.distributor_service_areas for insert to authenticated
with check (
 private.has_admin_role(array['admin','data_manager','distributor_manager'])
 and verification_status='approved'
 and coverage_scope in ('pincode','district')
 and exists(select 1 from public.distributor_accounts a where a.id=distributor_service_areas.account_id)
 and (
   (coverage_scope='pincode' and pincode ~ '^[0-9]{6}$' and exists(select 1 from public.postal_pincode_directory pd where pd.pincode=distributor_service_areas.pincode and pd.mapping_status='unambiguous'))
   or
   (coverage_scope='district' and pincode is null and exists(select 1 from public.postal_pincode_directory pd where lower(trim(pd.district_name))=lower(trim(distributor_service_areas.district_name)) and lower(trim(pd.state_name))=lower(trim(distributor_service_areas.state_name)) and pd.mapping_status='unambiguous'))
 )
);

-- Permit verified district rows while preserving strict six-digit PIN checks.
create or replace function public.enforce_distributor_postal_pin()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 v_pin text;v_district text;v_state text;v_mapping_count integer;
begin
 if TG_TABLE_NAME='distributor_service_areas' and NEW.coverage_scope='district' then
  if NEW.pincode is not null then raise exception 'District coverage must not contain a single PIN code'; end if;
  select min(district_name),min(state_name),count(distinct lower(trim(district_name))||'|'||lower(trim(state_name)))
  into v_district,v_state,v_mapping_count
  from public.postal_pincode_directory
  where lower(trim(district_name))=lower(trim(coalesce(NEW.district_name,'')))
    and lower(trim(state_name))=lower(trim(coalesce(NEW.state_name,'')))
    and mapping_status='unambiguous';
  if coalesce(v_mapping_count,0)=0 then raise exception 'District was not found in the verified postal directory'; end if;
  if v_mapping_count>1 then raise exception 'District has ambiguous postal mappings and requires manual verification'; end if;
  NEW.pincode:=null;NEW.district_name:=v_district;NEW.state_name:=v_state;
  return NEW;
 end if;
 if TG_TABLE_NAME='distributor_accounts' then
  v_pin:=regexp_replace(coalesce(NEW.business_pincode::text,''),'[^0-9]','','g');
 else
  v_pin:=regexp_replace(coalesce(NEW.pincode::text,''),'[^0-9]','','g');
 end if;
 if v_pin !~ '^[0-9]{6}$' then raise exception 'Enter a valid six-digit PIN code'; end if;
 select min(district_name),min(state_name),count(distinct lower(trim(district_name))||'|'||lower(trim(state_name)))
 into v_district,v_state,v_mapping_count
 from public.postal_pincode_directory where pincode=v_pin and mapping_status='unambiguous';
 if coalesce(v_mapping_count,0)=0 then raise exception 'PIN code % was not found in the verified postal directory',v_pin; end if;
 if v_mapping_count>1 then raise exception 'PIN code % has multiple postal mappings and requires manual verification',v_pin; end if;
 if TG_TABLE_NAME='distributor_accounts' then
  NEW.business_pincode:=v_pin;NEW.business_district_name:=v_district;NEW.business_state_name:=v_state;
 else
  NEW.pincode:=v_pin;NEW.district_name:=v_district;NEW.state_name:=v_state;
 end if;
 return NEW;
end;
$$;
