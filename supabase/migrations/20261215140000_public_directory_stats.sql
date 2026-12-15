CREATE OR REPLACE FUNCTION public.get_public_directory_stats()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'companies', (SELECT count(*) FROM public.companies WHERE verification_status <> 'rejected'),
    'brands', (SELECT count(*) FROM public.brands WHERE verification_status <> 'rejected'),
    'divisions', (SELECT count(*) FROM public.divisions WHERE verification_status <> 'rejected'),
    'products', (SELECT count(*) FROM public.products WHERE is_published = true AND verification_status <> 'rejected'),
    'distributors', (
      SELECT count(DISTINCT lower(regexp_replace(trim(distributor_name), '[^a-zA-Z0-9]+', '', 'g')))
      FROM public.distributorship_directory
      WHERE status = 'active' AND verification_status = 'verified'
    )
  );
$$;

REVOKE ALL ON FUNCTION public.get_public_directory_stats() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_directory_stats() TO anon, authenticated;
