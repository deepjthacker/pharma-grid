-- Permit authenticated administrators to write through SECURITY INVOKER import RPCs; RLS remains the gate.
grant insert,update on public.universal_import_batches,public.universal_import_rows to authenticated;
drop policy if exists universal_import_batches_admin_insert on public.universal_import_batches;
create policy universal_import_batches_admin_insert on public.universal_import_batches for insert to authenticated with check ((select private.is_admin()) and uploaded_by=(select auth.uid()));
drop policy if exists universal_import_batches_admin_update on public.universal_import_batches;
create policy universal_import_batches_admin_update on public.universal_import_batches for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists universal_import_rows_admin_insert on public.universal_import_rows;
create policy universal_import_rows_admin_insert on public.universal_import_rows for insert to authenticated with check ((select private.is_admin()) and exists(select 1 from public.universal_import_batches b where b.id=batch_id));
drop policy if exists universal_import_rows_admin_update on public.universal_import_rows;
create policy universal_import_rows_admin_update on public.universal_import_rows for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));