create or replace function public.fetch_distributor_catalogue_import_page(
  p_session_id uuid,
  p_page integer default 1,
  p_page_size integer default 100,
  p_filter text default 'all',
  p_search text default ''
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare v_session public.distributor_catalogue_import_sessions;
v_total integer;
v_rows jsonb;
v_offset integer;
begin
  select * into v_session from public.distributor_catalogue_import_sessions where id=p_session_id;
  if not found then raise exception 'Import session not found'; end if;
  if auth.uid() is null or not (private.is_admin() or private.is_account_member(v_session.account_id)) then
    raise exception 'Import session access denied';
  end if;
  if p_page<1 or p_page_size not in (50,100,200) then raise exception 'Invalid pagination settings'; end if;
  if p_filter not in ('all','exact_match','possible_match','unmatched','company_mismatch','pending_review','approved','skipped') then
    raise exception 'Invalid row filter';
  end if;
  v_offset:=(p_page-1)*p_page_size;
  select count(*) into v_total
  from public.distributor_catalogue_import_rows r
  where r.session_id=p_session_id
    and (p_filter='all'
      or (p_filter='pending_review' and (r.decision is null or r.proposal_status='pending' or (r.decision='use_existing' and r.committed_catalogue_id is null)))
      or (p_filter='approved' and (r.proposal_status='approved' or r.committed_catalogue_id is not null))
      or (p_filter='skipped' and r.decision='skip')
      or r.match_status=p_filter)
    and (coalesce(trim(p_search),'')='' or r.product_name ilike '%'||trim(p_search)||'%' or coalesce(r.company_name,'') ilike '%'||trim(p_search)||'%' or r.original_record::text ilike '%'||trim(p_search)||'%');
  select coalesce(jsonb_agg(to_jsonb(q) order by q.row_number),'[]'::jsonb) into v_rows
  from (
    select r.id,r.session_id,r.row_number,r.original_record,r.product_name,r.company_name,
      r.strength,r.dosage_form,r.release_type,r.composition,r.product_variant,r.pack_size,r.mrp,r.scheme,
      r.match_status,r.match_candidates,r.decision,r.selected_product_id,r.proposed_company_id,
      r.proposed_company_name,r.proposed_product_name,r.decision_note,r.proposal_status,
      r.admin_note,r.committed_catalogue_id,r.decision_at,r.admin_reviewed_at
    from public.distributor_catalogue_import_rows r
    where r.session_id=p_session_id
      and (p_filter='all'
        or (p_filter='pending_review' and (r.decision is null or r.proposal_status='pending' or (r.decision='use_existing' and r.committed_catalogue_id is null)))
        or (p_filter='approved' and (r.proposal_status='approved' or r.committed_catalogue_id is not null))
        or (p_filter='skipped' and r.decision='skip')
        or r.match_status=p_filter)
      and (coalesce(trim(p_search),'')='' or r.product_name ilike '%'||trim(p_search)||'%' or coalesce(r.company_name,'') ilike '%'||trim(p_search)||'%' or r.original_record::text ilike '%'||trim(p_search)||'%')
    order by r.row_number
    limit p_page_size offset v_offset
  ) q;
  return jsonb_build_object('rows',v_rows,'total_count',v_total,'page',p_page,'page_size',p_page_size);
end;
$$;

create or replace function private.enforce_distributor_catalogue_identity_hints()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare c jsonb;
begin
  if new.match_status='exact_match' and jsonb_array_length(coalesce(new.match_candidates,'[]'::jsonb))=1 then
    c:=new.match_candidates->0;
    if
      (coalesce(new.strength,'')<>'' and coalesce(c->>'strength_text','')<>'' and regexp_replace(lower(new.strength),'[^a-z0-9]','','g')<>regexp_replace(lower(c->>'strength_text'),'[^a-z0-9]','','g'))
      or (coalesce(new.dosage_form,'')<>'' and coalesce(c->>'dosage_form','')<>'' and regexp_replace(lower(new.dosage_form),'[^a-z0-9]','','g')<>regexp_replace(lower(c->>'dosage_form'),'[^a-z0-9]','','g'))
      or (coalesce(new.release_type,'')<>'' and coalesce(c->>'release_type','')<>'' and regexp_replace(lower(new.release_type),'[^a-z0-9]','','g')<>regexp_replace(lower(c->>'release_type'),'[^a-z0-9]','','g'))
      or (coalesce(new.composition,'')<>'' and coalesce(c->>'composition','')<>'' and regexp_replace(lower(new.composition),'[^a-z0-9]','','g')<>regexp_replace(lower(c->>'composition'),'[^a-z0-9]','','g'))
      or (coalesce(new.product_variant,'')<>'' and coalesce(c->>'product_variant','')<>'' and regexp_replace(lower(new.product_variant),'[^a-z0-9]','','g')<>regexp_replace(lower(c->>'product_variant'),'[^a-z0-9]','','g'))
      or (coalesce(new.pack_size,'')<>'' and jsonb_typeof(c->'pack_variants')='array' and jsonb_array_length(c->'pack_variants')>0 and not exists(select 1 from jsonb_array_elements_text(c->'pack_variants') p where regexp_replace(lower(p),'[^a-z0-9]','','g')=regexp_replace(lower(new.pack_size),'[^a-z0-9]','','g'))
    then new.match_status:='possible_match';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists distributor_catalogue_identity_hints on public.distributor_catalogue_import_rows;
create trigger distributor_catalogue_identity_hints
before update of match_status,match_candidates on public.distributor_catalogue_import_rows
for each row execute function private.enforce_distributor_catalogue_identity_hints();
revoke all on function private.enforce_distributor_catalogue_identity_hints() from public,anon,authenticated;
