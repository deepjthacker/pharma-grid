CREATE OR REPLACE FUNCTION public.enforce_distributor_postal_pin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public'
AS $function$
DECLARE
  v_pin text;
  v_district text;
  v_state text;
  v_mapping_count integer;
BEGIN
  IF TG_TABLE_NAME='distributor_accounts' THEN
    v_pin:=regexp_replace(coalesce(NEW.business_pincode::text,''),'[^0-9]','','g');
  ELSE
    v_pin:=regexp_replace(coalesce(NEW.pincode::text,''),'[^0-9]','','g');
  END IF;

  IF v_pin !~ '^[0-9]{6}$' THEN
    RAISE EXCEPTION 'Enter a valid six-digit PIN code';
  END IF;

  SELECT min(district_name),min(state_name),
         count(DISTINCT lower(trim(district_name))||'|'||lower(trim(state_name)))
  INTO v_district,v_state,v_mapping_count
  FROM public.postal_pincode_directory
  WHERE pincode=v_pin AND mapping_status='unambiguous';

  IF coalesce(v_mapping_count,0)=0 THEN
    RAISE EXCEPTION 'PIN code % was not found in the verified postal directory',v_pin;
  END IF;
  IF v_mapping_count>1 THEN
    RAISE EXCEPTION 'PIN code % has multiple postal mappings and requires manual verification',v_pin;
  END IF;

  IF TG_TABLE_NAME='distributor_accounts' THEN
    NEW.business_pincode:=v_pin;
    NEW.business_district_name:=v_district;
    NEW.business_state_name:=v_state;
  ELSE
    NEW.pincode:=v_pin;
    NEW.district_name:=v_district;
    NEW.state_name:=v_state;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_validate_distributor_account_postal_pin ON public.distributor_accounts;
CREATE TRIGGER trg_validate_distributor_account_postal_pin
BEFORE INSERT OR UPDATE OF business_pincode,business_district_name,business_state_name
ON public.distributor_accounts
FOR EACH ROW EXECUTE FUNCTION public.enforce_distributor_postal_pin();

DROP TRIGGER IF EXISTS trg_validate_distributor_service_area_postal_pin ON public.distributor_service_areas;
CREATE TRIGGER trg_validate_distributor_service_area_postal_pin
BEFORE INSERT OR UPDATE OF pincode,district_name,state_name,coverage_scope
ON public.distributor_service_areas
FOR EACH ROW EXECUTE FUNCTION public.enforce_distributor_postal_pin();

REVOKE ALL ON FUNCTION public.enforce_distributor_postal_pin() FROM PUBLIC,anon,authenticated;
