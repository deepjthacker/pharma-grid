-- Complete a universal batch after its profile-specific importer succeeds.
create or replace function public.admin_complete_universal_import_batch(p_batch_id uuid,p_imported_rows integer,p_skipped_rows integer)
returns jsonb language plpgsql security invoker set search_path=public,private as $$
declare v_batch public.universal_import_batches;
begin
 if not private.is_admin() then raise exception 'Administrator access required'; end if;
 if p_imported_rows<0 or p_skipped_rows<0 then raise exception 'Import totals cannot be negative'; end if;
 update public.universal_import_batches set status='completed',imported_rows=p_imported_rows,skipped_rows=p_skipped_rows,completed_at=now(),updated_at=now()
 where id=p_batch_id and status in ('review','importing') returning * into v_batch;
 if not found then raise exception 'Universal import batch is not ready to complete'; end if;
 return jsonb_build_object('batch_id',v_batch.id,'status',v_batch.status,'imported_rows',v_batch.imported_rows,'skipped_rows',v_batch.skipped_rows);
end $$;
revoke all on function public.admin_complete_universal_import_batch(uuid,integer,integer) from public,anon;
grant execute on function public.admin_complete_universal_import_batch(uuid,integer,integer) to authenticated;