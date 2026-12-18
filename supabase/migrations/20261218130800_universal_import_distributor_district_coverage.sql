-- Import district-only distributor coverage from verified postal district/state pairs.
alter table public.distributor_service_areas add column if not exists source_import_batch_id uuid references public.universal_import_batches(id) on delete set null;
alter table public.distributor_service_areas add column if not exists source_row_number integer check (source_row_number is null or source_row_number>0);
create or replace function public.admin_import_distributor_districts(p_account_id uuid,p_batch_id uuid,p_rows jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_user uuid:=auth.uid();v_row jsonb;v_district text;v_state text;v_district_id uuid;v_state_id uuid;v_count integer;v_inserted integer:=0;v_duplicates integer:=0;v_row_number integer;
begin
 if v_user is null or not private.has_admin_role(array['admin','data_manager','distributor_manager']) then raise exception 'Administrator permission required' using errcode='42501'; end if;
 if not exists(select 1 from public.distributor_accounts where id=p_account_id) then raise exception 'Selected distributor was not found'; end if;
 if not exists(select 1 from public.universal_import_batches where id=p_batch_id and import_profile='distributor_coverage' and status='review') then raise exception 'Coverage import batch is not ready'; end if;
 if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)>5000 then raise exception 'Provide up to 5,000 district rows'; end if;
 for v_row in select value from jsonb_array_elements(p_rows) loop
  v_row_number:=nullif(v_row->>'row_number','')::integer;
  v_district:=nullif(trim(v_row->>'district_name'),'');v_state:=nullif(trim(v_row->>'state_name'),'');
  if v_district is null or v_state is null then raise exception 'Row % requires both district and state',coalesce(v_row_number,0); end if;
  select min(pd.district_name),min(pd.state_name),count(distinct lower(trim(pd.district_name))||'|'||lower(trim(pd.state_name)))
   into v_district,v_state,v_count from public.postal_pincode_directory pd
   where lower(trim(pd.district_name))=lower(trim(v_district)) and lower(trim(pd.state_name))=lower(trim(v_state)) and pd.mapping_status='unambiguous';
  if coalesce(v_count,0)=0 then raise exception 'Row % district/state pair is not in the verified postal directory: %, %',coalesce(v_row_number,0),v_district,v_state; end if;
  if v_count>1 then raise exception 'Row % has ambiguous district/state mapping: %, %',coalesce(v_row_number,0),v_district,v_state; end if;
  select id into v_state_id from public.location_states where lower(trim(name))=lower(trim(v_state)) limit 1;
  if v_state_id is null then insert into public.location_states(name,code,is_active) values(v_state,null,true) returning id into v_state_id; end if;
  select id into v_district_id from public.location_districts where state_id=v_state_id and lower(trim(name))=lower(trim(v_district)) limit 1;
  if v_district_id is null then insert into public.location_districts(state_id,name) values(v_state_id,v_district) returning id into v_district_id; end if;
  insert into public.distributor_service_areas(account_id,pincode,district_id,state_id,district_name,state_name,verification_status,coverage_scope,source_import_batch_id,source_row_number)
  values(p_account_id,null,v_district_id,v_state_id,v_district,v_state,'pending','district',p_batch_id,v_row_number)
  on conflict do nothing;
  get diagnostics v_count=row_count;
  if v_count=1 then v_inserted:=v_inserted+1; else v_duplicates:=v_duplicates+1; end if;
 end loop;
 return jsonb_build_object('inserted_rows',v_inserted,'duplicate_rows',v_duplicates,'verification_status','pending','coverage_scope','district');
end $$;
revoke all on function public.admin_import_distributor_districts(uuid,uuid,jsonb) from public,anon;
grant execute on function public.admin_import_distributor_districts(uuid,uuid,jsonb) to authenticated;