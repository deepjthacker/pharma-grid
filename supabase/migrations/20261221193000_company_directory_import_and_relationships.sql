-- Reviewed company-directory imports. New entities remain unverified; relationships are explicit and auditable.
create table if not exists public.company_entity_relationships (
  id uuid primary key default gen_random_uuid(),
  parent_company_id uuid not null references public.companies(id) on delete restrict,
  child_company_id uuid not null references public.companies(id) on delete restrict,
  relationship_type text not null check (relationship_type in ('subsidiary','acquisition','ownership_transfer')),
  source_url text,
  effective_from date,
  effective_to date,
  verification_status text not null default 'unverified' check (verification_status in ('unverified','pending','verified','rejected')),
  is_published boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint company_entity_relationships_not_self check (parent_company_id <> child_company_id),
  constraint company_entity_relationships_unique unique(parent_company_id,child_company_id,relationship_type),
  constraint company_entity_relationships_dates check (effective_to is null or effective_from is null or effective_to >= effective_from)
);

create index if not exists company_entity_relationships_parent_idx
  on public.company_entity_relationships(parent_company_id,relationship_type);
create index if not exists company_entity_relationships_child_idx
  on public.company_entity_relationships(child_company_id);

alter table public.company_entity_relationships enable row level security;
revoke all on public.company_entity_relationships from public,anon,authenticated;
grant select on public.company_entity_relationships to authenticated;
drop policy if exists company_entity_relationships_admin_select on public.company_entity_relationships;
create policy company_entity_relationships_admin_select
  on public.company_entity_relationships for select to authenticated
  using ((select private.is_admin()));

