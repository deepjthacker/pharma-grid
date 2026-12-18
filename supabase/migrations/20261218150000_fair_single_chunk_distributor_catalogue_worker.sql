-- Process one 100-row chunk per scheduler invocation and rotate fairly by last update.
-- This keeps each database transaction bounded and prevents the oldest large session
-- from monopolizing the worker when multiple distributors upload concurrently.
do $migration$
declare
  v_definition text;
begin
  v_definition:=pg_get_functiondef('private.process_distributor_catalogue_import_queue()'::regprocedure);
  if position('order by created_at' in v_definition)=0 or position('limit 3' in v_definition)=0 then
    raise exception 'Expected worker queue ordering was not found; refusing an unsafe rewrite';
  end if;
  v_definition:=replace(v_definition,'order by created_at','order by updated_at,created_at');
  v_definition:=replace(v_definition,'limit 3','limit 1');
  execute v_definition;
end;
$migration$;