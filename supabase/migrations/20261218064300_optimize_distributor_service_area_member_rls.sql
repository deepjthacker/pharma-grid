-- Avoid per-row auth.uid() re-evaluation in distributor service-area member policies.
-- This is a semantics-preserving RLS performance improvement.

DROP POLICY IF EXISTS distributor_service_areas_member_delete ON public.distributor_service_areas;
CREATE POLICY distributor_service_areas_member_delete
ON public.distributor_service_areas
FOR DELETE TO authenticated
USING (
  private.is_account_member(account_id)
  OR EXISTS (
    SELECT 1
    FROM public.distributor_accounts a
    WHERE a.id=distributor_service_areas.account_id
      AND a.created_by=(SELECT auth.uid())
  )
);

DROP POLICY IF EXISTS distributor_service_areas_member_insert ON public.distributor_service_areas;
CREATE POLICY distributor_service_areas_member_insert
ON public.distributor_service_areas
FOR INSERT TO authenticated
WITH CHECK (
  (
    private.is_account_member(account_id)
    OR EXISTS (
      SELECT 1
      FROM public.distributor_accounts a
      WHERE a.id=distributor_service_areas.account_id
        AND a.created_by=(SELECT auth.uid())
    )
  )
  AND verification_status='self_declared'
  AND coverage_scope IN ('pincode','district')
  AND EXISTS (
    SELECT 1
    FROM public.distributor_accounts a
    WHERE a.id=distributor_service_areas.account_id
      AND a.account_status IN ('pending','approved')
  )
  AND (
    (
      coverage_scope='pincode'
      AND pincode ~ '^[0-9]{6}$'
      AND EXISTS (
        SELECT 1 FROM public.postal_pincode_directory pd
        WHERE pd.pincode=distributor_service_areas.pincode::text
          AND pd.mapping_status='unambiguous'
      )
    )
    OR
    (
      coverage_scope='district'
      AND pincode IS NULL
      AND EXISTS (
        SELECT 1 FROM public.postal_pincode_directory pd
        WHERE lower(trim(pd.district_name))=lower(trim(distributor_service_areas.district_name))
          AND lower(trim(pd.state_name))=lower(trim(distributor_service_areas.state_name))
          AND pd.mapping_status='unambiguous'
      )
    )
  )
);

DROP POLICY IF EXISTS distributor_service_areas_member_select ON public.distributor_service_areas;
CREATE POLICY distributor_service_areas_member_select
ON public.distributor_service_areas
FOR SELECT TO authenticated
USING (
  private.is_admin()
  OR private.is_account_member(account_id)
  OR EXISTS (
    SELECT 1
    FROM public.distributor_accounts a
    WHERE a.id=distributor_service_areas.account_id
      AND a.created_by=(SELECT auth.uid())
  )
);
