-- Keep the retailer's verified distributorship directory public while
-- withholding internal import-batch and verification metadata from anonymous users.
revoke select on table public.distributorship_directory from anon;
grant select (
  id,
  distributor_name,
  distributor_account_id,
  company_name,
  company_id,
  division_name,
  division_id,
  category,
  location_city,
  location_district,
  territory,
  status,
  verification_status
) on table public.distributorship_directory to anon;
