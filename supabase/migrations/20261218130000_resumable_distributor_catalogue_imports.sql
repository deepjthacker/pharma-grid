-- Persistent distributor catalogue import sessions. Additive only: existing catalogue and product rows are untouched.
create table if not exists public.distributor_catalogue_import_sessions (
  id uuid primary key,
  account_id uuid not null references public.distributor_accounts(id) on delete cascade,
  created_by uuid not null references auth.users(id),
  file_name text not null,
  file_sha256 text not null,
  file_size_bytes bigint not null default 0 check (file_size_bytes >= 0),
  file_path text not null,
  total_rows integer not null check (total_rows between 1 and 10000),
  staged_rows integer not null default 0 check (staged_rows >= 0),
  processed_rows integer not null default 0 check (processed_rows >= 0),
  reviewed_rows integer not null default 0 check (reviewed_rows >= 0),
  matched_rows integer not null default 0 check (matched_rows >= 0),
  unmatched_rows integer not null default 0 check (unmatched_rows >= 0),
  status text not null default 'paused'
    check (status in ('uploaded','processing','ready_for_review','in_progress','paused','submitted','completed','failed')),
  page_size integer not null default 100 check (page_size in (50,100,200)),
  last_page integer not null default 1 check (last_page >= 1),
  last_processed_row integer not null default 0,
  last_reviewed_row integer not null default 0,
  last_saved_at timestamptz not null default now(),
  worker_last_error text,
  worker_attempts integer not null default 0,
  idempotency_key uuid not null,
  submitted_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id,file_sha256),
  unique (idempotency_key)
);

