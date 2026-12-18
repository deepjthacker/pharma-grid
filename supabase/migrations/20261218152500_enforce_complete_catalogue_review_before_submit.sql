create or replace function public.submit_distributor_catalogue_import_session(p_session_id uuid)
returns public.distributor_catalogue_import_sessions language plpgsql security definer
set search_path to 'pg_catalog','public','private'
as $function$
declare v_session public.distributor_catalogue_import_sessions; v_pending integer; v_staged integer;
begin
  select * into v_session from public.distributor_catalogue_import_sessions where id=p_session_id for update;
  if not found then raise exception 'Import session not found'; end if;
  if auth.uid() is null or not (private.is_admin() or private.is_account_member(v_session.account_id)) then raise exception 'Import session access denied'; end if;
  if v_session.staged_rows<v_session.total_rows or v_session.processed_rows<v_session.total_rows then raise exception 'Cannot submit: file staging or background matching is not complete'; end if;
  select count(*) into v_staged from public.distributor_catalogue_import_rows where session_id=p_session_id;
  if v_staged<>v_session.total_rows then raise exception 'Cannot submit: expected % staged rows but found %',v_session.total_rows,v_staged; end if;
  select count(*) into v_pending from public.distributor_catalogue_import_rows where session_id=p_session_id and decision is null;
  if v_pending>0 then raise exception 'Cannot submit: % rows still need a decision',v_pending; end if;
  if v_session.status not in ('ready_for_review','in_progress','paused','uploaded') then raise exception 'This session cannot be submitted from its current status'; end if;
  update public.distributor_catalogue_import_sessions set status='submitted',reviewed_rows=total_rows,submitted_at=now(),last_saved_at=now(),updated_at=now()
  where id=p_session_id returning * into v_session;
  return v_session;
end;
$function$;

create or replace function public.admin_finalize_distributor_catalogue_import_session(p_session_id uuid)
returns public.distributor_catalogue_import_sessions language plpgsql security definer
set search_path to 'pg_catalog','public','private'
as $function$
declare v_session public.distributor_catalogue_import_sessions; v_row record; v_pending integer; v_unresolved integer;
begin
  if auth.uid() is null or not private.is_admin() then raise exception 'Administrator permission required'; end if;
  select * into v_session from public.distributor_catalogue_import_sessions where id=p_session_id for update;
  if not found or v_session.status<>'submitted' then raise exception 'Submitted import session not found'; end if;
  if v_session.staged_rows<v_session.total_rows or v_session.processed_rows<v_session.total_rows then raise exception 'Cannot finalize: file staging or matching is incomplete'; end if;
  select count(*) into v_unresolved from public.distributor_catalogue_import_rows where session_id=p_session_id and decision is null;
  if v_unresolved>0 then raise exception 'Cannot finalize: % rows still need a decision',v_unresolved; end if;
  for v_row in
    select * from public.distributor_catalogue_import_rows where session_id=p_session_id and decision='use_existing' and committed_catalogue_id is null order by row_number
  loop
    insert into public.distributor_product_catalogue(account_id,product_id,mrp,scheme,source,source_product_name,source_company_name,source_row_number,updated_by)
    values(v_session.account_id,v_row.selected_product_id,v_row.mrp,v_row.scheme,'distributor_portal',v_row.product_name,v_row.company_name,v_row.row_number,auth.uid())
    on conflict do nothing;
    update public.distributor_catalogue_import_rows r
    set committed_catalogue_id=(select d.id from public.distributor_product_catalogue d where d.account_id=v_session.account_id and d.product_id=v_row.selected_product_id limit 1),updated_at=now()
    where r.id=v_row.id;
  end loop;
  select count(*) into v_pending from public.distributor_catalogue_import_rows where session_id=p_session_id and proposal_status='pending';
  update public.distributor_catalogue_import_sessions
  set status=case when v_pending=0 then 'completed' else 'submitted' end,
      completed_at=case when v_pending=0 then now() else null end,last_saved_at=now(),updated_at=now()
  where id=p_session_id returning * into v_session;
  return v_session;
end;
$function$;