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
BEGIN
  IF NEW.company_id IS NOT NULL THEN
    SELECT name,is_published,verification_status INTO v_name,v_published,v_status
    FROM public.companies WHERE id=NEW.company_id;
  ELSIF NEW.division_id IS NOT NULL THEN
    SELECT name,is_published,verification_status INTO v_name,v_published,v_status
    FROM public.divisions WHERE id=NEW.division_id;
  ELSIF NEW.brand_id IS NOT NULL THEN
    SELECT name,is_published,verification_status INTO v_name,v_published,v_status
    FROM public.brands WHERE id=NEW.brand_id;
  ELSIF NEW.product_id IS NOT NULL THEN
    SELECT name,is_published,verification_status INTO v_name,v_published,v_status
    FROM public.products WHERE id=NEW.product_id;
  ELSE
    RETURN NEW;
  END IF;

  IF v_name IS NULL OR v_published IS DISTINCT FROM true OR lower(coalesce(v_status,''))='rejected' THEN
    RAISE EXCEPTION 'The selected master directory record is not eligible for a distributorship claim';
  END IF;

  -- Once a canonical record is selected, store its canonical name rather
  -- than an editable alias from the distributor form.
  NEW.requested_name:=v_name;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_validate_distributorship_claim_target ON public.distributorship_claims;
CREATE TRIGGER trg_validate_distributorship_claim_target
BEFORE INSERT OR UPDATE OF scope,company_id,division_id,brand_id,product_id,requested_name
ON public.distributorship_claims
FOR EACH ROW EXECUTE FUNCTION public.validate_distributorship_claim_target();

CREATE UNIQUE INDEX IF NOT EXISTS distributorship_claims_active_company_unique
ON public.distributorship_claims(account_id,company_id)
WHERE scope='company' AND company_id IS NOT NULL
  AND status IN ('pending','approved','correction_requested');

CREATE UNIQUE INDEX IF NOT EXISTS distributorship_claims_active_division_unique
ON public.distributorship_claims(account_id,division_id)
WHERE scope='division' AND division_id IS NOT NULL
  AND status IN ('pending','approved','correction_requested');

CREATE UNIQUE INDEX IF NOT EXISTS distributorship_claims_active_brand_unique
ON public.distributorship_claims(account_id,brand_id)
WHERE scope='brand' AND brand_id IS NOT NULL
  AND status IN ('pending','approved','correction_requested');

CREATE UNIQUE INDEX IF NOT EXISTS distributorship_claims_active_product_unique
ON public.distributorship_claims(account_id,product_id)
WHERE scope='product' AND product_id IS NOT NULL
  AND status IN ('pending','approved','correction_requested');

CREATE UNIQUE INDEX IF NOT EXISTS distributorship_claims_active_unlinked_unique
ON public.distributorship_claims(
  account_id,
  scope,
  lower(regexp_replace(trim(coalesce(requested_name,'')),'[^a-z0-9]+','','g')),
  lower(regexp_replace(trim(coalesce(requested_parent_name,'')),'[^a-z0-9]+','','g'))
)
WHERE company_id IS NULL AND division_id IS NULL AND brand_id IS NULL AND product_id IS NULL
  AND status IN ('pending','approved','correction_requested');

REVOKE ALL ON FUNCTION public.validate_distributorship_claim_target() FROM PUBLIC,anon,authenticated;
