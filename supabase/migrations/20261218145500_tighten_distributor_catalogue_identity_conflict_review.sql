-- Require identity-safe review before linking an existing master product.
-- Exact matches are only labelled exact when every supplied identity hint is confirmed.
create or replace function private.process_distributor_catalogue_import_queue()
returns integer language plpgsql security definer
set search_path to 'pg_catalog','public','private','extensions'
as $function$
declare
  v_session public.distributor_catalogue_import_sessions;
  v_rows jsonb; v_matches jsonb; v_count integer:=0; v_row record;
  v_candidates jsonb; v_status text;
begin
  perform set_config('request.jwt.claim.sub','cb8cb611-d164-4ca9-bc85-49b5ae4fa37d',true);
  perform set_config('request.jwt.claim.role','authenticated',true);
  for v_session in
    select * from public.distributor_catalogue_import_sessions
    where status in ('uploaded','processing') order by created_at for update skip locked limit 3
  loop
    begin
      update public.distributor_catalogue_import_sessions
      set status='processing',worker_attempts=worker_attempts+1,worker_last_error=null,updated_at=now()
      where id=v_session.id;
      select coalesce(jsonb_agg(jsonb_build_object(
        'row_number',r.row_number,'product_name',r.product_name,'company_name',r.company_name,
        'strength',r.strength,'dosage_form',r.dosage_form,'release_type',r.release_type,
        'composition',r.composition,'product_variant',r.product_variant,'pack_size',r.pack_size
      ) order by r.row_number),'[]'::jsonb) into v_rows
      from (select * from public.distributor_catalogue_import_rows
        where session_id=v_session.id and match_status='queued' order by row_number limit 100) r;
      if jsonb_array_length(v_rows)>0 then
        v_matches:=public.admin_match_distributor_catalogue_rows(v_rows,15,true);
        for v_row in select value from jsonb_array_elements(v_matches)
        loop
          v_candidates:=coalesce(v_row.value->'candidates','[]'::jsonb);
          select case
            when jsonb_array_length(v_candidates)=0 then 'unmatched'
            when coalesce(v_row.value->>'company_name','')<>'' and exists(
              select 1 from jsonb_array_elements(v_candidates) c
              where regexp_replace(lower(coalesce(c->>'product_name','')),'[^a-z0-9]','','g')=regexp_replace(lower(coalesce(v_row.value->>'product_name','')),'[^a-z0-9]','','g')
                and regexp_replace(lower(coalesce(c->>'company_name','')),'[^a-z0-9]','','g')<>regexp_replace(lower(coalesce(v_row.value->>'company_name','')),'[^a-z0-9]','','g')
            ) then 'company_mismatch'
            when jsonb_array_length(v_candidates)=1
              and regexp_replace(lower(coalesce(v_candidates->0->>'product_name','')),'[^a-z0-9]','','g')=regexp_replace(lower(coalesce(v_row.value->>'product_name','')),'[^a-z0-9]','','g')
              and (coalesce(v_row.value->>'strength','')='' or (coalesce(v_candidates->0->>'strength_text','')<>'' and regexp_replace(lower(v_row.value->>'strength'),'[^a-z0-9]','','g')=regexp_replace(lower(v_candidates->0->>'strength_text'),'[^a-z0-9]','','g')))
              and (coalesce(v_row.value->>'dosage_form','')='' or (coalesce(v_candidates->0->>'dosage_form','')<>'' and regexp_replace(lower(v_row.value->>'dosage_form'),'[^a-z0-9]','','g')=regexp_replace(lower(v_candidates->0->>'dosage_form'),'[^a-z0-9]','','g')))
              and (coalesce(v_row.value->>'release_type','')='' or (coalesce(v_candidates->0->>'release_type','')<>'' and regexp_replace(lower(v_row.value->>'release_type'),'[^a-z0-9]','','g')=regexp_replace(lower(v_candidates->0->>'release_type'),'[^a-z0-9]','','g')))
              and (coalesce(v_row.value->>'composition','')='' or (coalesce(v_candidates->0->>'composition','')<>'' and regexp_replace(lower(v_row.value->>'composition'),'[^a-z0-9]','','g')=regexp_replace(lower(v_candidates->0->>'composition'),'[^a-z0-9]','','g')))
              and (coalesce(v_row.value->>'product_variant','')='' or (coalesce(v_candidates->0->>'product_variant','')<>'' and regexp_replace(lower(v_row.value->>'product_variant'),'[^a-z0-9]','','g')=regexp_replace(lower(v_candidates->0->>'product_variant'),'[^a-z0-9]','','g')))
              and (coalesce(v_row.value->>'pack_size','')='' or (jsonb_array_length(coalesce(v_candidates->0->'pack_variants','[]'::jsonb))>0 and exists(
                select 1 from jsonb_array_elements_text(coalesce(v_candidates->0->'pack_variants','[]'::jsonb)) pack(value)
                where regexp_replace(lower(pack.value),'[^a-z0-9]','','g')=regexp_replace(lower(v_row.value->>'pack_size'),'[^a-z0-9]','','g')
              ))) then 'exact_match'
            else 'possible_match' end into v_status;
          update public.distributor_catalogue_import_rows
          set match_candidates=v_candidates,match_status=v_status,updated_at=now()
          where session_id=v_session.id and row_number=(v_row.value->>'row_number')::integer;
          v_count:=v_count+1;
        end loop;
      end if;
      update public.distributor_catalogue_import_sessions s
      set processed_rows=(select count(*) from public.distributor_catalogue_import_rows r where r.session_id=s.id and r.match_status<>'queued'),
          matched_rows=(select count(*) from public.distributor_catalogue_import_rows r where r.session_id=s.id and r.match_status in ('exact_match','possible_match','company_mismatch')),
          unmatched_rows=(select count(*) from public.distributor_catalogue_import_rows r where r.session_id=s.id and r.match_status='unmatched'),
          last_processed_row=coalesce((select max(r.row_number) from public.distributor_catalogue_import_rows r where r.session_id=s.id and r.match_status<>'queued'),0),
          status=case when exists(select 1 from public.distributor_catalogue_import_rows r where r.session_id=s.id and r.match_status='queued') then 'processing' else 'ready_for_review' end,
          last_saved_at=now(),updated_at=now() where s.id=v_session.id;
    exception when others then
      update public.distributor_catalogue_import_sessions
      set status='failed',worker_last_error=left(sqlerrm,1000),last_saved_at=now(),updated_at=now()
      where id=v_session.id;
    end;
  end loop;
  return v_count;
