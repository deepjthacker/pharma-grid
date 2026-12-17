ALTER TABLE public.distributor_accounts
  ADD CONSTRAINT distributor_accounts_gstin_format_check
  CHECK (
    gstin IS NULL OR trim(gstin)='' OR
    upper(trim(gstin)) ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'
  );

CREATE UNIQUE INDEX distributor_accounts_gstin_unique_ci
  ON public.distributor_accounts (upper(trim(gstin)))
  WHERE nullif(trim(gstin),'') IS NOT NULL;

DO $migration$
DECLARE
  v_definition text;
  v_old text := $old$  IF coalesce(trim(p_account->>'gstin'),'')='' AND coalesce(trim(p_account->>'drug_license_number'),'')='' THEN
    RAISE EXCEPTION 'GSTIN or drug licence number is required';
  END IF;$old$;
  v_new text := $new$  IF coalesce(trim(p_account->>'gstin'),'')='' AND coalesce(trim(p_account->>'drug_license_number'),'')='' THEN
    RAISE EXCEPTION 'GSTIN or drug licence number is required';
  END IF;
  IF coalesce(trim(p_account->>'gstin'),'')<>'' AND upper(trim(p_account->>'gstin')) !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$' THEN
    RAISE EXCEPTION 'Enter a valid 15-character GSTIN.';
  END IF;
  IF coalesce(trim(p_account->>'gstin'),'')<>'' AND EXISTS(
    SELECT 1 FROM public.distributor_accounts a
    WHERE upper(trim(a.gstin))=upper(trim(p_account->>'gstin'))
  ) THEN
    RAISE EXCEPTION 'This GSTIN is already associated with a Pharma Grid distributor account. Sign in or contact the administrator.';
  END IF;$new$;
BEGIN
  SELECT pg_get_functiondef('private.submit_distributor_registration(jsonb,jsonb,jsonb)'::regprocedure)
    INTO v_definition;
  IF position(v_old in v_definition)=0 THEN
    RAISE EXCEPTION 'Expected GSTIN validation block not found; registration function was not changed.';
  END IF;
  v_definition:=replace(v_definition,v_old,v_new);
  v_definition:=replace(v_definition,
    'nullif(trim(p_account->>''gstin''),'''')',
    'nullif(upper(trim(p_account->>''gstin'')),'''')'
  );
  EXECUTE v_definition;
END
$migration$;