create table if not exists public.distributor_catalogue_import_rows (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.distributor_catalogue_import_sessions(id) on delete cascade,
  row_number integer not null check (row_number >= 1),
  row_hash text not null,
  original_record jsonb not null,
  product_name text not null,
  company_name text,
  strength text,
  dosage_form text,
  release_type text,
  composition text,
  product_variant text,
  pack_size text,
  mrp numeric(12,2),
  scheme text,
  match_status text not null default 'queued'
    check (match_status in ('queued','exact_match','possible_match','unmatched','company_mismatch')),
  match_candidates jsonb not null default '[]'::jsonb,
  decision text
    check (decision is null or decision in ('use_existing','propose_new_product','propose_new_company_product','skip')),
  selected_product_id uuid references public.products(id),
  proposed_company_id uuid references public.companies(id),
  proposed_company_name text,
  proposed_product_name text,
  decision_note text,
  decision_by uuid references auth.users(id),
  decision_at timestamptz,
  proposal_status text
    check (proposal_status is null or proposal_status in ('pending','approved','rejected')),
  admin_note text,
  admin_reviewed_by uuid references auth.users(id),
  admin_reviewed_at timestamptz,
  committed_catalogue_id uuid references public.distributor_product_catalogue(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(session_id,row_number)
);

create index if not exists distributor_catalogue_import_sessions_account_created_idx
  on public.distributor_catalogue_import_sessions(account_id,created_at desc,id);
create index if not exists distributor_catalogue_import_sessions_status_created_idx
  on public.distributor_catalogue_import_sessions(status,created_at);
create index if not exists distributor_catalogue_import_rows_session_page_idx
  on public.distributor_catalogue_import_rows(session_id,row_number);
create index if not exists distributor_catalogue_import_rows_session_match_idx
  on public.distributor_catalogue_import_rows(session_id,match_status,row_number);
create index if not exists distributor_catalogue_import_rows_session_decision_idx
  on public.distributor_catalogue_import_rows(session_id,decision,row_number);

alter table public.distributor_catalogue_import_sessions enable row level security;
alter table public.distributor_catalogue_import_rows enable row level security;

drop policy if exists distributor_catalogue_import_sessions_read on public.distributor_catalogue_import_sessions;
create policy distributor_catalogue_import_sessions_read on public.distributor_catalogue_import_sessions
for select to authenticated
using (private.is_admin() or private.is_account_member(account_id));

drop policy if exists distributor_catalogue_import_sessions_insert on public.distributor_catalogue_import_sessions;
create policy distributor_catalogue_import_sessions_insert on public.distributor_catalogue_import_sessions
for insert to authenticated
with check ((private.is_admin() or private.is_account_member(account_id)) and created_by = (select auth.uid()));

drop policy if exists distributor_catalogue_import_sessions_update on public.distributor_catalogue_import_sessions;
create policy distributor_catalogue_import_sessions_update on public.distributor_catalogue_import_sessions
for update to authenticated
using (private.is_admin() or (private.is_account_member(account_id) and status not in ('submitted','completed')))
with check (private.is_admin() or (private.is_account_member(account_id) and status not in ('submitted','completed')));

drop policy if exists distributor_catalogue_import_rows_read on public.distributor_catalogue_import_rows;
create policy distributor_catalogue_import_rows_read on public.distributor_catalogue_import_rows
for select to authenticated
using (exists (
  select 1 from public.distributor_catalogue_import_sessions s
  where s.id = session_id and (private.is_admin() or private.is_account_member(s.account_id))
));

drop policy if exists distributor_catalogue_import_rows_insert on public.distributor_catalogue_import_rows;
create policy distributor_catalogue_import_rows_insert on public.distributor_catalogue_import_rows
for insert to authenticated
with check (exists (
  select 1 from public.distributor_catalogue_import_sessions s
  where s.id = session_id and (private.is_admin() or private.is_account_member(s.account_id))
));

drop policy if exists distributor_catalogue_import_rows_update on public.distributor_catalogue_import_rows;
create policy distributor_catalogue_import_rows_update on public.distributor_catalogue_import_rows
for update to authenticated
using (exists (
  select 1 from public.distributor_catalogue_import_sessions s
  where s.id = session_id and (private.is_admin() or (private.is_account_member(s.account_id) and s.status not in ('submitted','completed')))
))
with check (exists (
  select 1 from public.distributor_catalogue_import_sessions s
  where s.id = session_id and (private.is_admin() or (private.is_account_member(s.account_id) and s.status not in ('submitted','completed')))
));

grant select, insert on public.distributor_catalogue_import_sessions to authenticated;
grant update (page_size,last_page,last_reviewed_row,last_saved_at,updated_at) on public.distributor_catalogue_import_sessions to authenticated;
grant select, insert on public.distributor_catalogue_import_rows to authenticated;
grant update (decision,selected_product_id,proposed_company_id,proposed_company_name,proposed_product_name,decision_note,decision_by,decision_at,proposal_status,admin_note,admin_reviewed_by,admin_reviewed_at,updated_at) on public.distributor_catalogue_import_rows to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('distributor-catalogue-imports','distributor-catalogue-imports',false,20971520,
  array['text/csv','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/octet-stream'])
on conflict (id) do nothing;

drop policy if exists distributor_catalogue_import_files_read on storage.objects;
create policy distributor_catalogue_import_files_read on storage.objects
for select to authenticated
using (
  bucket_id = 'distributor-catalogue-imports'
  and (
    private.is_admin()
    or (
      array_length(storage.foldername(name),1) >= 2
      and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
      and private.is_account_member(((storage.foldername(name))[1])::uuid)
    )
  )
);

drop policy if exists distributor_catalogue_import_files_insert on storage.objects;
create policy distributor_catalogue_import_files_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'distributor-catalogue-imports'
  and (
    private.is_admin()
    or (
      array_length(storage.foldername(name),1) >= 2
      and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
      and private.is_account_member(((storage.foldername(name))[1])::uuid)
    )
  )
);

create or replace function public.activate_distributor_catalogue_import_session(p_session_id uuid)
returns public.distributor_catalogue_import_sessions
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare v_session public.distributor_catalogue_import_sessions;
begin
  select * into v_session from public.distributor_catalogue_import_sessions where id=p_session_id for update;
  if not found then raise exception 'Import session not found'; end if;
  if auth.uid() is null or not (private.is_admin() or private.is_account_member(v_session.account_id)) then
    raise exception 'Import session access denied';
  end if;
  if (select count(*) from public.distributor_catalogue_import_rows where session_id=p_session_id) <> v_session.total_rows then
    raise exception 'Upload staging is incomplete. The session remains saved and can be resumed.';
  end if;
  update public.distributor_catalogue_import_sessions
  set status='uploaded',staged_rows=total_rows,worker_last_error=null,last_saved_at=now(),updated_at=now()
  where id=p_session_id returning * into v_session;
  return v_session;
end;
$$;

