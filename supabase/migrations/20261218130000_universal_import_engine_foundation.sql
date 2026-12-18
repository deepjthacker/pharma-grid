-- Shared intake, mapping, validation and review foundation for all admin import profiles.
create table if not exists public.universal_import_batches (
  id uuid primary key default gen_random_uuid(),
  uploaded_by uuid not null references auth.users(id) on delete restrict default auth.uid(),
  import_profile text not null check (import_profile in ('product_master','company_directory','distributor_catalogue','distributor_coverage','directory_corrections','distributor_records')),
  file_name text not null check (length(btrim(file_name)) between 1 and 255),
  file_sha256 text not null check (file_sha256 ~ '^[a-f0-9]{64}$'),
  file_size_bytes bigint not null default 0 check (file_size_bytes >= 0 and file_size_bytes <= 52428800),
  total_rows integer not null check (total_rows > 0 and total_rows <= 250000),
  field_mapping jsonb not null default '{}'::jsonb,
  status text not null default 'uploaded' check (status in ('uploaded','mapping','validating','matching','review','ready','importing','completed','failed','cancelled')),
  staged_rows integer not null default 0 check (staged_rows >= 0),
  valid_rows integer not null default 0 check (valid_rows >= 0),
  invalid_rows integer not null default 0 check (invalid_rows >= 0),
  matched_rows integer not null default 0 check (matched_rows >= 0),
  review_rows integer not null default 0 check (review_rows >= 0),
  imported_rows integer not null default 0 check (imported_rows >= 0),
  skipped_rows integer not null default 0 check (skipped_rows >= 0),
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique(import_profile,file_sha256)
);
create table if not exists public.universal_import_rows (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.universal_import_batches(id) on delete cascade,
  row_number integer not null check (row_number > 0),
  raw_record jsonb not null default '{}'::jsonb,
  mapped_record jsonb not null default '{}'::jsonb,
  validation_errors text[] not null default '{}',
  match_candidates jsonb not null default '[]'::jsonb,
  matched_entity_type text,
  matched_entity_id uuid,
  row_status text not null default 'pending_review' check (row_status in ('pending_review','invalid','duplicate_source','matched','new_record','skipped','imported','failed')),
  review_note text,
  imported_entity_type text,
  imported_entity_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(batch_id,row_number)
);
create index if not exists universal_import_batches_created_idx on public.universal_import_batches(created_at desc);
create index if not exists universal_import_batches_profile_status_idx on public.universal_import_batches(import_profile,status,created_at desc);
create index if not exists universal_import_rows_batch_status_idx on public.universal_import_rows(batch_id,row_status,row_number);
alter table public.universal_import_batches enable row level security;
alter table public.universal_import_rows enable row level security;
revoke all on public.universal_import_batches, public.universal_import_rows from anon, authenticated;
grant select on public.universal_import_batches, public.universal_import_rows to authenticated;
drop policy if exists universal_import_batches_admin_select on public.universal_import_batches;
create policy universal_import_batches_admin_select on public.universal_import_batches for select to authenticated using ((select private.is_admin()));
drop policy if exists universal_import_rows_admin_select on public.universal_import_rows;
create policy universal_import_rows_admin_select on public.universal_import_rows for select to authenticated using (exists(select 1 from public.universal_import_batches b where b.id=batch_id and b.uploaded_by=(select auth.uid()) and (select private.is_admin())));
create or replace function public.admin_create_universal_import_batch(p_profile text,p_file_name text,p_file_sha256 text,p_file_size_bytes bigint,p_total_rows integer)
returns jsonb language plpgsql security invoker set search_path=public,private as $$
declare v_batch public.universal_import_batches;
begin
 if not private.is_admin() then raise exception 'Administrator access required'; end if;
 if p_profile not in ('product_master','company_directory','distributor_catalogue','distributor_coverage','directory_corrections','distributor_records') then raise exception 'Unsupported import profile'; end if;
 if coalesce(trim(p_file_name),'')='' or coalesce(trim(p_file_sha256),'') !~ '^[a-f0-9]{64}$' or p_file_size_bytes<0 or p_file_size_bytes>52428800 or p_total_rows<1 or p_total_rows>250000 then raise exception 'Invalid file metadata or row count'; end if;
 insert into public.universal_import_batches(uploaded_by,import_profile,file_name,file_sha256,file_size_bytes,total_rows,status)
 values(auth.uid(),p_profile,left(p_file_name,255),lower(p_file_sha256),p_file_size_bytes,p_total_rows,'mapping')
 on conflict(import_profile,file_sha256) do nothing returning * into v_batch;
 if v_batch.id is null then
  select * into v_batch from public.universal_import_batches where import_profile=p_profile and file_sha256=lower(p_file_sha256);
  return jsonb_build_object('batch_id',v_batch.id,'created',false,'status',v_batch.status,'duplicate_file',true);
 end if;
 return jsonb_build_object('batch_id',v_batch.id,'created',true,'status',v_batch.status,'duplicate_file',false);
