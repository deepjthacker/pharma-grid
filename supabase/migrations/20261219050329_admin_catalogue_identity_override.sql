alter table public.distributor_catalogue_import_rows
  add column if not exists admin_override boolean not null default false,
  add column if not exists admin_override_note text;

create or replace function public.admin_override_distributor_catalogue_import_row(
  p_row_id uuid,
  p_selected_product_id uuid,
  p_note text
)
returns public.distributor_catalogue_import_rows
language plpgsql
security definer
set search_path to 'pg_catalog','public','private'
as $function$
declare
  v_row public.distributor_catalogue_import_rows;
  v_session public.distributor_catalogue_import_sessions;
  v_product public.products;
begin
  if auth.uid() is null or not private.is_admin() then
    raise exception 'Administrator permission required';
  end if;
  if nullif(trim(p_note),'') is null then
    raise exception 'Enter a reason for this administrator override';
  end if;

  select * into v_row
  from public.distributor_catalogue_import_rows
  where id=p_row_id
  for update;
  if not found then raise exception 'Import row not found'; end if;

  select * into v_session
  from public.distributor_catalogue_import_sessions
  where id=v_row.session_id
  for update;
  if not found then raise exception 'Import session not found'; end if;
  if v_session.status='completed' then
    raise exception 'Completed import sessions cannot be changed';
  end if;

  select * into v_product
  from public.products
  where id=p_selected_product_id
    and is_published=true
    and lower(coalesce(verification_status,''))<>'rejected';
  if not found then
    raise exception 'Select an eligible published master product';
  end if;

  update public.distributor_catalogue_import_rows
  set decision='use_existing',
      selected_product_id=p_selected_product_id,
      proposed_company_id=null,
      proposed_company_name=null,
      proposed_product_name=null,
      proposal_status=case
        when v_session.status='submitted' and proposal_status='pending'
          then 'linked_existing'
        else null
      end,
      decision_note='ADMIN OVERRIDE: '||trim(p_note),
      decision_by=auth.uid(),
      decision_at=now(),
      admin_override=true,
      admin_override_note=trim(p_note),
      admin_note=case when v_session.status='submitted'
        then 'Administrator overrode catalogue identity conflict and linked an existing master product: '||trim(p_note)
        else admin_note end,
      admin_reviewed_by=case when v_session.status='submitted' then auth.uid() else admin_reviewed_by end,
      admin_reviewed_at=case when v_session.status='submitted' then now() else admin_reviewed_at end,
      updated_at=now()
  where id=p_row_id
  returning * into v_row;

  update public.distributor_catalogue_import_sessions
  set reviewed_rows=(
        select count(*) from public.distributor_catalogue_import_rows
        where session_id=v_session.id and decision is not null
      ),
      last_reviewed_row=greatest(coalesce(last_reviewed_row,0),v_row.row_number),
      last_saved_at=now(),
      updated_at=now()
  where id=v_session.id;

  return v_row;
end;
$function$;

revoke all on function public.admin_override_distributor_catalogue_import_row(uuid,uuid,text) from public,anon;
grant execute on function public.admin_override_distributor_catalogue_import_row(uuid,uuid,text) to authenticated;