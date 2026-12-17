-- These records were created from one verified PIN each by the old admin helper.
-- They were incorrectly labelled as district-wide coverage; preserve their exact PIN scope.
UPDATE public.distributor_service_areas
SET coverage_scope='pincode',updated_at=now()
WHERE coverage_scope='district'
  AND pincode ~ '^[0-9]{6}$'
  AND EXISTS (
    SELECT 1 FROM public.postal_pincode_directory p
    WHERE p.pincode=distributor_service_areas.pincode
      AND p.mapping_status='unambiguous'
  );