create or replace function public.save_distributor_catalogue_import_decision(
  p_row_id uuid,
  p_decision text,
  p_selected_product_id uuid default null,
  p_proposed_company_id uuid default null,
  p_proposed_company_name text default null,
  p_proposed_product_name text default null,
  p_note text default null
) returns public.distributor_catalogue_import_rows
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare v_row public.distributor_catalogue_import_rows; v_session public.distributor_catalogue_import_sessions;
begin
  select r.* into v_row
  from public.distributor_catalogue_import_rows r
  where r.id=p_row_id for update;
  if not found then raise exception 'Import row not found'; end if;
  select * into v_session from public.distributor_catalogue_import_sessions where id=v_row.session_id for update;
  if auth.uid() is null or not (private.is_admin() or private.is_account_member(v_session.account_id)) then
    raise exception 'Import row access denied';
  end if;
  if v_session.status in ('submitted','completed') and not private.is_admin() then
    raise exception 'This session has been submitted and is locked for distributor edits';
  end if;
  if p_decision not in ('use_existing','propose_new_product','propose_new_company_product','skip') then
    raise exception 'Unsupported row decision';
  end if;
  if p_decision='use_existing' then
    if p_selected_product_id is null or not exists (
      select 1 from public.products p
      where p.id=p_selected_product_id and p.is_published=true and lower(coalesce(p.verification_status,'')) <> 'rejected'
    ) then raise exception 'Select an eligible existing master product'; end if;
  elsif p_decision='propose_new_product' then
    if p_proposed_company_id is null or not exists (select 1 from public.companies c where c.id=p_proposed_company_id) then
      raise exception 'Select an existing master company for this proposal';
    end if;
    if coalesce(nullif(trim(p_proposed_product_name),''),v_row.product_name) = '' then raise exception 'Product name is required'; end if;
  elsif p_decision='propose_new_company_product' then
    if coalesce(nullif(trim(p_proposed_company_name),''),'')='' then raise exception 'Proposed company name is required'; end if;
    if coalesce(nullif(trim(p_proposed_product_name),''),v_row.product_name)='' then raise exception 'Product name is required'; end if;
  end if;
  update public.distributor_catalogue_import_rows
  set decision=p_decision,
      selected_product_id=case when p_decision='use_existing' then p_selected_product_id else null end,
      proposed_company_id=case when p_decision='propose_new_product' then p_proposed_company_id else null end,
      proposed_company_name=case when p_decision='propose_new_company_product' then trim(p_proposed_company_name) else null end,
      proposed_product_name=case when p_decision in ('propose_new_product','propose_new_company_product') then coalesce(nullif(trim(p_proposed_product_name),''),v_row.product_name) else null end,
      proposal_status=case when p_decision in ('propose_new_product','propose_new_company_product') then 'pending' else null end,
      decision_note=nullif(trim(p_note),''),
      decision_by=auth.uid(),decision_at=now(),updated_at=now()
  where id=p_row_id returning * into v_row;
  update public.distributor_catalogue_import_sessions
  set reviewed_rows=(select count(*) from public.distributor_catalogue_import_rows where session_id=v_session.id and decision is not null),
      last_reviewed_row=greatest(last_reviewed_row,v_row.row_number),
      last_saved_at=now(),updated_at=now(),
      status=case when status in ('ready_for_review','uploaded','paused') then 'in_progress' else status end
  where id=v_session.id;
  return v_row;
end;
$$;

create or replace function public.set_distributor_catalogue_import_progress(
  p_session_id uuid,p_page integer default 1,p_page_size integer default 100,p_pause boolean default false
) returns public.distributor_catalogue_import_sessions
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare v_session public.distributor_catalogue_import_sessions;
begin
  select * into v_session from public.distributor_catalogue_import_sessions where id=p_session_id for update;
  if not found then raise exception 'Import session not found'; end if;
  if auth.uid() is null or not (private.is_admin() or private.is_account_member(v_session.account_id)) then raise exception 'Import session access denied'; end if;
  if p_page<1 or p_page_size not in (50,100,200) then raise exception 'Invalid page settings'; end if;
  if v_session.status in ('submitted','completed') then raise exception 'Submitted sessions are read-only'; end if;
  update public.distributor_catalogue_import_sessions
  set last_page=p_page,page_size=p_page_size,last_saved_at=now(),updated_at=now(),
      status=case when p_pause then 'paused' when status='paused' then 'in_progress' else status end
  where id=p_session_id returning * into v_session;
  return v_session;
end;
$$;

