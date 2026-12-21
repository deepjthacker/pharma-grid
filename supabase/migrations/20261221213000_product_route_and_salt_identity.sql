-- Persist critical pharmaceutical identity attributes used by conservative catalogue matching.
-- Existing rows remain NULL until an administrator or reviewed import supplies verified values.
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS route text,
  ADD COLUMN IF NOT EXISTS salt_ester text;

ALTER TABLE public.distributor_catalogue_import_rows
  ADD COLUMN IF NOT EXISTS route text,
  ADD COLUMN IF NOT EXISTS salt_ester text;

COMMENT ON COLUMN public.products.route IS
  'Verified route of administration for pharmaceutical identity resolution; NULL means unknown, not interchangeable.';
COMMENT ON COLUMN public.products.salt_ester IS
  'Verified salt/ester identity; use the literal none only when confirmed not applicable; NULL means unknown.';
COMMENT ON COLUMN public.distributor_catalogue_import_rows.route IS
  'Route as supplied in the staged distributor catalogue; requires review before becoming master identity.';
COMMENT ON COLUMN public.distributor_catalogue_import_rows.salt_ester IS
  'Salt/ester as supplied in the staged distributor catalogue; requires review before becoming master identity.';
