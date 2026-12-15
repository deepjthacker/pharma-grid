CREATE OR REPLACE FUNCTION private.submit_distributor_registration(p_account jsonb, p_public_profile jsonb, p_claims jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
DECLARE
  v_user uuid := (select auth.uid());
  v_account_id uuid;
  v_application_id uuid;
  v_claim jsonb;
  v_scope text;
  v_name text;
  v_parent text;
  v_claim_count integer := 0;
  v_company_id uuid;
  v_division_id uuid;
  v_brand_id uuid;
  v_product_id uuid;
  v_linked_company_id uuid;
  v_linked_division_id uuid;
  v_linked_brand_id uuid;
  v_linked_product_id uuid;
  v_record_name text;
  v_record_company_id uuid;
  v_record_subsidiary_id uuid;
  v_record_division_id uuid;
  v_record_brand_id uuid;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Sign in before submitting a distributor registration'; END IF;
  IF jsonb_typeof(p_account) <> 'object' OR jsonb_typeof(p_public_profile) <> 'object' OR jsonb_typeof(p_claims) <> 'array' THEN
    RAISE EXCEPTION 'Invalid registration data';
  END IF;
  IF coalesce(trim(p_account->>'legal_business_name'),'')='' OR
     coalesce(trim(p_account->>'contact_person'),'')='' OR
     coalesce(trim(p_account->>'login_email'),'')='' OR
     coalesce(trim(p_account->>'contact_mobile'),'')='' OR
     coalesce(trim(p_account->>'business_address'),'')='' OR
     coalesce(trim(p_account->>'business_pincode'),'') !~ '^[0-9]{6}$' THEN
    RAISE EXCEPTION 'Complete all required business and contact fields';
  END IF;
  IF coalesce(trim(p_account->>'gstin'),'')='' AND coalesce(trim(p_account->>'drug_license_number'),'')='' THEN
    RAISE EXCEPTION 'GSTIN or drug licence number is required';
  END IF;
  IF jsonb_array_length(p_claims)=0 THEN RAISE EXCEPTION 'Add at least one distributorship claim'; END IF;

  INSERT INTO public.distributor_accounts(
    legal_business_name,gstin,drug_license_number,contact_person,login_email,contact_mobile,
    business_address,business_pincode,business_city_name,business_district_name,business_state_name,created_by
  ) VALUES (
    trim(p_account->>'legal_business_name'),nullif(trim(p_account->>'gstin'),''),nullif(trim(p_account->>'drug_license_number'),''),
    trim(p_account->>'contact_person'),lower(trim(p_account->>'login_email')),trim(p_account->>'contact_mobile'),
    trim(p_account->>'business_address'),trim(p_account->>'business_pincode'),
    nullif(trim(p_account->>'business_city_name'),''),nullif(trim(p_account->>'business_district_name'),''),
    nullif(trim(p_account->>'business_state_name'),''),v_user
  ) RETURNING id INTO v_account_id;

  INSERT INTO public.distributor_memberships(account_id,user_id,member_role,membership_status)
  VALUES(v_account_id,v_user,'owner','active');

  INSERT INTO public.distributor_applications(account_id,submitted_by,status)
  VALUES(v_account_id,v_user,'pending') RETURNING id INTO v_application_id;

  INSERT INTO public.distributor_public_profiles(
    account_id,display_name,public_phone,public_whatsapp,public_email,public_address,city_name,district_name,state_name
  ) VALUES (
    v_account_id,
    coalesce(nullif(trim(p_public_profile->>'display_name'),''),trim(p_account->>'legal_business_name')),
    nullif(trim(p_public_profile->>'public_phone'),''),
    nullif(trim(p_public_profile->>'public_whatsapp'),''),
    nullif(trim(p_public_profile->>'public_email'),''),
    nullif(trim(p_public_profile->>'public_address'),''),
    coalesce(nullif(trim(p_account->>'business_city_name'),''),''),
    coalesce(nullif(trim(p_account->>'business_district_name'),''),''),
    coalesce(nullif(trim(p_account->>'business_state_name'),''),'')
  );

  FOR v_claim IN SELECT value FROM jsonb_array_elements(p_claims)
  LOOP
    v_scope := lower(coalesce(v_claim->>'level',''));
    IF v_scope NOT IN ('company','division','brand','product') THEN RAISE EXCEPTION 'Invalid distributorship scope'; END IF;
    v_name := CASE v_scope
      WHEN 'company' THEN trim(coalesce(v_claim->>'company',''))
      WHEN 'division' THEN trim(coalesce(v_claim->>'division',''))
      WHEN 'brand' THEN trim(coalesce(v_claim->>'brand',''))
      ELSE trim(coalesce(v_claim->>'product',''))
    END;
    v_parent := concat_ws(' · ',
      nullif(trim(v_claim->>'company'),''),
      CASE WHEN v_scope IN ('brand','product') THEN nullif(trim(v_claim->>'division'),'') END,
      CASE WHEN v_scope='product' THEN nullif(trim(v_claim->>'brand'),'') END
    );
    IF v_name='' THEN RAISE EXCEPTION 'A distributorship claim is missing its name'; END IF;
    IF v_scope='division' AND coalesce(trim(v_claim->>'company'),'')='' THEN RAISE EXCEPTION 'A division claim needs its parent company'; END IF;
    IF v_scope='brand' AND (coalesce(trim(v_claim->>'company'),'')='' OR coalesce(trim(v_claim->>'division'),'')='') THEN RAISE EXCEPTION 'A brand claim needs its company and division'; END IF;
    IF v_scope='product' AND (coalesce(trim(v_claim->>'company'),'')='' OR coalesce(trim(v_claim->>'division'),'')='') THEN RAISE EXCEPTION 'A product claim needs its company and division'; END IF;

    v_company_id := NULL; v_division_id := NULL; v_brand_id := NULL; v_product_id := NULL;
    v_linked_company_id := nullif(v_claim->>'company_id','')::uuid;
    v_linked_division_id := nullif(v_claim->>'division_id','')::uuid;
    v_linked_brand_id := nullif(v_claim->>'brand_id','')::uuid;
    v_linked_product_id := nullif(v_claim->>'product_id','')::uuid;

    IF v_scope='company' AND v_linked_company_id IS NOT NULL THEN
      SELECT id,name INTO v_company_id,v_record_name
      FROM public.companies
      WHERE id=v_linked_company_id AND is_published=true;
      IF NOT FOUND OR lower(v_record_name)<>lower(v_name) THEN
        RAISE EXCEPTION 'The selected company is no longer available in the published directory. Search and select it again.';
      END IF;
    END IF;

    IF v_scope='division' AND v_linked_division_id IS NOT NULL THEN
      SELECT id,name,company_id,subsidiary_company_id
      INTO v_division_id,v_record_name,v_record_company_id,v_record_subsidiary_id
      FROM public.divisions
      WHERE id=v_linked_division_id AND is_published=true;
      IF NOT FOUND OR lower(v_record_name)<>lower(v_name) THEN
        RAISE EXCEPTION 'The selected division is no longer available in the published directory. Search and select it again.';
      END IF;
      IF v_linked_company_id IS NOT NULL AND v_linked_company_id NOT IN (v_record_company_id,v_record_subsidiary_id) THEN
        RAISE EXCEPTION 'The selected division does not belong to the selected company.';
      END IF;
      v_company_id := coalesce(v_linked_company_id,v_record_subsidiary_id,v_record_company_id);
    END IF;

    IF v_scope='brand' AND v_linked_brand_id IS NOT NULL THEN
      SELECT id,name,company_id,subsidiary_company_id,division_id
      INTO v_brand_id,v_record_name,v_record_company_id,v_record_subsidiary_id,v_record_division_id
      FROM public.brands
      WHERE id=v_linked_brand_id AND is_published=true;
      IF NOT FOUND OR lower(v_record_name)<>lower(v_name) THEN
        RAISE EXCEPTION 'The selected brand is no longer available in the published directory. Search and select it again.';
      END IF;
      IF v_linked_company_id IS NOT NULL AND v_linked_company_id NOT IN (v_record_company_id,v_record_subsidiary_id) THEN
        RAISE EXCEPTION 'The selected brand does not belong to the selected company.';
      END IF;
      IF v_linked_division_id IS NOT NULL AND v_linked_division_id<>v_record_division_id THEN
        RAISE EXCEPTION 'The selected brand does not belong to the selected division.';
      END IF;
      v_company_id := coalesce(v_linked_company_id,v_record_subsidiary_id,v_record_company_id);
      v_division_id := coalesce(v_linked_division_id,v_record_division_id);
    END IF;

    IF v_scope='product' AND v_linked_product_id IS NOT NULL THEN
      SELECT id,name,company_id,subsidiary_company_id,division_id,brand_id
      INTO v_product_id,v_record_name,v_record_company_id,v_record_subsidiary_id,v_record_division_id,v_record_brand_id
      FROM public.products
      WHERE id=v_linked_product_id AND is_published=true AND lower(coalesce(verification_status,''))<>'rejected';
      IF NOT FOUND OR lower(v_record_name)<>lower(v_name) THEN
        RAISE EXCEPTION 'The selected product is no longer available in the published directory. Search and select it again.';
      END IF;
      IF v_linked_company_id IS NOT NULL AND v_linked_company_id NOT IN (v_record_company_id,v_record_subsidiary_id) THEN
        RAISE EXCEPTION 'The selected product does not belong to the selected company.';
      END IF;
      IF v_linked_division_id IS NOT NULL AND v_linked_division_id<>v_record_division_id THEN
        RAISE EXCEPTION 'The selected product does not belong to the selected division.';
      END IF;
      IF v_linked_brand_id IS NOT NULL AND v_linked_brand_id<>v_record_brand_id THEN
        RAISE EXCEPTION 'The selected product does not belong to the selected brand.';
      END IF;
      v_company_id := coalesce(v_linked_company_id,v_record_company_id,v_record_subsidiary_id);
      v_division_id := coalesce(v_linked_division_id,v_record_division_id);
      v_brand_id := coalesce(v_linked_brand_id,v_record_brand_id);
    ELSE
      IF v_scope<>'company' AND v_linked_company_id IS NOT NULL THEN
        SELECT id INTO v_company_id FROM public.companies WHERE id=v_linked_company_id AND is_published=true;
        IF NOT FOUND THEN RAISE EXCEPTION 'The selected company is no longer available in the published directory.'; END IF;
      END IF;
      IF v_scope NOT IN ('division') AND v_scope NOT IN ('brand') AND v_scope<>'product' AND v_linked_division_id IS NOT NULL THEN
        SELECT id INTO v_division_id FROM public.divisions WHERE id=v_linked_division_id AND is_published=true;
        IF NOT FOUND THEN RAISE EXCEPTION 'The selected division is no longer available in the published directory.'; END IF;
      END IF;
      IF v_scope<>'brand' AND v_scope<>'product' AND v_linked_brand_id IS NOT NULL THEN
        SELECT id INTO v_brand_id FROM public.brands WHERE id=v_linked_brand_id AND is_published=true;
        IF NOT FOUND THEN RAISE EXCEPTION 'The selected brand is no longer available in the published directory.'; END IF;
      END IF;
    END IF;

    INSERT INTO public.distributorship_claims(
      account_id,scope,company_id,division_id,brand_id,product_id,requested_name,requested_parent_name,submitted_by,status
    ) VALUES (
      v_account_id,v_scope,v_company_id,v_division_id,v_brand_id,v_product_id,v_name,nullif(v_parent,''),v_user,'pending'
    );
    v_claim_count := v_claim_count + 1;
  END LOOP;

  INSERT INTO public.audit_events(actor_user_id,account_id,entity_type,entity_id,action,details)
  VALUES(v_user,v_account_id,'distributor_account',v_account_id::text,'registration_submitted',
    jsonb_build_object('claim_count',v_claim_count));

  RETURN jsonb_build_object('account_id',v_account_id,'application_id',v_application_id,'claim_count',v_claim_count,'account_status','pending');
END;
$function$;
