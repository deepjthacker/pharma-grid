-- An administrator-confirmed product match makes a non-rejected product public without changing its verification status.
create or replace function public.admin_set_universal_import_row_decision(p_row_id uuid,p_decision text,p_note text default null,p_matched_entity_type text default null,p_matched_entity_id uuid default null)
returns jsonb language plpgsql security invoker set search_path=public,private as $$
declare v_row public.universal_import_rows;
begin
 if not private.is_admin() then raise exception 'Administrator access required'; end if;
 if p_decision not in ('new_record','matched','skipped','pending_review') then raise exception 'Unsupported review decision'; end if;
 select r.* into v_row from public.universal_import_rows r join public.universal_import_batches b on b.id=r.batch_id where r.id=p_row_id and b.status='review' for update of r;
 if not found then raise exception 'Import row is not available for review'; end if;
 if p_decision='matched' and (p_matched_entity_type is null or p_matched_entity_id is null) then raise exception 'A matched entity type and ID are required'; end if;
 if p_decision='matched' and p_matched_entity_type='product' then
  update public.products set is_published=true where id=p_matched_entity_id and verification_status<>'rejected';
  if not found then raise exception 'The selected product is missing or rejected and cannot be linked'; end if;
 end if;
 update public.universal_import_rows set row_status=p_decision,review_note=nullif(trim(p_note),''),matched_entity_type=case when p_decision='matched' then p_matched_entity_type else null end,matched_entity_id=case when p_decision='matched' then p_matched_entity_id else null end,updated_at=now() where id=p_row_id returning * into v_row;
 update public.universal_import_batches set review_rows=(select count(*) from public.universal_import_rows where batch_id=v_row.batch_id and row_status in ('pending_review','duplicate_source')),matched_rows=(select count(*) from public.universal_import_rows where batch_id=v_row.batch_id and row_status='matched'),updated_at=now() where id=v_row.batch_id;
 return jsonb_build_object('row_id',v_row.id,'row_status',v_row.row_status,'review_note',v_row.review_note);
end $$;