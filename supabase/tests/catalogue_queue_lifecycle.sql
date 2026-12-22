do $$
declare
  session_id uuid := '00000000-0000-0000-0000-000000000002';
  run_id uuid;
  claim jsonb;
  job_id uuid;
  token uuid;
  progress jsonb;
begin
  run_id := public.enqueue_catalogue_research(session_id,2);
  if public.enqueue_catalogue_research(session_id,2) <> run_id then raise exception 'Duplicate run'; end if;
  progress := public.catalogue_research_progress(session_id);
  if (progress->>'queued')::int <> 2 then raise exception 'Expected two queued rows'; end if;
  perform public.control_catalogue_research(run_id,'pause');
  if public.claim_catalogue_research_job() is not null then raise exception 'Paused run was claimed'; end if;
  perform public.control_catalogue_research(run_id,'resume');
  claim := public.claim_catalogue_research_job();
  job_id := (claim->'job'->>'id')::uuid;
  token := (claim->'job'->>'lease_token')::uuid;
  if job_id is null then raise exception 'Claim missing'; end if;
  update public.catalogue_research_jobs set available_at=now()+interval '1 hour' where state='queued';
  update public.catalogue_research_jobs set lease_until=now()-interval '1 second' where id=job_id;
  claim := public.claim_catalogue_research_job();
  if (claim->'job'->>'id')::uuid is distinct from job_id then raise exception 'Expired lease was not reclaimed'; end if;
  if public.finish_catalogue_research_job(job_id,token,'succeeded') then raise exception 'Stale lease finished'; end if;
  token := (claim->'job'->>'lease_token')::uuid;
  if not public.finish_catalogue_research_job(job_id,token,'succeeded') then raise exception 'Finish failed'; end if;
  update public.catalogue_research_jobs set available_at=now() where state='queued';
  claim := public.claim_catalogue_research_job();
  job_id := (claim->'job'->>'id')::uuid;
  token := (claim->'job'->>'lease_token')::uuid;
  if not public.finish_catalogue_research_job(job_id,token,'failed',null,'temporary') then raise exception 'Retry failed'; end if;
  update public.catalogue_research_jobs set available_at=now() where id=job_id;
  claim := public.claim_catalogue_research_job();
  update public.catalogue_research_jobs set attempts=3 where id=job_id;
  token := (claim->'job'->>'lease_token')::uuid;
  if not public.finish_catalogue_research_job(job_id,token,'failed',null,'final') then raise exception 'Final failure failed'; end if;
  progress := public.catalogue_research_progress(session_id);
  if progress->>'state' <> 'completed' or (progress->>'failed')::int <> 1 or (progress->>'succeeded')::int <> 1 then
    raise exception 'Unexpected completion: %',progress;
  end if;
  perform public.control_catalogue_research(run_id,'retry_failed');
  progress := public.catalogue_research_progress(session_id);
  if (progress->>'queued')::int <> 1 then raise exception 'Failed row was not requeued'; end if;
end $$;
