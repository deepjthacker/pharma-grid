-- Durable catalogue research. Apply in staging after the research-history migration.
create table public.catalogue_research_runs_queue (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.distributor_catalogue_import_sessions(id) on delete cascade,
  requested_by uuid not null references auth.users(id),
  state text not null default 'running' check (state in ('running','paused','completed')),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create unique index catalogue_queue_active_session on public.catalogue_research_runs_queue(session_id)
  where state in ('running','paused');

create table public.catalogue_research_jobs (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.catalogue_research_runs_queue(id) on delete cascade,
  row_id uuid not null references public.distributor_catalogue_import_rows(id) on delete cascade,
  state text not null default 'queued' check (state in ('queued','running','succeeded','failed','skipped')),
  attempts integer not null default 0 check (attempts >= 0),
  available_at timestamptz not null default now(),
  lease_until timestamptz,
  lease_token uuid,
  last_error text,
  research_run_id uuid references public.catalogue_ai_research_runs(id) on delete set null,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  unique(run_id,row_id)
);
create index catalogue_jobs_ready on public.catalogue_research_jobs(state,available_at,lease_until);
alter table public.catalogue_ai_research_runs
  add column research_job_id uuid references public.catalogue_research_jobs(id) on delete set null,
  add column usage_metrics jsonb;
create unique index catalogue_history_job_unique on public.catalogue_ai_research_runs(research_job_id)
  where research_job_id is not null;

alter table public.catalogue_research_runs_queue enable row level security;
alter table public.catalogue_research_jobs enable row level security;
revoke all on public.catalogue_research_runs_queue, public.catalogue_research_jobs from anon, authenticated;
grant all on public.catalogue_research_runs_queue, public.catalogue_research_jobs to service_role;

create function public.catalogue_queue_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists(select 1 from public.user_roles where user_id = auth.uid() and role = 'admin');
$$;
revoke all on function public.catalogue_queue_admin() from public;
grant execute on function public.catalogue_queue_admin() to authenticated, service_role;

create function public.enqueue_catalogue_research(p_session_id uuid,p_limit integer default 25) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if not public.catalogue_queue_admin() then raise exception 'Administrator required'; end if;
  if p_limit is null or p_limit<1 or p_limit>25000 then raise exception 'Row limit must be between 1 and 25000'; end if;
  perform 1 from public.distributor_catalogue_import_sessions where id = p_session_id for update;
  if not found then raise exception 'Import session not found'; end if;
  select id into v_id from public.catalogue_research_runs_queue
    where session_id = p_session_id and state in ('running','paused');
  if found then return v_id; end if;
  insert into public.catalogue_research_runs_queue(session_id,requested_by)
    values(p_session_id,auth.uid()) returning id into v_id;
  insert into public.catalogue_research_jobs(run_id,row_id)
    select v_id,r.id from public.distributor_catalogue_import_rows r
    where r.session_id = p_session_id and nullif(trim(r.product_name),'') is not null
      and r.decision is null and r.selected_product_id is null
      and not exists(select 1 from public.catalogue_ai_research_runs h where h.import_row_id = r.id)
    order by r.row_number,r.id limit p_limit;
  if not found then
    update public.catalogue_research_runs_queue set state='completed',completed_at=now() where id=v_id;
  end if;
  return v_id;
end $$;
revoke all on function public.enqueue_catalogue_research(uuid,integer) from public;
grant execute on function public.enqueue_catalogue_research(uuid,integer) to authenticated;

create function public.control_catalogue_research(p_run_id uuid,p_action text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.catalogue_queue_admin() then raise exception 'Administrator required'; end if;
  perform 1 from public.catalogue_research_runs_queue where id=p_run_id for update;
  if not found then raise exception 'Research run not found'; end if;
  if p_action='pause' then
    update public.catalogue_research_runs_queue set state='paused' where id=p_run_id and state='running';
  elsif p_action='resume' then
    update public.catalogue_research_runs_queue set state='running',completed_at=null where id=p_run_id and state='paused';
  elsif p_action='retry_failed' then
    if exists(select 1 from public.catalogue_research_runs_queue q
      join public.catalogue_research_runs_queue other on other.session_id=q.session_id and other.id<>q.id
      where q.id=p_run_id and other.state in ('running','paused')) then
      raise exception 'Another run is active for this session';
    end if;
    update public.catalogue_research_jobs set state='queued',attempts=0,available_at=now(),
      lease_until=null,lease_token=null,last_error=null,finished_at=null where run_id=p_run_id and state='failed';
    if found then
      update public.catalogue_research_runs_queue set state='running',completed_at=null where id=p_run_id;
    end if;
  else raise exception 'Unknown action'; end if;
end $$;
revoke all on function public.control_catalogue_research(uuid,text) from public;
grant execute on function public.control_catalogue_research(uuid,text) to authenticated;

create function public.catalogue_research_progress(p_session_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_run public.catalogue_research_runs_queue; v_result jsonb;
begin
  if not public.catalogue_queue_admin() then raise exception 'Administrator required'; end if;
  select * into v_run from public.catalogue_research_runs_queue where session_id=p_session_id
    order by created_at desc limit 1;
  if not found then return null; end if;
  select jsonb_build_object('id',v_run.id,'state',v_run.state,'created_at',v_run.created_at,
    'total',count(*),'queued',count(*) filter(where j.state='queued'),
    'running',count(*) filter(where j.state='running'),
    'succeeded',count(*) filter(where j.state='succeeded'),
    'failed',count(*) filter(where j.state='failed'),
    'skipped',count(*) filter(where j.state='skipped'),
    'input_tokens',sum((h.usage_metrics->>'input_tokens')::bigint),
    'output_tokens',sum((h.usage_metrics->>'output_tokens')::bigint),
    'estimated_cost_usd',sum((h.usage_metrics->>'estimated_cost_usd')::numeric),
    'priced_rows',count(h.id) filter(where h.usage_metrics->>'estimated_cost_usd' is not null))
    into v_result from public.catalogue_research_jobs j
    left join public.catalogue_ai_research_runs h on h.id=j.research_run_id where j.run_id=v_run.id;
  return v_result;
end $$;
revoke all on function public.catalogue_research_progress(uuid) from public;
grant execute on function public.catalogue_research_progress(uuid) to authenticated;

-- Claims are short transactions. A lease can be reclaimed after a worker stops.
create function public.claim_catalogue_research_job() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_job public.catalogue_research_jobs; v_token uuid := gen_random_uuid();
begin
  update public.catalogue_research_jobs set state='failed',finished_at=now(),
    lease_token=null,lease_until=null,last_error='Worker lease expired after final attempt'
    where state='running' and lease_until < now() and attempts>=3;
  update public.catalogue_research_runs_queue q set state='completed',completed_at=now()
    where q.state='running' and not exists(select 1 from public.catalogue_research_jobs j
      where j.run_id=q.id and j.state in ('queued','running'));
  select j.* into v_job from public.catalogue_research_jobs j
    join public.catalogue_research_runs_queue q on q.id=j.run_id
    where q.state='running' and j.attempts<3 and
      ((j.state='queued' and j.available_at<=now()) or (j.state='running' and j.lease_until<now()))
    order by j.available_at,j.created_at,j.id limit 1 for update of j skip locked;
  if not found then return null; end if;
  update public.catalogue_research_jobs set state='running',attempts=attempts+1,
    lease_token=v_token,lease_until=now()+interval '15 minutes',last_error=null
    where id=v_job.id returning * into v_job;
  return jsonb_build_object('job',to_jsonb(v_job),'requested_by',
    (select requested_by from public.catalogue_research_runs_queue where id=v_job.run_id));
end $$;
revoke all on function public.claim_catalogue_research_job() from public, anon, authenticated;
grant execute on function public.claim_catalogue_research_job() to service_role;

create function public.finish_catalogue_research_job(p_job_id uuid,p_token uuid,p_state text,
  p_research_id uuid default null,p_error text default null) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_job public.catalogue_research_jobs;
begin
  if p_state not in ('succeeded','failed','skipped') then raise exception 'Invalid outcome'; end if;
  select * into v_job from public.catalogue_research_jobs where id=p_job_id
    and state='running' and lease_token=p_token and lease_until>now() for update;
  if not found then return false; end if;
  update public.catalogue_research_jobs set
    state=case when p_state='failed' and attempts<3 then 'queued' else p_state end,
    available_at=case when p_state='failed' and attempts<3
      then now()+make_interval(secs => 30*power(2,attempts-1)::integer) else available_at end,
    finished_at=case when p_state='failed' and attempts<3 then null else now() end,
    lease_token=null,lease_until=null,research_run_id=p_research_id,last_error=left(p_error,500)
    where id=p_job_id;
  update public.catalogue_research_runs_queue q set state='completed',completed_at=now()
    where q.id=v_job.run_id and q.state='running' and not exists(
      select 1 from public.catalogue_research_jobs j where j.run_id=q.id and j.state in ('queued','running'));
  return true;
end $$;
revoke all on function public.finish_catalogue_research_job(uuid,uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.finish_catalogue_research_job(uuid,uuid,text,uuid,text) to service_role;
