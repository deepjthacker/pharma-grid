-- Pending Review includes unresolved distributor decisions and submitted proposals awaiting admin review.
-- Approved includes proposals explicitly linked to existing master products.
do $migration$
declare v_definition text;
begin
  v_definition:=pg_get_functiondef('public.fetch_distributor_catalogue_import_page(uuid,integer,integer,text,text)'::regprocedure);
  if position('r.decision is null' in v_definition)=0 or position('r.proposal_status=''approved''' in v_definition)=0 then
    raise exception 'Expected catalogue review filters were not found; refusing unsafe rewrite';
  end if;
  v_definition:=replace(v_definition,'r.decision is null','(r.decision is null or r.proposal_status=''pending'')');
  v_definition:=replace(v_definition,'r.proposal_status=''approved''','r.proposal_status in (''approved'',''linked_existing'')');
  execute v_definition;
end;
$migration$;