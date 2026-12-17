CREATE OR REPLACE FUNCTION public.validate_distributorship_claim_target()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public'
AS $function$
DECLARE
  v_name text;v_published boolean;v_status text;v_company_id uuid;v_division_id uuid;v_brand_id uuid;
BEGIN
  CASE NEW.scope
    WHEN 'company' THEN
      IF NEW.company_id IS NULL THEN RETURN NEW; END IF;
      SELECT name,is_published,verification_status INTO v_name,v_published,v_status
      FROM public.companies WHERE id=NEW.company_id;
      IF v_name IS NULL OR v_published IS DISTINCT FROM true OR lower(coalesce(v_status,''))='rejected' THEN
        RAISE EXCEPTION 'The selected company master record is not eligible for a distributorship claim';
      END IF;
      NEW.requested_name:=v_name;

    WHEN 'division' THEN
      IF NEW.division_id IS NULL THEN RETURN NEW; END IF;
      SELECT d.name,d.is_published,d.verification_status,coalesce(d.company_id,sc.parent_company_id)
      INTO v_name,v_published,v_status,v_company_id
      FROM public.divisions d
      LEFT JOIN public.subsidiary_companies sc ON sc.id=d.subsidiary_company_id
      WHERE d.id=NEW.division_id;
      IF v_name IS NULL OR v_published IS DISTINCT FROM true OR lower(coalesce(v_status,''))='rejected' THEN
        RAISE EXCEPTION 'The selected division master record is not eligible for a distributorship claim';
      END IF;
      NEW.company_id:=v_company_id;NEW.requested_name:=v_name;

    WHEN 'brand' THEN
      IF NEW.brand_id IS NULL THEN RETURN NEW; END IF;
      SELECT b.name,b.is_published,b.verification_status,coalesce(b.company_id,d.company_id),b.division_id
      INTO v_name,v_published,v_status,v_company_id,v_division_id
      FROM public.brands b
      LEFT JOIN public.divisions d ON d.id=b.division_id
      WHERE b.id=NEW.brand_id;
      IF v_name IS NULL OR v_published IS DISTINCT FROM true OR lower(coalesce(v_status,''))='rejected' THEN
        RAISE EXCEPTION 'The selected brand master record is not eligible for a distributorship claim';
      END IF;
      NEW.company_id:=v_company_id;NEW.division_id:=v_division_id;NEW.requested_name:=v_name;

    WHEN 'product' THEN
      IF NEW.product_id IS NULL THEN RETURN NEW; END IF;
      SELECT p.name,p.is_published,p.verification_status,coalesce(p.company_id,sc.parent_company_id),p.division_id,p.brand_id
      INTO v_name,v_published,v_status,v_company_id,v_division_id,v_brand_id
      FROM public.products p
      LEFT JOIN public.subsidiary_companies sc ON sc.id=p.subsidiary_company_id
      WHERE p.id=NEW.product_id;
      IF v_name IS NULL OR v_published IS DISTINCT FROM true OR lower(coalesce(v_status,''))='rejected' THEN
        RAISE EXCEPTION 'The selected product master record is not eligible for a distributorship claim';
      END IF;
      NEW.company_id:=v_company_id;NEW.division_id:=v_division_id;NEW.brand_id:=v_brand_id;NEW.requested_name:=v_name;

    ELSE
      RAISE EXCEPTION 'Unsupported distributorship claim scope';
  END CASE;
  RETURN NEW;
END;
$function$;
