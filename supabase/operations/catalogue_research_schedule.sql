-- Run in staging only after the worker and scheduler prerequisites are configured.
-- The project URL and worker service identity are supplied by the deployment environment.
-- The named schedule replaces an existing schedule with the same name.
select cron.schedule(
  'catalogue-research-worker',
  '* * * * *',
  $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name='catalogue_project_url')
      || '/functions/v1/catalogue-research-worker',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets where name='catalogue_worker_token')),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000
  );
  $job$
);