create or replace function public.admin_import_company_directory_batch(p_batch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=public,private
as $$
declare
  v_batch public.universal_import_batches;
  v_row record;
  v_name text;
  v_norm text;
  v_parent_name text;
  v_parent_norm text;
  v_company_id uuid;
  v_parent_id uuid;
  v_relationship text;
  v_created integer:=0;
  v_imported integer:=0;
  v_skipped integer:=0;
  v_division text;
  v_brand text;
  v_cycle boolean;
begin
  if not private.is_admin() then raise exception 'Administrator access required'; end if;

  select * into v_batch
  from public.universal_import_batches
  where id=p_batch_id
  for update;

  if not found or v_batch.import_profile<>'company_directory' then
    raise exception 'Company-directory import batch not found';
  end if;
  if v_batch.status not in ('review','importing') then
    raise exception 'Company-directory batch is not ready for import';
  end if;
  if exists(select 1 from public.universal_import_rows where batch_id=p_batch_id and row_status='pending_review') then
    raise exception 'All company-directory rows must receive an administrator decision before import';
  end if;

  -- Pass one creates/resolves every administrator-approved company so parent rows
  -- can appear before or after their subsidiaries in the uploaded source.
  for v_row in
    select id,mapped_record,row_status,matched_entity_type,matched_entity_id
    from public.universal_import_rows
    where batch_id=p_batch_id and row_status in ('new_record','matched')
    order by row_number
    for update
  loop
    v_company_id:=null;
    v_name:=nullif(btrim(v_row.mapped_record->>'company_name'),'');
    if v_name is null then
      update public.universal_import_rows
        set row_status='failed',review_note='Company/entity name is required.',updated_at=now()
        where id=v_row.id;
      continue;
    end if;

    v_norm:=lower(btrim(v_name));
    if length(v_norm)<2 then
      update public.universal_import_rows
        set row_status='failed',review_note='Company/entity name is too short to create a safe identity.',updated_at=now()
        where id=v_row.id;
      continue;
    end if;

    if v_row.row_status='matched' then
      if coalesce(v_row.matched_entity_type,'')<>'company'
         or v_row.matched_entity_id is null
         or not exists(select 1 from public.companies where id=v_row.matched_entity_id) then
        update public.universal_import_rows
          set row_status='failed',review_note='Selected match is not a valid company record.',updated_at=now()
          where id=v_row.id;
        continue;
      end if;
      v_company_id:=v_row.matched_entity_id;
    else
      select id into v_company_id
      from public.companies
      where normalized_name=v_norm
      limit 1;

      if v_company_id is null then
        insert into public.companies(
          name,normalized_name,is_published,verification_status,publication_hold,
          official_website_url,headquarters_city,headquarters_state,headquarters_country,
          official_contact_phone,official_contact_email,official_source_url,company_description
        )
        values(
          v_name,v_norm,true,'unverified',false,
          nullif(btrim(v_row.mapped_record->>'official_website_url'),''),
          nullif(btrim(v_row.mapped_record->>'headquarters_city'),''),
          nullif(btrim(v_row.mapped_record->>'headquarters_state'),''),
          nullif(btrim(v_row.mapped_record->>'headquarters_country'),''),
          nullif(btrim(v_row.mapped_record->>'official_contact_phone'),''),
          nullif(btrim(v_row.mapped_record->>'official_contact_email'),''),
          nullif(btrim(v_row.mapped_record->>'source_url'),''),
          nullif(btrim(v_row.mapped_record->>'company_description'),'')
        )
        on conflict(normalized_name) do nothing
        returning id into v_company_id;

        if v_company_id is not null then
          v_created:=v_created+1;
        else
          select id into v_company_id from public.companies where normalized_name=v_norm limit 1;
        end if;
      end if;
    end if;

    if v_company_id is null then
      update public.universal_import_rows
        set row_status='failed',review_note='Company could not be created or resolved safely.',updated_at=now()
        where id=v_row.id;
      continue;
    end if;

    update public.universal_import_rows
      set row_status='imported',imported_entity_type='company',imported_entity_id=v_company_id,updated_at=now()
      where id=v_row.id;
    v_imported:=v_imported+1;
  end loop;

  -- Pass two resolves hierarchy after all company entities exist.
  for v_row in
    select id,mapped_record,imported_entity_id
    from public.universal_import_rows
    where batch_id=p_batch_id and row_status='imported' and imported_entity_type='company'
    order by row_number
    for update
  loop
    v_company_id:=v_row.imported_entity_id;
    v_parent_id:=null;
    v_parent_name:=nullif(btrim(v_row.mapped_record->>'parent_company'),'');
    if v_parent_name is not null then
      v_parent_norm:=lower(btrim(v_parent_name));
      select id into v_parent_id
      from public.companies
      where normalized_name=v_parent_norm
      limit 1;

      if v_parent_id is null then
        update public.universal_import_rows
          set review_note='Company imported without a hierarchy link: parent company was not found in the directory.',updated_at=now()
          where id=v_row.id;
      elsif v_parent_id=v_company_id then
        update public.universal_import_rows
          set review_note='Company imported without a hierarchy link: parent and child resolve to the same company.',updated_at=now()
          where id=v_row.id;
        v_parent_id:=null;
      else
        v_relationship:=regexp_replace(lower(coalesce(v_row.mapped_record->>'relationship_type','subsidiary')),'[^a-z]','','g');
        if v_relationship in ('subsidiary','acquisition','ownershiptransfer') then
          v_relationship:=case when v_relationship='ownershiptransfer' then 'ownership_transfer' else v_relationship end;
          with recursive descendants(id) as (
            select child_company_id
            from public.company_entity_relationships
            where parent_company_id=v_company_id
            union
            select rel.child_company_id
            from public.company_entity_relationships rel
            join descendants d on rel.parent_company_id=d.id
          )
          select exists(select 1 from descendants where id=v_parent_id) into v_cycle;

          if v_cycle then
            update public.universal_import_rows
              set review_note='Company imported without a hierarchy link: proposed relationship would create a cycle.',updated_at=now()
              where id=v_row.id;
            v_parent_id:=null;
          else
            insert into public.company_entity_relationships(
              parent_company_id,child_company_id,relationship_type,source_url,effective_from,effective_to,created_by
            )
            values(
              v_parent_id,v_company_id,v_relationship,
              nullif(btrim(v_row.mapped_record->>'source_url'),''),
              case when v_row.mapped_record->>'effective_from' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}
            )
            on conflict(parent_company_id,child_company_id,relationship_type) do nothing;
          end if;
        else
          v_parent_id:=null;
        end if;
      end if;
    end if;

    v_division:=nullif(btrim(v_row.mapped_record->>'division_name'),'');
    if v_division is not null then
      v_parent_id:=coalesce(v_parent_id,v_company_id);
      if not exists(
        select 1 from public.divisions
        where company_id=v_parent_id and normalized_name=lower(btrim(v_division))
      ) then
        insert into public.divisions(company_id,name,normalized_name,is_published,verification_status)
        values(v_parent_id,v_division,lower(btrim(v_division)),true,'unverified');
      end if;
    end if;

    v_brand:=nullif(btrim(v_row.mapped_record->>'brand_name'),'');
    if v_brand is not null then
      v_parent_id:=coalesce(v_parent_id,v_company_id);
      if not exists(
        select 1 from public.brands
        where company_id=v_parent_id and normalized_name=lower(btrim(v_brand))
      ) then
        insert into public.brands(company_id,name,normalized_name,is_published,verification_status)
        values(v_parent_id,v_brand,lower(btrim(v_brand)),true,'unverified');
      end if;
    end if;
  end loop;

  select count(*) into v_skipped
  from public.universal_import_rows
  where batch_id=p_batch_id and row_status in ('skipped','invalid','duplicate_source','failed');

  update public.universal_import_batches
    set status='completed',imported_rows=v_imported,skipped_rows=v_skipped,
        completed_at=now(),updated_at=now(),
        error_message=case
          when exists(select 1 from public.universal_import_rows where batch_id=p_batch_id and row_status='failed')
          then 'Some rows could not be imported; inspect their row-level review notes.'
          else null
        end
  where id=p_batch_id;

  return jsonb_build_object(
    'batch_id',p_batch_id,'status','completed','imported_rows',v_imported,
    'new_companies_created',v_created,'skipped_rows',v_skipped
  );
end;
$$;

