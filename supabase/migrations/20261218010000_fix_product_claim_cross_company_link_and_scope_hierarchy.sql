CREATE OR REPLACE FUNCTION public.validate_distributorship_claim_target()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public'
AS $function$
DECLARE
  v_name text;
  v_published boolean;
  v_status text;
  v_company_id uuid;
  v_division_id uuid;
  v_brand_id uuid;
  v_subsidiary_id uuid;
BEGIN
  CASE NEW.scope
    WHEN 'company' THEN
      IF NEW.company_id IS NULL THEN RETURN NEW; END IF;
      SELECT name,is_published,verification_status
      INTO v_name,v_published,v_status
      FROM public.companies WHERE id=NEW.company_id;
      IF v_name IS NULL OR v_published IS DISTINCT FROM true OR lower(coalesce(v_status,''))='rejected' THEN
        RAISE EXCEPTION 'The selected company master record is not eligible for a distributorship claim';
      END IF;
      NEW.requested_name:=v_name;

    WHEN 'division' THEN
      IF NEW.division_id IS NULL THEN RETURN NEW; END IF;
      SELECT d.name,d.is_published,d.verification_status,
             coalesce(d.company_id,sc.parent_company_id)
      INTO v_name,v_published,v_status,v_company_id
      FROM public.divisions d
      LEFT JOIN public.subsidiary_companies sc ON sc.id=d.subsidiary_company_id
      WHERE d.id=NEW.division_id;
      IF v_name IS NULL OR v_published IS DISTINCT FROM true OR lower(coalesce(v_status,''))='rejected' THEN
        RAISE EXCEPTION 'The selected division master record is not eligible for a distributorship claim';
      END IF;
      NEW.company_id:=v_company_id;
      NEW.requested_name:=v_name;

    WHEN 'brand' THEN
      IF NEW.brand_id IS NULL THEN RETURN NEW; END IF;
      SELECT b.name,b.is_published,b.verification_status,
             coalesce(b.company_id,sc.parent_company_id),b.division_id
      INTO v_name,v_published,v_status,v_company_id,v_division_id
      FROM public.brands b
      LEFT JOIN public.subsidiary_companies sc ON sc.id=b.subsidiary_company_id
      WHERE b.id=NEW.brand_id;
      IF v_name IS NULL OR v_published IS DISTINCT FROM true OR lower(coalesce(v_status,''))='rejected' THEN
        RAISE EXCEPTION 'The selected brand master record is not eligible for a distributorship claim';
      END IF;
      NEW.company_id:=v_company_id;
      NEW.division_id:=v_division_id;
      NEW.requested_name:=v_name;

    WHEN 'product' THEN
      IF NEW.product_id IS NULL THEN RETURN NEW; END IF;
      SELECT p.name,p.is_published,p.verification_status,
             coalesce(p.company_id,sc.parent_company_id),p.division_id,p.brand_id
      INTO v_name,v_published,v_status,v_company_id,v_division_id,v_brand_id
      FROM public.products p
      LEFT JOIN public.subsidiary_companies sc ON sc.id=p.subsidiary_company_id
      WHERE p.id=NEW.product_id;
      IF v_name IS NULL OR v_published IS DISTINCT FROM true OR lower(coalesce(v_status,''))='rejected' THEN
        RAISE EXCEPTION 'The selected product master record is not eligible for a distributorship claim';
      END IF;
      NEW.company_id:=v_company_id;
      NEW.division_id:=v_division_id;
      NEW.brand_id:=v_brand_id;
      NEW.requested_name:=v_name;

    ELSE
      RAISE EXCEPTION 'Unsupported distributorship claim scope';
  END CASE;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_review_product_match(
  p_review_id uuid,
  p_decision text,
  p_note text DEFAULT NULL,
  p_add_alias boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO 'pg_catalog','public','private'
AS $function$
DECLARE
  v_review public.product_match_reviews%rowtype;
  v_claim public.distributorship_claims%rowtype;
  v_product public.products%rowtype;
  v_company_name text;
  v_subsidiary_name text;
  v_submitted_company text;
  v_alias_rows integer:=0;
BEGIN
  IF NOT private.is_admin() THEN RAISE EXCEPTION 'Administrator access required'; END IF;
  IF p_decision NOT IN ('approved_match','marked_separate','correction_requested','dismissed') THEN
    RAISE EXCEPTION 'Invalid product match decision';
  END IF;

  SELECT * INTO v_review FROM public.product_match_reviews WHERE id=p_review_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product match review not found'; END IF;
  IF v_review.status<>'pending_review' THEN RAISE EXCEPTION 'This product match review has already been decided'; END IF;

  SELECT * INTO v_claim FROM public.distributorship_claims WHERE id=v_review.claim_id FOR UPDATE;
  IF NOT FOUND OR v_claim.scope<>'product' OR v_claim.status<>'pending' THEN
    RAISE EXCEPTION 'The product claim is no longer pending review';
  END IF;

  IF p_decision='approved_match' THEN
    IF v_review.candidate_product_id IS NULL THEN RAISE EXCEPTION 'A candidate product is required to approve a match'; END IF;
    IF v_review.match_level='distinct_product' THEN
      RAISE EXCEPTION 'This candidate has a conflicting product identity and cannot be linked';
    END IF;

    SELECT * INTO v_product
    FROM public.products
    WHERE id=v_review.candidate_product_id
      AND is_published=true
      AND lower(coalesce(verification_status,''))<>'rejected';
    IF NOT FOUND THEN RAISE EXCEPTION 'Only published, non-rejected master products can be linked'; END IF;
    IF v_product.company_id IS NULL AND v_product.subsidiary_company_id IS NULL THEN
      RAISE EXCEPTION 'The candidate product has no canonical company relationship';
    END IF;

    SELECT c.name INTO v_company_name FROM public.companies c WHERE c.id=coalesce(v_product.company_id,(SELECT sc.parent_company_id FROM public.subsidiary_companies sc WHERE sc.id=v_product.subsidiary_company_id));
    SELECT sc.name INTO v_subsidiary_name FROM public.subsidiary_companies sc WHERE sc.id=v_product.subsidiary_company_id;
    v_submitted_company:=nullif(trim(split_part(coalesce(v_claim.requested_parent_name,''),'·',1)),'');
    
    UPDATE public.distributorship_claims
    SET product_id=v_product.id,
        company_id=coalesce(v_product.company_id,(SELECT sc.parent_company_id FROM public.subsidiary_companies sc WHERE sc.id=v_product.subsidiary_company_id)),
        division_id=v_product.division_id,
        brand_id=v_product.brand_id
    WHERE id=v_claim.id;

    IF p_add_alias
       AND v_product.verification_status='verified'
       AND v_product.company_id IS NOT NULL
       AND v_submitted_company IS NOT NULL
       AND regexp_replace(lower(trim(v_submitted_company)),'[^a-z0-9]+','','g')
           IN (
             regexp_replace(lower(trim(coalesce(v_company_name,''))),'[^a-z0-9]+','','g'),
             regexp_replace(lower(trim(coalesce(v_subsidiary_name,''))),'[^a-z0-9]+','','g')
           )
       AND regexp_replace(lower(trim(v_claim.requested_name)),'[^a-z0-9]+','','g')
           <> regexp_replace(lower(trim(v_product.name)),'[^a-z0-9]+','','g') THEN
      INSERT INTO public.product_aliases(
        product_id,company_id,alias_name,normalized_alias,source,
        verification_status,created_by,reviewed_by,reviewed_at
      ) VALUES(
        v_product.id,v_product.company_id,v_claim.requested_name,
        regexp_replace(lower(trim(v_claim.requested_name)),'[^a-z0-9]+',' ','g'),
        'admin_review','verified',auth.uid(),auth.uid(),now()
      ) ON CONFLICT DO NOTHING;
      GET DIAGNOSTICS v_alias_rows=ROW_COUNT;
    END IF;
  ELSIF p_decision='correction_requested' AND coalesce(trim(p_note),'')='' THEN
    RAISE EXCEPTION 'A review note is required when requesting a correction';
  END IF;

  UPDATE public.product_match_reviews
  SET status=p_decision,admin_note=nullif(trim(p_note),''),reviewed_by=auth.uid(),reviewed_at=now()
  WHERE id=v_review.id;

  INSERT INTO public.audit_events(actor_user_id,account_id,entity_type,entity_id,action,details)
  VALUES(auth.uid(),v_claim.account_id,'product_match_review',v_review.id::text,p_decision,
    jsonb_build_object('claim_id',v_claim.id,'candidate_product_id',v_review.candidate_product_id,
      'match_level',v_review.match_level,'alias_saved',v_alias_rows>0,'note',nullif(trim(p_note),'')));

  RETURN jsonb_build_object('review_id',v_review.id,'decision',p_decision,'claim_id',v_claim.id,
    'linked_product_id',case when p_decision='approved_match' then v_product.id else null end,
    'alias_saved',v_alias_rows>0);
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_review_product_match(uuid,text,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_review_product_match(uuid,text,text,boolean) TO authenticated;