create or replace function public.submit_distributor_catalogue_import_session(p_session_id uuid)
returns public.distributor_catalogue_import_sessions
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare v_session public.distributor_catalogue_import_sessions;
declare v_pending integer;
begin
  select * into v_session from public.distributor_catalogue_import_sessions where id=p_session_id for update;
  if not found then raise exception 'Import session not found'; end if;
  if auth.uid() is null or not (private.is_admin() or private.is_account_member(v_session.account_id)) then raise exception 'Import session access denied'; end if;
  select count(*) into v_pending from public.distributor_catalogue_import_rows where session_id=p_session_id and decision is null;
  if v_pending>0 then raise exception 'Cannot submit: % rows still need a decision',v_pending; end if;
  if v_session.status not in ('ready_for_review','in_progress','paused','uploaded') then raise exception 'This session cannot be submitted from its current status'; end if;
  update public.distributor_catalogue_import_sessions
  set status='submitted',reviewed_rows=total_rows,submitted_at=now(),last_saved_at=now(),updated_at=now()
  where id=p_session_id returning * into v_session;
  return v_session;
end;
$$;

create or replace function public.admin_review_distributor_catalogue_proposal(
  p_row_id uuid,p_decision text,p_note text default null
) returns public.distributor_catalogue_import_rows
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare v_row public.distributor_catalogue_import_rows; v_session public.distributor_catalogue_import_sessions;
declare v_company_id uuid; v_product_id uuid; v_company_name text; v_product_name text;
begin
  if auth.uid() is null or not private.is_admin() then raise exception 'Administrator permission required'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'Decision must be approved or rejected'; end if;
  select r.* into v_row from public.distributor_catalogue_import_rows r where r.id=p_row_id for update;
  if not found then raise exception 'Import row not found'; end if;
  select * into v_session from public.distributor_catalogue_import_sessions where id=v_row.session_id for update;
  if v_session.status<>'submitted' then raise exception 'Only submitted import sessions can be reviewed'; end if;
  if v_row.decision not in ('propose_new_product','propose_new_company_product') or v_row.proposal_status<>'pending' then
    raise exception 'This row has no pending product proposal';
  end if;
  if p_decision='approved' then
    v_product_name:=coalesce(nullif(trim(v_row.proposed_product_name),''),v_row.product_name);
    if v_row.decision='propose_new_company_product' then
      v_company_name:=trim(v_row.proposed_company_name);
      select c.id into v_company_id from public.companies c
      where c.normalized_name=regexp_replace(lower(v_company_name),'[^a-z0-9]','','g') limit 1;
      if v_company_id is null then
        insert into public.companies(name,normalized_name,is_published,verification_status)
        values(v_company_name,regexp_replace(lower(v_company_name),'[^a-z0-9]','','g'),false,'pending')
        returning id into v_company_id;
      end if;
    else
      v_company_id:=v_row.proposed_company_id;
    end if;
    select p.id into v_product_id from public.products p
    where p.company_id=v_company_id and p.normalized_name=regexp_replace(lower(v_product_name),'[^a-z0-9]','','g')
      and lower(coalesce(p.verification_status,''))<>'rejected' limit 1;
    if v_product_id is null then
      insert into public.products(company_id,name,normalized_name,is_published,verification_status,composition,strength_text,dosage_form,release_type,product_variant)
      values(v_company_id,v_product_name,regexp_replace(lower(v_product_name),'[^a-z0-9]','','g'),false,'pending',
        v_row.composition,v_row.strength,v_row.dosage_form,v_row.release_type,v_row.product_variant)
      returning id into v_product_id;
    end if;
    insert into public.distributor_product_catalogue(account_id,product_id,mrp,scheme,source,source_product_name,source_company_name,source_row_number,updated_by)
    values(v_session.account_id,v_product_id,v_row.mrp,v_row.scheme,'distributor_import',v_row.product_name,v_row.company_name,v_row.row_number,auth.uid())
    on conflict do nothing;
    update public.distributor_catalogue_import_rows set committed_catalogue_id=(
      select dpc.id from public.distributor_product_catalogue dpc
      where dpc.account_id=v_session.account_id and dpc.product_id=v_product_id limit 1
    ) where id=p_row_id returning * into v_row;
  end if;
  update public.distributor_catalogue_import_rows
  set proposal_status=p_decision,admin_note=nullif(trim(p_note),''),admin_reviewed_by=auth.uid(),admin_reviewed_at=now(),updated_at=now()
  where id=p_row_id returning * into v_row;
  return v_row;
