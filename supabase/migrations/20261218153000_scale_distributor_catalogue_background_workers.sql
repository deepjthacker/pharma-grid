-- Three independent workers can process separate sessions concurrently.
-- Each worker locks one session with FOR UPDATE SKIP LOCKED and handles one 100-row chunk.
do $migration$
begin
  if not exists(select 1 from cron.job where jobname='distributor-catalogue-import-worker-2') then
    perform cron.schedule('distributor-catalogue-import-worker-2','* * * * *','select private.process_distributor_catalogue_import_queue_safely();');
  end if;
  if not exists(select 1 from cron.job where jobname='distributor-catalogue-import-worker-3') then
    perform cron.schedule('distributor-catalogue-import-worker-3','* * * * *','select private.process_distributor_catalogue_import_queue_safely();');
  end if;
end;
$migration$;