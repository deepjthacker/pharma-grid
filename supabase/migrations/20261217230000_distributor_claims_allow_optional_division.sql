DO $migration$
DECLARE
  v_definition text;
  v_old_brand text := $old$IF v_scope='brand' AND (coalesce(trim(v_claim->>'company'),'')='' OR coalesce(trim(v_claim->>'division'),'')='') THEN RAISE EXCEPTION 'A brand claim needs its company and division'; END IF;$old$;
  v_new_brand text := $new$IF v_scope='brand' AND coalesce(trim(v_claim->>'company'),'')='' THEN RAISE EXCEPTION 'A brand claim needs its parent company'; END IF;$new$;
  v_old_product text := $old$IF v_scope='product' AND (coalesce(trim(v_claim->>'company'),'')='' OR coalesce(trim(v_claim->>'division'),'')='') THEN RAISE EXCEPTION 'A product claim needs its company and division'; END IF;$old$;
  v_new_product text := $new$IF v_scope='product' AND coalesce(trim(v_claim->>'company'),'')='' THEN RAISE EXCEPTION 'A product claim needs its parent company'; END IF;$new$;
BEGIN
  SELECT pg_get_functiondef('private.submit_distributor_registration(jsonb,jsonb,jsonb)'::regprocedure)
  INTO v_definition;
  IF position(v_old_brand in v_definition)=0 OR position(v_old_product in v_definition)=0 THEN
    RAISE EXCEPTION 'Expected distributor registration validation clauses were not found; migration stopped without changing the function.';
  END IF;
  v_definition := replace(v_definition,v_old_brand,v_new_brand);
  v_definition := replace(v_definition,v_old_product,v_new_product);
  EXECUTE v_definition;
END
$migration$;