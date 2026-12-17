DROP POLICY IF EXISTS distributor_service_areas_member_insert ON public.distributor_service_areas;

CREATE POLICY distributor_service_areas_member_insert
ON public.distributor_service_areas
FOR INSERT
TO authenticated
WITH CHECK (
  private.is_account_member(account_id)
  AND verification_status='self_declared'
  AND EXISTS (
    SELECT 1 FROM public.distributor_accounts a
    WHERE a.id=distributor_service_areas.account_id
      AND a.account_status IN ('pending','approved')
  )
);