-- District-wide distributor delivery coverage, retaining exact-PIN exceptions.
alter table public.distributor_service_areas alter column pincode drop not null;
alter table public.distributor_service_areas drop constraint if exists distributor_service_areas_account_id_pincode_key;
create unique index if not exists distributor_service_areas_account_pincode_unique on public.distributor_service_areas(account_id,pincode) where coverage_scope='pincode' and pincode is not null;
create unique index if not exists distributor_service_areas_account_district_unique on public.distributor_service_areas(account_id,lower(trim(district_name)),lower(trim(state_name))) where coverage_scope='district';

drop policy if exists distributor_service_areas_member_insert on public.distributor_service_areas;
create policy distributor_service_areas_member_insert on public.distributor_service_areas for insert to authenticated
with check (
 private.is_account_member(account_id)
 and verification_status='self_declared'
 and coverage_scope in ('pincode','district')
 and exists(select 1 from public.distributor_accounts a where a.id=distributor_service_areas.account_id and a.account_status in ('pending','approved'))
 and (
   (coverage_scope='pincode' and pincode ~ '^[0-9]{6}$' and exists(select 1 from public.postal_pincode_directory pd where pd.pincode=distributor_service_areas.pincode and pd.mapping_status='unambiguous'))
   or
   (coverage_scope='district' and pincode is null and exists(select 1 from public.postal_pincode_directory pd where lower(trim(pd.district_name))=lower(trim(distributor_service_areas.district_name)) and lower(trim(pd.state_name))=lower(trim(distributor_service_areas.state_name)) and pd.mapping_status='unambiguous'))
 )
);

create or replace function public.list_verified_service_area_districts()
returns table(district_name text,state_name text,pincode_count bigint)
language plpgsql security definer set search_path=pg_catalog,public,private as $$
begin
 if auth.uid() is null then raise exception 'Sign in to view verified districts'; end if;
 return query
 select min(pd.district_name),min(pd.state_name),count(distinct pd.pincode)
 from public.postal_pincode_directory pd
 where pd.mapping_status='unambiguous'
 group by lower(trim(pd.district_name)),lower(trim(pd.state_name))
 order by min(pd.state_name),min(pd.district_name);
end;
$$;

create or replace function public.add_my_distributor_service_district(p_account_id uuid,p_district_name text,p_state_name text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_district text;v_state text;v_count bigint;v_id uuid;
begin
 if auth.uid() is null then raise exception 'Sign in to add a service district'; end if;
 if not private.is_account_member(p_account_id) then raise exception 'You do not have access to this distributor account' using errcode='42501'; end if;
 if not exists(select 1 from public.distributor_accounts a where a.id=p_account_id and a.account_status in ('pending','approved')) then raise exception 'Distributor account is not eligible to manage service areas'; end if;
 select min(pd.district_name),min(pd.state_name),count(distinct pd.pincode)
 into v_district,v_state,v_count
 from public.postal_pincode_directory pd
 where pd.mapping_status='unambiguous'
 and lower(trim(pd.district_name))=lower(trim(coalesce(p_district_name,'')))
 and lower(trim(pd.state_name))=lower(trim(coalesce(p_state_name,'')))
 group by lower(trim(pd.district_name)),lower(trim(pd.state_name));
 if coalesce(v_count,0)=0 then raise exception 'Select a district from the verified postal directory'; end if;
 insert into public.distributor_service_areas(account_id,pincode,district_name,state_name,verification_status,coverage_scope)
 values(p_account_id,null,v_district,v_state,'self_declared','district')
 on conflict do nothing returning id into v_id;
 if v_id is null then raise exception 'This district is already in your service areas'; end if;
 return jsonb_build_object('id',v_id,'district_name',v_district,'state_name',v_state,'pincode_count',v_count,'coverage_scope','district','verification_status','self_declared');
end;
$$;

create or replace function public.admin_add_distributor_service_district(p_account_id uuid,p_district_name text,p_state_name text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_district text;v_state text;v_count bigint;v_id uuid;v_user uuid:=auth.uid();
begin
 if v_user is null or not private.has_admin_role(array['admin','data_manager','distributor_manager']) then raise exception 'Administrator permission required' using errcode='42501'; end if;
 if not exists(select 1 from public.distributor_accounts a where a.id=p_account_id) then raise exception 'Selected distributor was not found'; end if;
 select min(pd.district_name),min(pd.state_name),count(distinct pd.pincode)
 into v_district,v_state,v_count
 from public.postal_pincode_directory pd
 where pd.mapping_status='unambiguous'
 and lower(trim(pd.district_name))=lower(trim(coalesce(p_district_name,'')))
 and lower(trim(pd.state_name))=lower(trim(coalesce(p_state_name,'')))
 group by lower(trim(pd.district_name)),lower(trim(pd.state_name));
 if coalesce(v_count,0)=0 then raise exception 'District not found in the verified postal directory'; end if;
 insert into public.distributor_service_areas(account_id,pincode,district_name,state_name,verification_status,coverage_scope,reviewed_at,reviewed_by)
 values(p_account_id,null,v_district,v_state,'approved','district',now(),v_user)
 on conflict do nothing returning id into v_id;
 if v_id is null then raise exception 'This district is already registered'; end if;
 return jsonb_build_object('id',v_id,'district_name',v_district,'state_name',v_state,'pincode_count',v_count,'coverage_scope','district','verification_status','approved');
end;
$$;

revoke all on function public.list_verified_service_area_districts() from public,anon;
revoke all on function public.add_my_distributor_service_district(uuid,text,text) from public,anon;
revoke all on function public.admin_add_distributor_service_district(uuid,text,text) from public,anon;
grant execute on function public.list_verified_service_area_districts() to authenticated;
grant execute on function public.add_my_distributor_service_district(uuid,text,text) to authenticated;
grant execute on function public.admin_add_distributor_service_district(uuid,text,text) to authenticated;