end $$;
create or replace function public.admin_save_universal_import_mapping(p_batch_id uuid,p_mapping jsonb)
returns jsonb language plpgsql security invoker set search_path=public,private as $$
declare v_batch public.universal_import_batches;
begin
 if not private.is_admin() then raise exception 'Administrator access required'; end if;
 if jsonb_typeof(p_mapping)<>'object' or octet_length(p_mapping::text)>20000 then raise exception 'Invalid field mapping'; end if;
 update public.universal_import_batches set field_mapping=p_mapping,status='validating',updated_at=now()
 where id=p_batch_id and uploaded_by=auth.uid() and status in ('mapping','validating') returning * into v_batch;
 if not found then raise exception 'Import batch is not available for mapping'; end if;
 return jsonb_build_object('batch_id',v_batch.id,'status',v_batch.status,'field_mapping',v_batch.field_mapping);
end $$;
create or replace function public.admin_stage_universal_import_rows(p_batch_id uuid,p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path=public,private as $$
declare v_inserted integer; v_total integer; v_batch public.universal_import_batches;
begin
 if not private.is_admin() then raise exception 'Administrator access required'; end if;
 select * into v_batch from public.universal_import_batches where id=p_batch_id and uploaded_by=auth.uid() for update;
 if not found or v_batch.status not in ('validating','mapping') then raise exception 'Import batch is not accepting rows'; end if;
 if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)<1 or jsonb_array_length(p_rows)>500 then raise exception 'Stage between 1 and 500 rows per request'; end if;
 insert into public.universal_import_rows(batch_id,row_number,raw_record,mapped_record,validation_errors,match_candidates,row_status,review_note)
 select p_batch_id,x.row_number,coalesce(x.raw_record,'{}'::jsonb),coalesce(x.mapped_record,'{}'::jsonb),coalesce(x.validation_errors,'{}'::text[]),coalesce(x.match_candidates,'[]'::jsonb),
 case when cardinality(coalesce(x.validation_errors,'{}'::text[]))>0 then 'invalid' when coalesce(x.duplicate_source,false) then 'duplicate_source' else 'pending_review' end,
 case when cardinality(coalesce(x.validation_errors,'{}'::text[]))>0 then array_to_string(x.validation_errors,'; ') when coalesce(x.duplicate_source,false) then 'Repeated source identity within this batch' end
 from jsonb_to_recordset(p_rows) as x(row_number integer,raw_record jsonb,mapped_record jsonb,validation_errors text[],match_candidates jsonb,duplicate_source boolean)
 on conflict(batch_id,row_number) do nothing;
 get diagnostics v_inserted=row_count;
 select count(*) into v_total from public.universal_import_rows where batch_id=p_batch_id;
 update public.universal_import_batches set staged_rows=v_total,updated_at=now() where id=p_batch_id;
 return jsonb_build_object('inserted_rows',v_inserted,'staged_rows',v_total,'expected_rows',v_batch.total_rows);
