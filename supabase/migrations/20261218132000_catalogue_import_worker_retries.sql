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
      status=case
        when p_pause then 'paused'
        when status='paused' and processed_rows<total_rows then 'uploaded'
        when status='paused' and processed_rows>=total_rows then 'in_progress'
        else status end
  where id=p_session_id returning * into v_session;
  return v_session;
end;
$$;

create or replace function public.retry_distributor_catalogue_import_session(p_session_id uuid)
returns public.distributor_catalogue_import_sessions
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare v_session public.distributor_catalogue_import_sessions;
begin
  select * into v_session from public.distributor_catalogue_import_sessions where id=p_session_id for update;
  if not found then raise exception 'Import session not found'; end if;
  if auth.uid() is null or not (private.is_admin() or private.is_account_member(v_session.account_id)) then raise exception 'Import session access denied'; end if;
  if v_session.status<>'failed' then raise exception 'Only failed import sessions can be retried'; end if;
  update public.distributor_catalogue_import_sessions
  set status=case when processed_rows<total_rows then 'uploaded' else 'ready_for_review' end,
      worker_last_error=null,last_saved_at=now(),updated_at=now()
  where id=p_session_id returning * into v_session;
  return v_session;
end;
$$;

create or replace function private.process_distributor_catalogue_import_queue_safely()
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare v_count integer:=0;
begin
  v_count:=private.process_distributor_catalogue_import_queue();
  return v_count;
exception when others then
  update public.distributor_catalogue_import_sessions
  set status='failed',worker_last_error=left(sqlerrm,1000),updated_at=now()
  where status in ('uploaded','processing');
  return 0;
end;
$$;

revoke all on function public.retry_distributor_catalogue_import_session(uuid) from public,anon;
grant execute on function public.retry_distributor_catalogue_import_session(uuid) to authenticated;
revoke all on function private.process_distributor_catalogue_import_queue_safely() from public,anon,authenticated;
grant execute on function private.process_distributor_catalogue_import_queue_safely() to postgres;

do $$
declare v_job bigint;
begin
  for v_job in select jobid from cron.job where jobname='process-distributor-catalogue-imports' loop
    perform cron.unschedule(v_job);
  end loop;
  perform cron.schedule('process-distributor-catalogue-imports','* * * * *',
    'select private.process_distributor_catalogue_import_queue_safely();');
end $$;
