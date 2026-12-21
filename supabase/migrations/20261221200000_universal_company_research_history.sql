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
