-- Respect distributor opt-out when exposing public profile details.
-- Authenticated account members and admins retain access through
-- public_profiles_member_all; anonymous directory visitors only see profiles
-- explicitly enabled for public listing and attached to approved accounts.
drop policy if exists public_profiles_read_approved on public.distributor_public_profiles;

create policy public_profiles_read_approved
on public.distributor_public_profiles
for select
to anon
using (
  public_listing_enabled = true
  and exists (
    select 1
    from public.distributor_accounts a
    where a.id = distributor_public_profiles.account_id
      and a.account_status = 'approved'
  )
);
