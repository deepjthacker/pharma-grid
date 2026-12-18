-- Allow the authenticated admin-only wrapper to invoke its private SECURITY DEFINER implementation.
grant execute on function private.review_distributor_account_checked(uuid,text,text,boolean) to authenticated;
