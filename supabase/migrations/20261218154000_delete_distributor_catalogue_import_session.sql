create or replace function public.delete_distributor_catalogue_import_session(p_session_id uuid)
returns text
language plpgsql
security definer
set search_path to 'pg_catalog','public','private'
as $function$
declare
  v_session public.distributor_catalogue_import_sessions;
  v_path text;
begin
  if auth.uid() is null then raise exception 'Sign in is required'; end if;
  select * into v_session
  from public.distributor_catalogue_import_sessions
  where id=p_session_id
  for update;
  if not found then raise exception 'Import session not found'; end if;
  if not (private.is_admin() or private.is_account_member(v_session.account_id)) then
    raise exception 'You do not have permission to delete this import';
  end if;
  if not private.is_admin() and v_session.status in ('submitted','completed') then
    raise exception 'Submitted or completed imports must be deleted by an administrator';
  end if;
  v_path:=v_session.file_path;
  delete from public.distributor_catalogue_import_sessions where id=p_session_id;
  return v_path;
end;
$function$;

revoke all on function public.delete_distributor_catalogue_import_session(uuid) from public,anon;
grant execute on function public.delete_distributor_catalogue_import_session(uuid) to authenticated;

drop policy if exists distributor_catalogue_import_files_delete on storage.objects;
create policy distributor_catalogue_import_files_delete
on storage.objects for delete to authenticated
using (
  bucket_id='distributor-catalogue-imports'
  and (
    private.is_admin()
    or (
      array_length(storage.foldername(name),1)>=2
      and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
      and private.is_account_member(((storage.foldername(name))[1])::uuid)
    )
  )
);