end;
$$;

create or replace function public.admin_finalize_distributor_catalogue_import_session(p_session_id uuid)
returns public.distributor_catalogue_import_sessions
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare v_session public.distributor_catalogue_import_sessions; v_row record; v_pending integer;
begin
  if auth.uid() is null or not private.is_admin() then raise exception 'Administrator permission required'; end if;
  select * into v_session from public.distributor_catalogue_import_sessions where id=p_session_id for update;
  if not found or v_session.status<>'submitted' then raise exception 'Submitted import session not found'; end if;
  for v_row in
    select * from public.distributor_catalogue_import_rows
    where session_id=p_session_id and decision='use_existing' and committed_catalogue_id is null
    order by row_number
  loop
    insert into public.distributor_product_catalogue(account_id,product_id,mrp,scheme,source,source_product_name,source_company_name,source_row_number,updated_by)
    values(v_session.account_id,v_row.selected_product_id,v_row.mrp,v_row.scheme,'distributor_import',v_row.product_name,v_row.company_name,v_row.row_number,auth.uid())
    on conflict do nothing;
    update public.distributor_catalogue_import_rows r
    set committed_catalogue_id=(select d.id from public.distributor_product_catalogue d where d.account_id=v_session.account_id and d.product_id=v_row.selected_product_id limit 1),
        updated_at=now()
    where r.id=v_row.id;
  end loop;
  select count(*) into v_pending from public.distributor_catalogue_import_rows
  where session_id=p_session_id and proposal_status='pending';
  update public.distributor_catalogue_import_sessions
  set status=case when v_pending=0 then 'completed' else 'submitted' end,
      completed_at=case when v_pending=0 then now() else null end,
      last_saved_at=now(),updated_at=now()
  where id=p_session_id returning * into v_session;
  return v_session;
end;
$$;

create or replace function private.process_distributor_catalogue_import_queue()
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, private, extensions
as $$
declare v_session public.distributor_catalogue_import_sessions;
declare v_rows jsonb; v_matches jsonb; v_count integer:=0; v_row record; v_candidates jsonb;
declare v_status text;
begin
  -- The worker uses the existing, indexed product-first matcher under the dedicated
  -- super-admin identity; no distributor-supplied company is used as a search gate.
  perform set_config('request.jwt.claim.sub','cb8cb611-d164-4ca9-bc85-49b5ae4fa37d',true);
  perform set_config('request.jwt.claim.role','authenticated',true);
  for v_session in
    select * from public.distributor_catalogue_import_sessions
    where status in ('uploaded','processing')
    order by created_at
    for update skip locked
    limit 3
  loop
    update public.distributor_catalogue_import_sessions
      set status='processing',worker_attempts=worker_attempts+1,worker_last_error=null,updated_at=now()
      where id=v_session.id;
    select coalesce(jsonb_agg(jsonb_build_object(
      'row_number',r.row_number,'product_name',r.product_name,'company_name',r.company_name,
      'strength',r.strength,'dosage_form',r.dosage_form,'release_type',r.release_type,
      'composition',r.composition,'product_variant',r.product_variant,'pack_size',r.pack_size
    ) order by r.row_number),'[]'::jsonb)
    into v_rows
    from (
      select * from public.distributor_catalogue_import_rows
      where session_id=v_session.id and match_status='queued'
      order by row_number limit 100
    ) r;
    if jsonb_array_length(v_rows)>0 then
      v_matches:=public.admin_match_distributor_catalogue_rows(v_rows,15,true);
      for v_row in select value from jsonb_array_elements(v_matches)
      loop
        v_candidates:=coalesce(v_row.value->'candidates','[]'::jsonb);
        select case
          when jsonb_array_length(v_candidates)=0 then 'unmatched'
          when coalesce(v_row.value->>'company_name','')<>'' and exists(
            select 1 from jsonb_array_elements(v_candidates) c
            where regexp_replace(lower(coalesce(c->>'product_name','')),'[^a-z0-9]','','g')=
                  regexp_replace(lower(coalesce(v_row.value->>'product_name','')),'[^a-z0-9]','','g')
              and regexp_replace(lower(coalesce(c->>'company_name','')),'[^a-z0-9]','','g')<>
                  regexp_replace(lower(coalesce(v_row.value->>'company_name','')),'[^a-z0-9]','','g')
          ) then 'company_mismatch'
          when jsonb_array_length(v_candidates)=1
            and regexp_replace(lower(coalesce(v_candidates->0->>'product_name','')),'[^a-z0-9]','','g')=
                regexp_replace(lower(coalesce(v_row.value->>'product_name','')),'[^a-z0-9]','','g')
            and (coalesce(v_row.value->>'strength','')='' or coalesce(v_candidates->0->>'strength_text','')='' or regexp_replace(lower(v_row.value->>'strength'),'[^a-z0-9]','','g')=regexp_replace(lower(v_candidates->0->>'strength_text'),'[^a-z0-9]','','g'))
            and (coalesce(v_row.value->>'dosage_form','')='' or coalesce(v_candidates->0->>'dosage_form','')='' or lower(v_row.value->>'dosage_form')=lower(v_candidates->0->>'dosage_form'))
            and (coalesce(v_row.value->>'release_type','')='' or coalesce(v_candidates->0->>'release_type','')='' or lower(v_row.value->>'release_type')=lower(v_candidates->0->>'release_type'))
            then 'exact_match'
          else 'possible_match' end
        into v_status;
        update public.distributor_catalogue_import_rows r
        set match_candidates=v_candidates,match_status=v_status,updated_at=now()
        where r.session_id=v_session.id and r.row_number=(v_row.value->>'row_number')::integer;
        v_count:=v_count+1;
      end loop;
    end if;
    update public.distributor_catalogue_import_sessions s
    set processed_rows=(select count(*) from public.distributor_catalogue_import_rows r where r.session_id=s.id and r.match_status<>'queued'),
        matched_rows=(select count(*) from public.distributor_catalogue_import_rows r where r.session_id=s.id and r.match_status in ('exact_match','possible_match','company_mismatch')),
        unmatched_rows=(select count(*) from public.distributor_catalogue_import_rows r where r.session_id=s.id and r.match_status='unmatched'),
        last_processed_row=coalesce((select max(r.row_number) from public.distributor_catalogue_import_rows r where r.session_id=s.id and r.match_status<>'queued'),0),
        status=case when exists(select 1 from public.distributor_catalogue_import_rows r where r.session_id=s.id and r.match_status='queued') then 'processing' else 'ready_for_review' end,
        last_saved_at=now(),updated_at=now()
    where s.id=v_session.id;
  end loop;
  return v_count;
