-- Persist the product-master importer batch ID so universal imports can resume safely.
alter table public.universal_import_batches add column if not exists legacy_batch_id uuid references public.admin_catalogue_import_batches(id) on delete set null;
create or replace function public.admin_set_universal_import_legacy_batch(p_batch_id uuid,p_legacy_batch_id uuid)
returns jsonb language plpgsql security invoker set search_path=public,private as $$
declare v_batch public.universal_import_batches;
begin
 if not private.is_admin() then raise exception 'Administrator access required'; end if;
 if not exists(select 1 from public.admin_catalogue_import_batches where id=p_legacy_batch_id) then raise exception 'Product master import batch not found'; end if;
 update public.universal_import_batches set legacy_batch_id=p_legacy_batch_id,status='importing',updated_at=now()
 where id=p_batch_id and status in ('review','importing') returning * into v_batch;
 if not found then raise exception 'Universal import batch is not ready for product import'; end if;
 return jsonb_build_object('batch_id',v_batch.id,'legacy_batch_id',v_batch.legacy_batch_id,'status',v_batch.status);
end $$;
revoke all on function public.admin_set_universal_import_legacy_batch(uuid,uuid) from public,anon;
grant execute on function public.admin_set_universal_import_legacy_batch(uuid,uuid) to authenticated;