end $$;
create or replace function public.admin_finish_universal_import_review(p_batch_id uuid)
returns jsonb language plpgsql security invoker set search_path=public,private as $$
declare v_batch public.universal_import_batches; v_total integer; v_invalid integer; v_matched integer; v_review integer;
begin
 if not private.is_admin() then raise exception 'Administrator access required'; end if;
 select * into v_batch from public.universal_import_batches where id=p_batch_id and uploaded_by=auth.uid() for update;
 if not found then raise exception 'Import batch not found'; end if;
 select count(*),count(*) filter(where row_status='invalid'),count(*) filter(where row_status='matched'),count(*) filter(where row_status in ('pending_review','new_record','duplicate_source'))
 into v_total,v_invalid,v_matched,v_review from public.universal_import_rows where batch_id=p_batch_id;
 if v_total<>v_batch.total_rows then raise exception 'Staging incomplete: expected %, found %',v_batch.total_rows,v_total; end if;
 update public.universal_import_batches set status='review',staged_rows=v_total,valid_rows=v_total-v_invalid,invalid_rows=v_invalid,matched_rows=v_matched,review_rows=v_review,updated_at=now() where id=p_batch_id;
 return jsonb_build_object('batch_id',p_batch_id,'status','review','total_rows',v_total,'valid_rows',v_total-v_invalid,'invalid_rows',v_invalid,'matched_rows',v_matched,'review_rows',v_review);
end $$;
create or replace function public.admin_set_universal_import_row_decision(p_row_id uuid,p_decision text,p_note text default null,p_matched_entity_type text default null,p_matched_entity_id uuid default null)
returns jsonb language plpgsql security invoker set search_path=public,private as $$
declare v_row public.universal_import_rows;
begin
 if not private.is_admin() then raise exception 'Administrator access required'; end if;
 if p_decision not in ('new_record','matched','skipped','pending_review') then raise exception 'Unsupported review decision'; end if;
 select r.* into v_row from public.universal_import_rows r join public.universal_import_batches b on b.id=r.batch_id where r.id=p_row_id and b.uploaded_by=auth.uid() and b.status='review' for update of r;
 if not found then raise exception 'Import row is not available for review'; end if;
 if p_decision='matched' and (p_matched_entity_type is null or p_matched_entity_id is null) then raise exception 'A matched entity type and ID are required'; end if;
 update public.universal_import_rows set row_status=p_decision,review_note=nullif(trim(p_note),''),matched_entity_type=case when p_decision='matched' then p_matched_entity_type else null end,matched_entity_id=case when p_decision='matched' then p_matched_entity_id else null end,updated_at=now() where id=p_row_id returning * into v_row;
 update public.universal_import_batches set review_rows=(select count(*) from public.universal_import_rows where batch_id=v_row.batch_id and row_status in ('pending_review','new_record','duplicate_source')),matched_rows=(select count(*) from public.universal_import_rows where batch_id=v_row.batch_id and row_status='matched'),updated_at=now() where id=v_row.batch_id;
 return jsonb_build_object('row_id',v_row.id,'row_status',v_row.row_status,'review_note',v_row.review_note);
end $$;
revoke all on function public.admin_create_universal_import_batch(text,text,text,bigint,integer) from public,anon;
revoke all on function public.admin_save_universal_import_mapping(uuid,jsonb) from public,anon;
revoke all on function public.admin_stage_universal_import_rows(uuid,jsonb) from public,anon;
revoke all on function public.admin_finish_universal_import_review(uuid) from public,anon;
revoke all on function public.admin_set_universal_import_row_decision(uuid,text,text,text,uuid) from public,anon;
grant execute on function public.admin_create_universal_import_batch(text,text,text,bigint,integer) to authenticated;
grant execute on function public.admin_save_universal_import_mapping(uuid,jsonb) to authenticated;
grant execute on function public.admin_stage_universal_import_rows(uuid,jsonb) to authenticated;
grant execute on function public.admin_finish_universal_import_review(uuid) to authenticated;
grant execute on function public.admin_set_universal_import_row_decision(uuid,text,text,text,uuid) to authenticated;