exception when others then
  update public.distributor_catalogue_import_sessions
  set worker_last_error=left(sqlerrm,1000),status='failed',updated_at=now()
  where status in ('uploaded','processing');
  raise;
end;
$$;

revoke all on function public.activate_distributor_catalogue_import_session(uuid) from public, anon;
revoke all on function public.save_distributor_catalogue_import_decision(uuid,text,uuid,uuid,text,text,text) from public, anon;
revoke all on function public.set_distributor_catalogue_import_progress(uuid,integer,integer,boolean) from public, anon;
revoke all on function public.submit_distributor_catalogue_import_session(uuid) from public, anon;
revoke all on function public.admin_review_distributor_catalogue_proposal(uuid,text,text) from public, anon;
revoke all on function public.admin_finalize_distributor_catalogue_import_session(uuid) from public, anon;
grant execute on function public.activate_distributor_catalogue_import_session(uuid) to authenticated;
grant execute on function public.save_distributor_catalogue_import_decision(uuid,text,uuid,uuid,text,text,text) to authenticated;
grant execute on function public.set_distributor_catalogue_import_progress(uuid,integer,integer,boolean) to authenticated;
grant execute on function public.submit_distributor_catalogue_import_session(uuid) to authenticated;
grant execute on function public.admin_review_distributor_catalogue_proposal(uuid,text,text) to authenticated;
grant execute on function public.admin_finalize_distributor_catalogue_import_session(uuid) to authenticated;
revoke all on function private.process_distributor_catalogue_import_queue() from public, anon, authenticated;
grant execute on function private.process_distributor_catalogue_import_queue() to postgres;

create extension if not exists pg_cron with schema pg_catalog;
do $$
begin
  if not exists(select 1 from cron.job where jobname='process-distributor-catalogue-imports') then
    perform cron.schedule('process-distributor-catalogue-imports','* * * * *',
      'select private.process_distributor_catalogue_import_queue();');
  end if;
end $$;
