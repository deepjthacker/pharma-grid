alter table public.distributor_catalogue_import_sessions
  add column if not exists last_filter text not null default 'all',
  add column if not exists last_search text not null default '';

drop function if exists public.set_distributor_catalogue_import_progress(uuid,integer,integer,boolean);

create function public.set_distributor_catalogue_import_progress(
  p_session_id uuid,p_page integer default 1,p_page_size integer default 100,
  p_pause boolean default false,p_filter text default 'all',p_search text default ''
)
returns public.distributor_catalogue_import_sessions
language plpgsql
security definer
set search_path to 'pg_catalog','public','private'
as $function$
declare v_session public.distributor_catalogue_import_sessions;
begin
  select * into v_session from public.distributor_catalogue_import_sessions where id=p_session_id for update;
  if not found then raise exception 'Import session not found'; end if;
  if auth.uid() is null or not (private.is_admin() or private.is_account_member(v_session.account_id)) then
    raise exception 'Import session access denied';
  end if;
  if p_page<1 or p_page_size not in (50,100,200) then raise exception 'Invalid page settings'; end if;
  if p_filter not in ('all','exact_match','possible_match','unmatched','company_mismatch','pending_review','approved','skipped') then
    raise exception 'Invalid row filter';
  end if;
  if v_session.status in ('submitted','completed') then raise exception 'Submitted sessions are read-only'; end if;

  update public.distributor_catalogue_import_sessions
  set last_page=p_page,page_size=p_page_size,last_filter=p_filter,
      last_search=left(trim(coalesce(p_search,'')),200),
      last_saved_at=now(),updated_at=now(),
      status=case when p_pause then 'paused'
        when status='paused' and processed_rows<total_rows then 'uploaded'
        when status='paused' and processed_rows>=total_rows then 'in_progress'
        else status end
  where id=p_session_id returning * into v_session;
  return v_session;
end;
$function$;

revoke all on function public.set_distributor_catalogue_import_progress(uuid,integer,integer,boolean,text,text) from public,anon;
grant execute on function public.set_distributor_catalogue_import_progress(uuid,integer,integer,boolean,text,text) to authenticated;