revoke all on function public.admin_import_company_directory_batch(uuid) from public,anon;
grant execute on function public.admin_import_company_directory_batch(uuid) to authenticated;
 and to_char(to_date(v_row.mapped_record->>'effective_from','YYYY-MM-DD'),'YYYY-MM-DD')=v_row.mapped_record->>'effective_from' then to_date(v_row.mapped_record->>'effective_from','YYYY-MM-DD') end,
              case when v_row.mapped_record->>'effective_to' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}
            )
            on conflict(parent_company_id,child_company_id,relationship_type) do nothing;
          end if;
        else
          v_parent_id:=null;
        end if;
      end if;
    end if;

    v_division:=nullif(btrim(v_row.mapped_record->>'division_name'),'');
    if v_division is not null then
      v_parent_id:=coalesce(v_parent_id,v_company_id);
      if not exists(
        select 1 from public.divisions
        where company_id=v_parent_id and normalized_name=lower(btrim(v_division))
      ) then
        insert into public.divisions(company_id,name,normalized_name,is_published,verification_status)
        values(v_parent_id,v_division,lower(btrim(v_division)),true,'unverified');
      end if;
    end if;

    v_brand:=nullif(btrim(v_row.mapped_record->>'brand_name'),'');
    if v_brand is not null then
      v_parent_id:=coalesce(v_parent_id,v_company_id);
      if not exists(
        select 1 from public.brands
        where company_id=v_parent_id and normalized_name=lower(btrim(v_brand))
      ) then
        insert into public.brands(company_id,name,normalized_name,is_published,verification_status)
        values(v_parent_id,v_brand,lower(btrim(v_brand)),true,'unverified');
      end if;
    end if;
  end loop;

  select count(*) into v_skipped
  from public.universal_import_rows
  where batch_id=p_batch_id and row_status in ('skipped','invalid','duplicate_source','failed');

  update public.universal_import_batches
    set status='completed',imported_rows=v_imported,skipped_rows=v_skipped,
        completed_at=now(),updated_at=now(),
        error_message=case
          when exists(select 1 from public.universal_import_rows where batch_id=p_batch_id and row_status='failed')
          then 'Some rows could not be imported; inspect their row-level review notes.'
          else null
        end
  where id=p_batch_id;

  return jsonb_build_object(
    'batch_id',p_batch_id,'status','completed','imported_rows',v_imported,
    'new_companies_created',v_created,'skipped_rows',v_skipped
  );
end;
$$;

revoke all on function public.admin_import_company_directory_batch(uuid) from public,anon;
grant execute on function public.admin_import_company_directory_batch(uuid) to authenticated;
 and to_char(to_date(v_row.mapped_record->>'effective_to','YYYY-MM-DD'),'YYYY-MM-DD')=v_row.mapped_record->>'effective_to' then to_date(v_row.mapped_record->>'effective_to','YYYY-MM-DD') end,
              auth.uid()
            )
            on conflict(parent_company_id,child_company_id,relationship_type) do nothing;
          end if;
        else
          v_parent_id:=null;
        end if;
      end if;
    end if;

    v_division:=nullif(btrim(v_row.mapped_record->>'division_name'),'');
    if v_division is not null then
      v_parent_id:=coalesce(v_parent_id,v_company_id);
      if not exists(
        select 1 from public.divisions
        where company_id=v_parent_id and normalized_name=lower(btrim(v_division))
      ) then
        insert into public.divisions(company_id,name,normalized_name,is_published,verification_status)
        values(v_parent_id,v_division,lower(btrim(v_division)),true,'unverified');
      end if;
    end if;

    v_brand:=nullif(btrim(v_row.mapped_record->>'brand_name'),'');
    if v_brand is not null then
      v_parent_id:=coalesce(v_parent_id,v_company_id);
      if not exists(
        select 1 from public.brands
        where company_id=v_parent_id and normalized_name=lower(btrim(v_brand))
      ) then
        insert into public.brands(company_id,name,normalized_name,is_published,verification_status)
        values(v_parent_id,v_brand,lower(btrim(v_brand)),true,'unverified');
      end if;
    end if;
  end loop;

  select count(*) into v_skipped
  from public.universal_import_rows
  where batch_id=p_batch_id and row_status in ('skipped','invalid','duplicate_source','failed');

  update public.universal_import_batches
    set status='completed',imported_rows=v_imported,skipped_rows=v_skipped,
        completed_at=now(),updated_at=now(),
        error_message=case
          when exists(select 1 from public.universal_import_rows where batch_id=p_batch_id and row_status='failed')
          then 'Some rows could not be imported; inspect their row-level review notes.'
          else null
        end
  where id=p_batch_id;

  return jsonb_build_object(
    'batch_id',p_batch_id,'status','completed','imported_rows',v_imported,
    'new_companies_created',v_created,'skipped_rows',v_skipped
  );
end;
$$;

revoke all on function public.admin_import_company_directory_batch(uuid) from public,anon;
grant execute on function public.admin_import_company_directory_batch(uuid) to authenticated;
