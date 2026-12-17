CREATE OR REPLACE FUNCTION public.record_public_distributor_analytics(
  p_account_id uuid,
  p_event_type text,
  p_product_id uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','private'
AS $function$
DECLARE
  v_event text:=lower(trim(coalesce(p_event_type,'')));
  v_count integer;
BEGIN
  IF v_event NOT IN ('profile_view','search_impression','product_click','call_click','whatsapp_click','copy_click','contact_reveal') THEN
    RAISE EXCEPTION 'Invalid distributor analytics event';
  END IF;

  IF NOT EXISTS(
    SELECT 1
    FROM public.distributor_accounts a
    JOIN public.distributor_public_profiles dp ON dp.account_id=a.id
    WHERE a.id=p_account_id
      AND a.account_status='approved'
      AND dp.public_listing_enabled=true
  ) THEN
    RETURN false;
  END IF;

  IF v_event='product_click' AND p_product_id IS NULL THEN
    RAISE EXCEPTION 'A product click requires a product ID';
  END IF;

  IF p_product_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM public.product_distributor_listings l
    WHERE l.account_id=p_account_id AND l.product_id=p_product_id
  ) THEN
    RETURN false;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_account_id::text,0));

  IF EXISTS(
    SELECT 1 FROM public.distributor_analytics_events e
    WHERE e.account_id=p_account_id
      AND e.event_type=v_event
      AND e.product_id IS NOT DISTINCT FROM p_product_id
      AND e.created_at>now()-interval '5 seconds'
  ) THEN
    RETURN false;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.distributor_analytics_events e
  WHERE e.account_id=p_account_id
    AND e.created_at>now()-interval '10 minutes';
  IF v_count>=1000 THEN
    RETURN false;
  END IF;

  INSERT INTO public.distributor_analytics_events(account_id,event_type,product_id)
  VALUES(p_account_id,v_event,p_product_id);

  RETURN true;
END;
$function$;

DROP POLICY IF EXISTS distributor_analytics_public_insert ON public.distributor_analytics_events;
REVOKE INSERT ON public.distributor_analytics_events FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.record_public_distributor_analytics(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_public_distributor_analytics(uuid,text,uuid) TO anon,authenticated;
