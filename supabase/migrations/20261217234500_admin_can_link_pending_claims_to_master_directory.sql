CREATE OR REPLACE FUNCTION public.admin_link_distributorship_claim(
  p_claim_id uuid,
  p_target_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
DECLARE
  v_user uuid:=auth.uid();
  v_account_id uuid;
  v_scope text;
  v_status text;
  v_name text;
  v_parent text;
  v_company_id uuid;
  v_division_id uuid;
  v_brand_id uuid;
  v_product_id uuid;
  v_old_links jsonb;
BEGIN
  IF v_user IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'Administrator access required';
  END IF;
  IF p_target_id IS NULL THEN RAISE EXCEPTION 'Select a master directory record'; END IF;

  SELECT account_id,scope,status,
         jsonb_build_object('company_id',company_id,'division_id',division_id,'brand_id',brand_id,'product_id',product_id)
    INTO v_account_id,v_scope,v_status,v_old_links
  FROM public.distributorship_claims
  WHERE id=p_claim_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Distributorship claim not found'; END IF;
  IF v_status NOT IN ('pending','correction_requested') THEN
    RAISE EXCEPTION 'Only pending or correction-requested claims can be linked';
  END IF;

  CASE v_scope
    WHEN 'company' THEN
      SELECT id,name INTO v_company_id,v_name FROM public.companies
      WHERE id=p_target_id AND is_published=true AND lower(coalesce(verification_status,''))<>'rejected';
      IF v_company_id IS NULL THEN RAISE EXCEPTION 'Select a published company record'; END IF;
    WHEN 'division' THEN
      SELECT d.id,d.name,d.company_id,c.name
        INTO v_division_id,v_name,v_company_id,v_parent
      FROM public.divisions d LEFT JOIN public.companies c ON c.id=d.company_id
      WHERE d.id=p_target_id AND d.is_published=true AND lower(coalesce(d.verification_status,''))<>'rejected';
      IF v_division_id IS NULL THEN RAISE EXCEPTION 'Select a published division record'; END IF;
    WHEN 'brand' THEN
      SELECT b.id,b.name,b.company_id,b.division_id,c.name,d.name
        INTO v_brand_id,v_name,v_company_id,v_division_id,v_parent,v_name
      FROM public.brands b
      LEFT JOIN public.companies c ON c.id=b.company_id
      LEFT JOIN public.divisions d ON d.id=b.division_id
      WHERE b.id=p_target_id AND b.is_published=true AND lower(coalesce(b.verification_status,''))<>'rejected';
      IF v_brand_id IS NULL THEN RAISE EXCEPTION 'Select a published brand record'; END IF;
      v_parent:=concat_ws(' · ',v_parent,v_name);
      SELECT name INTO v_name FROM public.brands WHERE id=v_brand_id;
    WHEN 'product' THEN
      SELECT p.id,p.name,p.company_id,p.division_id,p.brand_id,c.name,d.name,b.name
        INTO v_product_id,v_name,v_company_id,v_division_id,v_brand_id,v_parent,v_name,v_name
      FROM public.products p
      LEFT JOIN public.companies c ON c.id=p.company_id
      LEFT JOIN public.divisions d ON d.id=p.division_id
      LEFT JOIN public.brands b ON b.id=p.brand_id
      WHERE p.id=p_target_id AND p.is_published=true AND lower(coalesce(p.verification_status,''))<>'rejected';
      IF v_product_id IS NULL THEN RAISE EXCEPTION 'Select a published product record'; END IF;
      SELECT concat_ws(' · ',c.name,d.name,b.name)
        INTO v_parent
      FROM public.products p
      LEFT JOIN public.companies c ON c.id=p.company_id
      LEFT JOIN public.divisions d ON d.id=p.division_id
      LEFT JOIN public.brands b ON b.id=p.brand_id
      WHERE p.id=v_product_id;
      SELECT name INTO v_name FROM public.products WHERE id=v_product_id;
    ELSE
      RAISE EXCEPTION 'Unsupported claim scope';
  END CASE;

  IF EXISTS(
    SELECT 1 FROM public.distributorship_claims c
    WHERE c.account_id=v_account_id AND c.id<>p_claim_id
      AND c.scope=v_scope AND c.status IN ('pending','approved','correction_requested')
      AND CASE v_scope
        WHEN 'company' THEN c.company_id=v_company_id
        WHEN 'division' THEN c.division_id=v_division_id
        WHEN 'brand' THEN c.brand_id=v_brand_id
        WHEN 'product' THEN c.product_id=v_product_id
        ELSE false
      END
  ) THEN RAISE EXCEPTION 'This distributor already has a claim for the selected master record'; END IF;

  UPDATE public.distributorship_claims
  SET requested_name=v_name,
      requested_parent_name=CASE WHEN v_scope='company' THEN NULL ELSE nullif(v_parent,'') END,
      company_id=CASE WHEN v_scope='company' THEN v_company_id ELSE NULL END,
      division_id=CASE WHEN v_scope='division' THEN v_division_id ELSE NULL END,
      brand_id=CASE WHEN v_scope='brand' THEN v_brand_id ELSE NULL END,
      product_id=CASE WHEN v_scope='product' THEN v_product_id ELSE NULL END,
      review_note=NULL,
      reviewed_at=NULL,
      reviewed_by=NULL
  WHERE id=p_claim_id;

  INSERT INTO public.audit_events(actor_user_id,account_id,entity_type,entity_id,action,details)
  VALUES(v_user,v_account_id,'distributorship_claim',p_claim_id::text,'claim_linked_to_master',
    jsonb_build_object('scope',v_scope,'old_links',v_old_links,'target_id',p_target_id,'target_name',v_name));

  RETURN jsonb_build_object('claim_id',p_claim_id,'scope',v_scope,'target_id',p_target_id,'target_name',v_name,'status',v_status);
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_link_distributorship_claim(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_link_distributorship_claim(uuid,uuid) TO authenticated;