end;
$function$;

create or replace function public.save_distributor_catalogue_import_decision(
  p_row_id uuid,p_decision text,p_selected_product_id uuid default null,
  p_proposed_company_id uuid default null,p_proposed_company_name text default null,
  p_proposed_product_name text default null,p_note text default null
)
returns public.distributor_catalogue_import_rows language plpgsql security definer
set search_path to 'pg_catalog','public','private'
as $function$
declare
  v_row public.distributor_catalogue_import_rows; v_session public.distributor_catalogue_import_sessions;
  v_product public.products; v_target_strength text; v_source_strength text;
  v_source_norm text; v_target_norm text; v_source_numbers text[]; v_target_numbers text[];
  v_source_unit text; v_target_unit text;
begin
  select r.* into v_row from public.distributor_catalogue_import_rows r where r.id=p_row_id for update;
  if not found then raise exception 'Import row not found'; end if;
  select * into v_session from public.distributor_catalogue_import_sessions where id=v_row.session_id for update;
  if auth.uid() is null or not (private.is_admin() or private.is_account_member(v_session.account_id)) then raise exception 'Import row access denied'; end if;
  if v_session.status in ('submitted','completed') and not private.is_admin() then raise exception 'This session has been submitted and is locked for distributor edits'; end if;
  if p_decision not in ('use_existing','propose_new_product','propose_new_company_product','skip') then raise exception 'Unsupported row decision'; end if;

  if p_decision='use_existing' then
    select p.* into v_product from public.products p
    where p.id=p_selected_product_id and p.is_published=true and lower(coalesce(p.verification_status,''))<>'rejected';
    if not found then raise exception 'Select an eligible existing master product'; end if;
    v_source_strength:=nullif(trim(v_row.strength),'');
    v_target_strength:=coalesce(nullif(trim(v_product.strength_text),''),nullif(trim(concat_ws(' ',v_product.strength_value::text,v_product.strength_unit)),''));
    if v_source_strength is not null and v_target_strength is not null then
      v_source_norm:=regexp_replace(lower(v_source_strength),'[^a-z0-9]','','g');
      v_target_norm:=regexp_replace(lower(v_target_strength),'[^a-z0-9]','','g');
      if v_source_norm<>v_target_norm then raise exception 'Selected product has a different strength'; end if;
    elsif v_source_strength is not null and v_product.name ~* '(mcg|ug|μg|mg|gm|g|ml|l|iu|units?|tablet|tabs?|capsule|caps?|injection|inj|syrup|suspension|drops?|cream|ointment|gel|powder|solution|sachet|spray|lotion)' then
      select array_agg(m[1] order by x.ord) into v_source_numbers
      from regexp_matches(lower(v_source_strength),'([0-9]+(?:\.[0-9]+)?)','g') with ordinality as x(m,ord);
      select array_agg(m[1] order by x.ord) into v_target_numbers
      from regexp_matches(lower(v_product.name),'([0-9]+(?:\.[0-9]+)?)','g') with ordinality as x(m,ord);
      if coalesce(array_length(v_source_numbers,1),0)>0 and coalesce(array_length(v_target_numbers,1),0)>0 and not (v_source_numbers <@ v_target_numbers) then
        raise exception 'Selected product name indicates a different strength';
      end if;
      v_source_unit:=nullif((regexp_match(lower(v_source_strength),'(mcg|ug|μg|mg|gm|g|ml|l|iu|units?)'))[1],'');
      v_target_unit:=nullif((regexp_match(lower(v_product.name),'(mcg|ug|μg|mg|gm|g|ml|l|iu|units?)'))[1],'');
      if v_source_unit is not null and v_target_unit is not null then
        v_source_unit:=case when v_source_unit in ('ug','μg') then 'mcg' when v_source_unit='gm' then 'g' else v_source_unit end;
        v_target_unit:=case when v_target_unit in ('ug','μg') then 'mcg' when v_target_unit='gm' then 'g' else v_target_unit end;
        if v_source_unit<>v_target_unit then raise exception 'Selected product name indicates a different strength unit'; end if;
      end if;
    end if;
    if nullif(trim(v_row.dosage_form),'') is not null and nullif(trim(v_product.dosage_form),'') is not null and regexp_replace(lower(v_row.dosage_form),'[^a-z0-9]','','g')<>regexp_replace(lower(v_product.dosage_form),'[^a-z0-9]','','g') then raise exception 'Selected product has a different dosage form'; end if;
    if nullif(trim(v_row.release_type),'') is not null and nullif(trim(v_product.release_type),'') is not null and regexp_replace(lower(v_row.release_type),'[^a-z0-9]','','g')<>regexp_replace(lower(v_product.release_type),'[^a-z0-9]','','g') then raise exception 'Selected product has a different release type'; end if;
    if nullif(trim(v_row.composition),'') is not null and nullif(trim(v_product.composition),'') is not null and regexp_replace(lower(v_row.composition),'[^a-z0-9]','','g')<>regexp_replace(lower(v_product.composition),'[^a-z0-9]','','g') then raise exception 'Selected product has a different composition'; end if;
    if nullif(trim(v_row.product_variant),'') is not null and nullif(trim(v_product.product_variant),'') is not null and regexp_replace(lower(v_row.product_variant),'[^a-z0-9]','','g')<>regexp_replace(lower(v_product.product_variant),'[^a-z0-9]','','g') then raise exception 'Selected product has a different product variant'; end if;
    if nullif(trim(v_row.pack_size),'') is not null and exists(select 1 from public.product_pack_variants pv where pv.product_id=v_product.id)
      and not exists(select 1 from public.product_pack_variants pv where pv.product_id=v_product.id and regexp_replace(lower(coalesce(pv.pack_description,'')),'[^a-z0-9]','','g')=regexp_replace(lower(v_row.pack_size),'[^a-z0-9]','','g'))
      then raise exception 'Selected product does not have this registered pack size'; end if;
  elsif p_decision='propose_new_product' then
    if p_proposed_company_id is null or not exists(select 1 from public.companies c where c.id=p_proposed_company_id) then raise exception 'Select an existing master company for this proposal'; end if;
    if coalesce(nullif(trim(p_proposed_product_name),''),v_row.product_name)='' then raise exception 'Product name is required'; end if;
  elsif p_decision='propose_new_company_product' then
    if coalesce(nullif(trim(p_proposed_company_name),''),'')='' then raise exception 'Proposed company name is required'; end if;
    if coalesce(nullif(trim(p_proposed_product_name),''),v_row.product_name)='' then raise exception 'Product name is required'; end if;
  end if;

  update public.distributor_catalogue_import_rows
  set decision=p_decision,selected_product_id=case when p_decision='use_existing' then p_selected_product_id else null end,
      proposed_company_id=case when p_decision='propose_new_product' then p_proposed_company_id else null end,
      proposed_company_name=case when p_decision='propose_new_company_product' then trim(p_proposed_company_name) else null end,
      proposed_product_name=case when p_decision in ('propose_new_product','propose_new_company_product') then coalesce(nullif(trim(p_proposed_product_name),''),v_row.product_name) else null end,
      proposal_status=case when p_decision in ('propose_new_product','propose_new_company_product') then 'pending' else null end,
      decision_note=nullif(trim(p_note),''),decision_by=auth.uid(),decision_at=now(),updated_at=now()
  where id=p_row_id returning * into v_row;
  update public.distributor_catalogue_import_sessions
  set reviewed_rows=(select count(*) from public.distributor_catalogue_import_rows where session_id=v_session.id and decision is not null),
      last_reviewed_row=greatest(last_reviewed_row,v_row.row_number),last_saved_at=now(),updated_at=now(),
      status=case when status in ('ready_for_review','uploaded','paused') then 'in_progress' else status end
  where id=v_session.id;
  return v_row;
end;
$function$;