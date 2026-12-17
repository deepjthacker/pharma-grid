ALTER TABLE public.distributorship_claims
  ADD CONSTRAINT distributorship_claims_approved_requires_master_link
  CHECK (
    status <> 'approved'
    OR (scope='company' AND company_id IS NOT NULL AND division_id IS NULL AND brand_id IS NULL AND product_id IS NULL)
    OR (scope='division' AND company_id IS NULL AND division_id IS NOT NULL AND brand_id IS NULL AND product_id IS NULL)
    OR (scope='brand' AND company_id IS NULL AND division_id IS NULL AND brand_id IS NOT NULL AND product_id IS NULL)
    OR (scope='product' AND company_id IS NULL AND division_id IS NULL AND brand_id IS NULL AND product_id IS NOT NULL)
  );

CREATE OR REPLACE FUNCTION private.review_distributorship_claim(
  p_claim_id uuid,
  p_decision text,
  p_note text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
DECLARE
  v_account_id uuid;
  v_old_status text;
  v_account_status text;
  v_scope text;
  v_company_id uuid;
  v_division_id uuid;
  v_brand_id uuid;
  v_product_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'Administrator access required';
  END IF;
  IF p_decision NOT IN ('approved','rejected','correction_requested','withdrawn') THEN
    RAISE EXCEPTION 'Invalid claim decision';
  END IF;

  SELECT account_id,status,scope,company_id,division_id,brand_id,product_id
    INTO v_account_id,v_old_status,v_scope,v_company_id,v_division_id,v_brand_id,v_product_id
  FROM public.distributorship_claims
  WHERE id=p_claim_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Distributorship claim not found'; END IF;

  SELECT account_status INTO v_account_status
  FROM public.distributor_accounts WHERE id=v_account_id;

  IF p_decision='approved' THEN
    IF v_account_status<>'approved' THEN
      RAISE EXCEPTION 'Approve the distributor account before approving its distributorship claims';
    END IF;

    CASE v_scope
      WHEN 'company' THEN
        IF v_company_id IS NULL OR NOT EXISTS(
          SELECT 1 FROM public.companies
          WHERE id=v_company_id AND is_published=true
            AND lower(coalesce(verification_status,''))<>'rejected'
        ) THEN
          RAISE EXCEPTION 'Link this claim to a published company record before approval. If it is missing, review the directory proposal first.';
        END IF;
      WHEN 'division' THEN
        IF v_division_id IS NULL OR NOT EXISTS(
          SELECT 1 FROM public.divisions
          WHERE id=v_division_id AND is_published=true
            AND lower(coalesce(verification_status,''))<>'rejected'
        ) THEN
          RAISE EXCEPTION 'Link this claim to a published division record before approval. If it is missing, review the directory proposal first.';
        END IF;
      WHEN 'brand' THEN
        IF v_brand_id IS NULL OR NOT EXISTS(
          SELECT 1 FROM public.brands
          WHERE id=v_brand_id AND is_published=true
            AND lower(coalesce(verification_status,''))<>'rejected'
        ) THEN
          RAISE EXCEPTION 'Link this claim to a published brand record before approval. If it is missing, review the directory proposal first.';
        END IF;
      WHEN 'product' THEN
        IF v_product_id IS NULL OR NOT EXISTS(
          SELECT 1 FROM public.products
          WHERE id=v_product_id AND is_published=true
            AND lower(coalesce(verification_status,''))<>'rejected'
        ) THEN
          RAISE EXCEPTION 'Link this claim to a published product record before approval. If it is missing, review the directory proposal first.';
        END IF;
      ELSE
        RAISE EXCEPTION 'Unsupported distributorship claim scope';
    END CASE;
  END IF;

  UPDATE public.distributorship_claims
  SET status=p_decision,reviewed_at=now(),reviewed_by=auth.uid(),review_note=p_note
  WHERE id=p_claim_id;

  INSERT INTO public.audit_events(actor_user_id,account_id,entity_type,entity_id,action,details)
  VALUES(
    auth.uid(),v_account_id,'distributorship_claim',p_claim_id::text,'claim_'||p_decision,
    jsonb_build_object('previous_status',v_old_status,'note',p_note,'scope',v_scope)
  );
END;
$function$;