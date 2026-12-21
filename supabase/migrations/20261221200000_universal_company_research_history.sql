-- Persistent external-source research for administrator-staged company directory rows.
create table if not exists public.universal_import_company_research_runs (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.universal_import_batches(id) on delete cascade,
  import_row_id uuid not null references public.universal_import_rows(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete restrict,
  provider text not null,
  model text not null,
  resolution jsonb not null check (jsonb_typeof(resolution)='object'),
  sources jsonb not null default '[]'::jsonb check (jsonb_typeof(sources)='array'),
  created_at timestamptz not null default now()
);
create index if not exists universal_import_company_research_row_created_idx
  on public.universal_import_company_research_runs(import_row_id,created_at desc);
create index if not exists universal_import_company_research_batch_created_idx
  on public.universal_import_company_research_runs(batch_id,created_at desc);
alter table public.universal_import_company_research_runs enable row level security;
revoke all on public.universal_import_company_research_runs from public,anon,authenticated;
grant select on public.universal_import_company_research_runs to authenticated;
drop policy if exists universal_import_company_research_admin_select on public.universal_import_company_research_runs;
create policy universal_import_company_research_admin_select
  on public.universal_import_company_research_runs for select to authenticated
  using ((select private.is_admin()));

create or replace function public.admin_apply_company_research_to_import_row(p_research_run_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=public,private
as $company_research$
declare
  v_research public.universal_import_company_research_runs%rowtype;
  v_row public.universal_import_rows%rowtype;
  v_patch jsonb;
begin
  if not private.is_admin() then raise exception 'Administrator access required'; end if;
  select * into v_research
  from public.universal_import_company_research_runs
  where id=p_research_run_id
  for update;
  if not found then raise exception 'Company research record not found'; end if;

  select * into v_row
  from public.universal_import_rows
  where id=v_research.import_row_id and batch_id=v_research.batch_id
  for update;
  if not found then raise exception 'Staged company row not found'; end if;
  if v_row.row_status not in ('pending_review','new_record') then
    raise exception 'Only pending or new-record company rows can receive researched staging details';
  end if;

  v_patch:=jsonb_strip_nulls(jsonb_build_object(
    'company_name',nullif(btrim(v_research.resolution->>'canonical_legal_name'),''),
    'official_website_url',case when v_research.resolution->>'official_website_url' ~ '^https?://' then v_research.resolution->>'official_website_url' end,
    'headquarters_city',nullif(btrim(v_research.resolution->>'headquarters_city'),''),
    'headquarters_state',nullif(btrim(v_research.resolution->>'headquarters_state'),''),
    'headquarters_country',nullif(btrim(v_research.resolution->>'headquarters_country'),''),
    'official_contact_email',nullif(btrim(v_research.resolution->>'official_contact_email'),''),
    'official_contact_phone',nullif(btrim(v_research.resolution->>'official_contact_phone'),''),
    'parent_company',nullif(btrim(v_research.resolution->>'parent_company_name'),''),
    'division_name',nullif(btrim(v_research.resolution->'division_names'->>0),''),
    'division_names',coalesce(v_research.resolution->'division_names','[]'::jsonb),
    'brand_name',nullif(btrim(v_research.resolution->'brand_names'->>0),''),
    'brand_names',coalesce(v_research.resolution->'brand_names','[]'::jsonb),
    'source_url',nullif(btrim(v_research.resolution->'field_evidence'->0->>'source_url'),'')
  ));

  update public.universal_import_rows
  set mapped_record=mapped_record||v_patch,updated_at=now()
  where id=v_row.id;

  return jsonb_build_object('row_id',v_row.id,'applied_fields',v_patch,'master_data_written',false);
end;
$company_research$;

revoke all on function public.admin_apply_company_research_to_import_row(uuid) from public,anon;
grant execute on function public.admin_apply_company_research_to_import_row(uuid) to authenticated;
