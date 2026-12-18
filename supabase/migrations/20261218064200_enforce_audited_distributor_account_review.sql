-- Keep distributor account status transitions inside the audited review workflow.
-- Legal identity changes still trigger re-verification and now re-open the application queue.

CREATE OR REPLACE FUNCTION private.admin_update_distributor(
  p_account_id uuid,
  p_account jsonb,
  p_profile jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
DECLARE
  v_account public.distributor_accounts;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'Administrator access required.' USING errcode='42501';
  END IF;

  IF coalesce(p_account,'{}'::jsonb) ? 'account_status' THEN
    RAISE EXCEPTION 'Account status must be changed through the dedicated administrator review workflow.';
  END IF;

  UPDATE public.distributor_accounts
  SET legal_business_name=coalesce(p_account->>'legal_business_name',legal_business_name),
      contact_person=coalesce(p_account->>'contact_person',contact_person),
      login_email=coalesce(p_account->>'login_email',login_email),
      contact_mobile=coalesce(p_account->>'contact_mobile',contact_mobile),
      gstin=CASE WHEN p_account ? 'gstin' THEN nullif(p_account->>'gstin','') ELSE gstin END,
      drug_license_number=CASE WHEN p_account ? 'drug_license_number' THEN nullif(p_account->>'drug_license_number','') ELSE drug_license_number END,
      business_address=coalesce(p_account->>'business_address',business_address),
      business_pincode=coalesce(p_account->>'business_pincode',business_pincode),
      city_id=coalesce(nullif(p_account->>'city_id','')::uuid,city_id),
      district_id=coalesce(nullif(p_account->>'district_id','')::uuid,district_id),
      state_id=coalesce(nullif(p_account->>'state_id','')::uuid,state_id),
      business_city_name=coalesce(p_account->>'business_city_name',business_city_name),
      business_district_name=coalesce(p_account->>'business_district_name',business_district_name),
      business_state_name=coalesce(p_account->>'business_state_name',business_state_name),
      updated_at=now()
  WHERE id=p_account_id
  RETURNING * INTO v_account;

  IF NOT FOUND THEN RAISE EXCEPTION 'Distributor account not found.'; END IF;

  UPDATE public.distributor_public_profiles
  SET display_name=coalesce(p_profile->>'display_name',display_name),
      public_phone=CASE WHEN p_profile ? 'public_phone' THEN nullif(p_profile->>'public_phone','') ELSE public_phone END,
      public_whatsapp=CASE WHEN p_profile ? 'public_whatsapp' THEN nullif(p_profile->>'public_whatsapp','') ELSE public_whatsapp END,
      public_email=CASE WHEN p_profile ? 'public_email' THEN nullif(p_profile->>'public_email','') ELSE public_email END,
      public_address=CASE WHEN p_profile ? 'public_address' THEN nullif(p_profile->>'public_address','') ELSE public_address END,
      city_name=coalesce(p_profile->>'city_name',city_name),
      district_name=coalesce(p_profile->>'district_name',district_name),
      state_name=coalesce(p_profile->>'state_name',state_name),
      website_url=CASE WHEN p_profile ? 'website_url' THEN nullif(p_profile->>'website_url','') ELSE website_url END,
      logo_url=CASE WHEN p_profile ? 'logo_url' THEN nullif(p_profile->>'logo_url','') ELSE logo_url END,
      business_description=CASE WHEN p_profile ? 'business_description' THEN nullif(p_profile->>'business_description','') ELSE business_description END,
      public_listing_enabled=coalesce((p_profile->>'public_listing_enabled')::boolean,public_listing_enabled),
      updated_at=now()
  WHERE account_id=p_account_id;

  RETURN to_jsonb(v_account);
END;
$function$;

CREATE OR REPLACE FUNCTION private.sync_distributor_application_on_legal_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
DECLARE
  v_note text := 'Legal business or licensing information was changed and requires administrator re-verification.';
  v_changed_fields text[] := ARRAY[]::text[];
BEGIN
  IF NEW.legal_business_name IS DISTINCT FROM OLD.legal_business_name THEN
    v_changed_fields := array_append(v_changed_fields,'legal_business_name');
  END IF;
  IF NEW.gstin IS DISTINCT FROM OLD.gstin THEN
    v_changed_fields := array_append(v_changed_fields,'gstin');
  END IF;
  IF NEW.drug_license_number IS DISTINCT FROM OLD.drug_license_number THEN
    v_changed_fields := array_append(v_changed_fields,'drug_license_number');
  END IF;

  INSERT INTO public.distributor_applications(
    account_id,submitted_by,status,submitted_at,reviewed_at,reviewed_by,review_note
  )
  VALUES(
    NEW.id,coalesce(NEW.created_by,auth.uid()),'pending',coalesce(NEW.submitted_at,now()),NULL,NULL,v_note
  )
  ON CONFLICT(account_id) DO UPDATE
    SET status='pending',
        submitted_at=excluded.submitted_at,
        reviewed_at=NULL,
        reviewed_by=NULL,
        review_note=v_note;

  INSERT INTO public.audit_events(actor_user_id,account_id,entity_type,entity_id,action,details)
  VALUES(
    coalesce(auth.uid(),NEW.created_by),
    NEW.id,
    'distributor_account',
    NEW.id::text,
    'account_reverification_required',
    jsonb_build_object('reason','legal_profile_changed','changed_fields',to_jsonb(v_changed_fields))
  );

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.sync_distributor_application_on_legal_change() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_sync_distributor_application_on_legal_change ON public.distributor_accounts;
CREATE TRIGGER trg_sync_distributor_application_on_legal_change
AFTER UPDATE OF legal_business_name,gstin,drug_license_number
ON public.distributor_accounts
FOR EACH ROW
WHEN (
  OLD.legal_business_name IS DISTINCT FROM NEW.legal_business_name
  OR OLD.gstin IS DISTINCT FROM NEW.gstin
  OR OLD.drug_license_number IS DISTINCT FROM NEW.drug_license_number
)
EXECUTE FUNCTION private.sync_distributor_application_on_legal_change();
