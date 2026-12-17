-- Public directory rows must be explicitly published.
-- Unverified records remain publicly discoverable when is_published=true;
-- rejected or unpublished records remain hidden. Admin access is retained by
-- the separate *_admin_all policies.
drop policy if exists products_public_read on public.products;
create policy products_public_read on public.products
for select to anon, authenticated
using (is_published = true and lower(coalesce(verification_status,'')) <> 'rejected');

drop policy if exists companies_public_read on public.companies;
create policy companies_public_read on public.companies
for select to anon, authenticated
using (is_published = true and lower(coalesce(verification_status,'')) <> 'rejected');

drop policy if exists divisions_public_read on public.divisions;
create policy divisions_public_read on public.divisions
for select to anon, authenticated
using (is_published = true and lower(coalesce(verification_status,'')) <> 'rejected');

drop policy if exists brands_public_read on public.brands;
create policy brands_public_read on public.brands
for select to anon, authenticated
using (is_published = true and lower(coalesce(verification_status,'')) <> 'rejected');
