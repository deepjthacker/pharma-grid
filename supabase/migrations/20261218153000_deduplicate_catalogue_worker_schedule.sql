-- Keep a single minute scheduler for the catalogue worker.
-- The worker itself handles bounded chunks and retries; duplicate cron schedules
-- add load without increasing safe throughput.
do $$
declare v_job record;
begin
  for v_job in
    select jobid
    from cron.job
    where command='select private.process_distributor_catalogue_import_queue_safely();'
      and jobid<>(select min(jobid) from cron.job where command='select private.process_distributor_catalogue_import_queue_safely();')
  loop
    perform cron.unschedule(v_job.jobid);
  end loop;
end;
$$;