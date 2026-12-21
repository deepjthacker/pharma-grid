create table if not exists public.catalogue_ai_research_runs (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.distributor_catalogue_import_sessions(id) on delete cascade,
  import_row_id uuid not null references public.distributor_catalogue_import_rows(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete restrict,
  provider text not null,
  model text not null,
  resolution jsonb not null,
  sources jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  constraint catalogue_ai_research_runs_sources_array check (jsonb_typeof(sources) = 'array'),
  constraint catalogue_ai_research_runs_resolution_object check (jsonb_typeof(resolution) = 'object')
);

create index if not exists catalogue_ai_research_runs_row_created_idx
  on public.catalogue_ai_research_runs(import_row_id, created_at desc);
create index if not exists catalogue_ai_research_runs_session_created_idx
  on public.catalogue_ai_research_runs(session_id, created_at desc);

alter table public.catalogue_ai_research_runs enable row level security;
revoke all on public.catalogue_ai_research_runs from anon, authenticated;
grant select on public.catalogue_ai_research_runs to authenticated;

drop policy if exists "Admins can read catalogue AI research history" on public.catalogue_ai_research_runs;
create policy "Admins can read catalogue AI research history"
  on public.catalogue_ai_research_runs
  for select to authenticated
  using (exists (
    select 1 from public.user_roles ur
    where ur.user_id = auth.uid() and ur.role = 'admin'
  ));

comment on table public.catalogue_ai_research_runs is
  'Append-only administrator AI research evidence for staged distributor catalogue rows. Never constitutes approval or a product master write.';
