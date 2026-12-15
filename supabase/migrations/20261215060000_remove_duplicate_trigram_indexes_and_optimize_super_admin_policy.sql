DROP INDEX IF EXISTS public.companies_public_name_trgm_idx;
DROP INDEX IF EXISTS public.products_public_name_trgm_idx;

ALTER POLICY user_roles_super_admin_manage
ON public.user_roles
USING ((SELECT auth.uid()) = 'cb8cb611-d164-4ca9-bc85-49b5ae4fa37d'::uuid)
WITH CHECK ((SELECT auth.uid()) = 'cb8cb611-d164-4ca9-bc85-49b5ae4fa37d'::uuid);
