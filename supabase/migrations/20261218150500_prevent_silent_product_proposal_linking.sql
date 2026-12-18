alter table public.distributor_catalogue_import_rows
  drop constraint if exists distributor_catalogue_import_rows_proposal_status_check;
alter table public.distributor_catalogue_import_rows
  add constraint distributor_catalogue_import_rows_proposal_status_check
  check (proposal_status is null or proposal_status in ('pending','approved','rejected','linked_existing'));

drop function if exists public.admin_review_distributor_catalogue_proposal(uuid,text,text);

create function public.admin_review_distributor_catalogue_proposal(
  p_row_id uuid,p_decision text,p_note text default null,p_selected_product_id uuid default null
)
returns public.distributor_catalogue_import_rows
language plpgsql security definer
set search_path to 'pg_catalog','public','private'
as $function$
declare
  v_row public.distributor_catalogue_import_rows;
  v_session public.distributor_catalogue_import_sessions;
  v_company_id uuid; v_product_id uuid; v_company_name text;
  v_company_norm text; v_product_name text; v_product_norm text;
begin
  if auth.uid() is null or not private.is_admin() then raise exception 'Administrator permission required'; end if;
  if p_decision not in ('approved','rejected','linked_existing') then raise exception 'Decision must be approved, rejected or linked_existing'; end if;
  select * into v_row from public.distributor_catalogue_import_rows where id=p_row_id for update;
  if not found then raise exception 'Import row not found'; end if;
  select * into v_session from public.distributor_catalogue_import_sessions where id=v_row.session_id for update;
  if v_session.status<>'submitted' then raise exception 'Only submitted import sessions can be reviewed'; end if;
  if v_row.decision not in ('propose_new_product','propose_new_company_product') or v_row.proposal_status<>'pending' then raise exception 'This row has no pending product proposal'; end if;

  if p_decision='linked_existing' then
    if p_selected_product_id is null then raise exception 'Select the exact existing master product to link'; end if;
    perform public.save_distributor_catalogue_import_decision(p_row_id,'use_existing',p_selected_product_id,null,null,null,p_note);
    update public.distributor_catalogue_import_rows
    set proposal_status='linked_existing',
        admin_note=coalesce(nullif(trim(p_note),''),'Administrator explicitly linked this proposal to the selected existing master product.'),
        admin_reviewed_by=auth.uid(),admin_reviewed_at=now(),updated_at=now()
    where id=p_row_id returning * into v_row;
    return v_row;
  end if;

  if p_decision='approved' then
    v_product_name:=coalesce(nullif(trim(v_row.proposed_product_name),''),v_row.product_name);
    v_product_norm:=regexp_replace(lower(v_product_name),'[^a-z0-9]','','g');
    if v_row.decision='propose_new_company_product' then
      v_company_name:=trim(v_row.proposed_company_name);
      v_company_norm:=regexp_replace(lower(v_company_name),'[^a-z0-9]','','g');
      if exists(select 1 from public.companies c where c.normalized_name=v_company_norm) then
        raise exception 'A company with this normalized name already exists. No automatic company linking was performed; reject this proposal and submit it under the existing company.';
      end if;
      insert into public.companies(name,normalized_name,is_published,verification_status)
      values(v_company_name,v_company_norm,false,'pending') returning id into v_company_id;
    else
      v_company_id:=v_row.proposed_company_id;
      if v_company_id is null or not exists(select 1 from public.companies c where c.id=v_company_id) then raise exception 'The proposed existing company is no longer available'; end if;
    end if;

    if exists(
      select 1 from public.products p
      where p.company_id=v_company_id and p.normalized_name=v_product_norm
        and lower(coalesce(p.verification_status,''))<>'rejected'
        and regexp_replace(lower(coalesce(p.strength_text,'')),'[^a-z0-9]','','g')=regexp_replace(lower(coalesce(v_row.strength,'')),'[^a-z0-9]','','g')
        and regexp_replace(lower(coalesce(p.dosage_form,'')),'[^a-z0-9]','','g')=regexp_replace(lower(coalesce(v_row.dosage_form,'')),'[^a-z0-9]','','g')
        and regexp_replace(lower(coalesce(p.release_type,'')),'[^a-z0-9]','','g')=regexp_replace(lower(coalesce(v_row.release_type,'')),'[^a-z0-9]','','g')
        and regexp_replace(lower(coalesce(p.composition,'')),'[^a-z0-9]','','g')=regexp_replace(lower(coalesce(v_row.composition,'')),'[^a-z0-9]','','g')
        and regexp_replace(lower(coalesce(p.product_variant,'')),'[^a-z0-9]','','g')=regexp_replace(lower(coalesce(v_row.product_variant,'')),'[^a-z0-9]','','g')
    ) then raise exception 'An exact master product already exists. Use Link existing master product instead of creating a duplicate.'; end if;

    insert into public.products(company_id,name,normalized_name,is_published,verification_status,composition,strength_text,dosage_form,release_type,product_variant)
    values(v_company_id,v_product_name,v_product_norm,false,'pending',v_row.composition,v_row.strength,v_row.dosage_form,v_row.release_type,v_row.product_variant)
    returning id into v_product_id;
    insert into public.distributor_product_catalogue(account_id,product_id,mrp,scheme,source,source_product_name,source_company_name,source_row_number,updated_by)
    values(v_session.account_id,v_product_id,v_row.mrp,v_row.scheme,'distributor_portal',v_row.product_name,v_row.company_name,v_row.row_number,auth.uid())
    on conflict do nothing;
    update public.distributor_catalogue_import_rows
    set committed_catalogue_id=(select dpc.id from public.distributor_product_catalogue dpc where dpc.account_id=v_session.account_id and dpc.product_id=v_product_id limit 1)
    where id=p_row_id;
  end if;

  update public.distributor_catalogue_import_rows
  set proposal_status=p_decision,admin_note=nullif(trim(p_note),''),admin_reviewed_by=auth.uid(),admin_reviewed_at=now(),updated_at=now()
  where id=p_row_id returning * into v_row;
  return v_row;
end;
$function$;

revoke all on function public.admin_review_distributor_catalogue_proposal(uuid,text,text,uuid) from public,anon;
grant execute on function public.admin_review_distributor_catalogue_proposal(uuid,text,text,uuid) to authenticated;