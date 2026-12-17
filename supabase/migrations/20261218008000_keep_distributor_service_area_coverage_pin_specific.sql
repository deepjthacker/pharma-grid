CREATE OR REPLACE FUNCTION public.admin_add_distributor_service_area(p_account_id uuid,p_pincode text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','private'
AS $function$
DECLARE
 v_user uuid:=auth.uid();
 v_pin text:=regexp_replace(coalesce(p_pincode,''),'[^0-9]','','g');
 v_district text;v_state text;v_district_id uuid;v_state_id uuid;v_id uuid;v_mapping_count integer;
BEGIN
 IF v_user IS NULL OR NOT private.has_admin_role(array['admin','data_manager','distributor_manager']) THEN
  RAISE EXCEPTION 'Administrator permission required' USING errcode='42501';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.distributor_accounts WHERE id=p_account_id) THEN
  RAISE EXCEPTION 'Selected distributor was not found';
 END IF;
 IF v_pin !~ '^[0-9]{6}$' THEN RAISE EXCEPTION 'Enter a valid six-digit PIN code'; END IF;
 SELECT min(district_name),min(state_name),count(DISTINCT lower(trim(district_name))||'|'||lower(trim(state_name)))
 INTO v_district,v_state,v_mapping_count
 FROM public.postal_pincode_directory WHERE pincode=v_pin AND mapping_status='unambiguous';
 IF coalesce(v_mapping_count,0)=0 THEN RAISE EXCEPTION 'PIN code not found in the verified postal directory'; END IF;
 IF v_mapping_count>1 THEN RAISE EXCEPTION 'This PIN code has multiple postal mappings and needs manual verification'; END IF;
 SELECT id INTO v_state_id FROM public.location_states WHERE lower(trim(name))=lower(trim(v_state)) LIMIT 1;
 IF v_state_id IS NULL THEN
  INSERT INTO public.location_states(name,code,is_active) VALUES(v_state,NULL,true) RETURNING id INTO v_state_id;
 END IF;
 SELECT id INTO v_district_id FROM public.location_districts WHERE state_id=v_state_id AND lower(trim(name))=lower(trim(v_district)) LIMIT 1;
 IF v_district_id IS NULL THEN INSERT INTO public.location_districts(state_id,name) VALUES(v_state_id,v_district) RETURNING id INTO v_district_id; END IF;
 INSERT INTO public.location_pincodes(pincode,district_id,state_id,source,last_checked_at)
 VALUES(v_pin,v_district_id,v_state_id,'postal_csv_directory',now())
 ON CONFLICT(pincode) DO UPDATE SET district_id=excluded.district_id,state_id=excluded.state_id,source='postal_csv_directory',last_checked_at=now();
 INSERT INTO public.distributor_service_areas(account_id,pincode,district_id,state_id,district_name,state_name,verification_status,coverage_scope,reviewed_at,reviewed_by)
 VALUES(p_account_id,v_pin,v_district_id,v_state_id,v_district,v_state,'approved','pincode',now(),v_user)
 ON CONFLICT(account_id,pincode) DO UPDATE SET district_id=excluded.district_id,state_id=excluded.state_id,
  district_name=excluded.district_name,state_name=excluded.state_name,verification_status='approved',coverage_scope='pincode',
  review_note=NULL,reviewed_at=now(),reviewed_by=v_user,updated_at=now()
 RETURNING id INTO v_id;
 RETURN jsonb_build_object('id',v_id,'pincode',v_pin,'district_name',v_district,'state_name',v_state,'verification_status','approved','coverage_scope','pincode');
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_review_distributor_service_area(p_service_area_id uuid,p_decision text,p_note text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','private'
AS $function$
DECLARE
 v_account_id uuid;v_pin text;v_old_status text;v_account_status text;
 v_district_id uuid;v_state_id uuid;v_district_name text;v_state_name text;v_mapping_count integer;
BEGIN
 IF auth.uid() IS NULL OR NOT private.has_admin_role(array['admin']) THEN
  RAISE EXCEPTION 'Super Admin permission required' USING errcode='42501';
 END IF;
 IF p_decision NOT IN ('pending','approved','rejected','correction_requested') THEN RAISE EXCEPTION 'Invalid service-area decision'; END IF;
 SELECT account_id,pincode,verification_status INTO v_account_id,v_pin,v_old_status
 FROM public.distributor_service_areas WHERE id=p_service_area_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Service area not found'; END IF;
 SELECT account_status INTO v_account_status FROM public.distributor_accounts WHERE id=v_account_id;
 IF p_decision='approved' THEN
  IF v_account_status<>'approved' THEN RAISE EXCEPTION 'Approve the distributor account before approving its service areas'; END IF;
  SELECT min(pd.district_name),min(pd.state_name),count(DISTINCT lower(trim(pd.district_name))||'|'||lower(trim(pd.state_name)))
  INTO v_district_name,v_state_name,v_mapping_count
  FROM public.postal_pincode_directory pd WHERE pd.pincode=v_pin AND pd.mapping_status='unambiguous';
  IF coalesce(v_mapping_count,0)=0 THEN RAISE EXCEPTION 'PIN code is not in the verified postal directory'; END IF;
  IF v_mapping_count>1 THEN RAISE EXCEPTION 'PIN code has multiple district mappings and requires manual verification'; END IF;
  SELECT id INTO v_state_id FROM public.location_states WHERE lower(trim(name))=lower(trim(v_state_name)) LIMIT 1;
  IF v_state_id IS NULL THEN INSERT INTO public.location_states(name,code,is_active) VALUES(v_state_name,NULL,true) RETURNING id INTO v_state_id; END IF;
  SELECT id INTO v_district_id FROM public.location_districts WHERE state_id=v_state_id AND lower(trim(name))=lower(trim(v_district_name)) LIMIT 1;
  IF v_district_id IS NULL THEN INSERT INTO public.location_districts(state_id,name) VALUES(v_state_id,v_district_name) RETURNING id INTO v_district_id; END IF;
  INSERT INTO public.location_pincodes(pincode,district_id,state_id,source,last_checked_at)
  VALUES(v_pin,v_district_id,v_state_id,'postal_csv_directory',now())
  ON CONFLICT(pincode) DO UPDATE SET district_id=excluded.district_id,state_id=excluded.state_id,source='postal_csv_directory',last_checked_at=now();
 END IF;
 UPDATE public.distributor_service_areas
 SET verification_status=p_decision,
  district_id=CASE WHEN p_decision='approved' THEN v_district_id ELSE district_id END,
  state_id=CASE WHEN p_decision='approved' THEN v_state_id ELSE state_id END,
  district_name=CASE WHEN p_decision='approved' THEN v_district_name ELSE district_name END,
  state_name=CASE WHEN p_decision='approved' THEN v_state_name ELSE state_name END,
  coverage_scope=CASE WHEN p_decision='approved' THEN 'pincode' ELSE coverage_scope END,
  review_note=nullif(trim(coalesce(p_note,'')),''),
  reviewed_at=now(),reviewed_by=auth.uid(),updated_at=now()
 WHERE id=p_service_area_id;
 INSERT INTO public.audit_events(actor_user_id,account_id,entity_type,entity_id,action,details)
 VALUES(auth.uid(),v_account_id,'distributor_service_area',p_service_area_id::text,'service_area_'||p_decision,
  jsonb_build_object('pincode',v_pin,'previous_status',v_old_status,'coverage_scope',CASE WHEN p_decision='approved' THEN 'pincode' ELSE 'unchanged' END,'note',nullif(trim(coalesce(p_note,'')) ,'')));
END;
$function$;
