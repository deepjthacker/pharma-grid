-- Finalization must use a source value accepted by distributor_product_catalogue.
do $migration$
declare v_definition text;
begin
  v_definition:=pg_get_functiondef('public.admin_finalize_distributor_catalogue_import_session(uuid)'::regprocedure);
  if position('distributor_import' in v_definition)=0 then
    raise exception 'Expected legacy catalogue source value was not found; refusing unsafe rewrite';
  end if;
  v_definition:=replace(v_definition,'''distributor_import''','''distributor_portal''');
  execute v_definition;
end;
$migration$;