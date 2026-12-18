create table if not exists public.distributor_support_requests (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.distributor_accounts(id) on delete cascade,
  submitted_by uuid not null references auth.users(id) on delete restrict,
  subject text not null check (length(btrim(subject)) between 4 and 160),
  category text not null check (category in ('account','business_profile','documents','distributorships','product_catalogue','service_areas','technical','other')),
  message text not null check (length(btrim(message)) between 10 and 5000),
  status text not null default 'pending' check (status in ('pending','in_progress','resolved','closed')),
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists distributor_support_requests_account_created_idx on public.distributor_support_requests(account_id, created_at desc);
create index if not exists distributor_support_requests_status_created_idx on public.distributor_support_requests(status, created_at desc);
alter table public.distributor_support_requests enable row level security;
revoke all on public.distributor_support_requests from anon, authenticated;

create or replace function public.submit_distributor_support_request(p_account_id uuid,p_subject text,p_category text,p_message text)
returns uuid language plpgsql security definer set search_path = pg_catalog, public, private as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in to submit a support request'; end if;
  if not exists (select 1 from public.distributor_accounts a where a.id=p_account_id and (
    a.created_by=auth.uid() or exists (select 1 from public.distributor_memberships m where m.account_id=a.id and m.user_id=auth.uid() and m.membership_status='active')
  )) then raise exception 'You do not have access to this distributor account'; end if;
  if length(btrim(coalesce(p_subject,''))) not between 4 and 160 then raise exception 'Subject must be between 4 and 160 characters'; end if;
  if p_category not in ('account','business_profile','documents','distributorships','product_catalogue','service_areas','technical','other') then raise exception 'Select a valid support category'; end if;
  if length(btrim(coalesce(p_message,''))) not between 10 and 5000 then raise exception 'Message must be between 10 and 5,000 characters'; end if;
  insert into public.distributor_support_requests(account_id,submitted_by,subject,category,message)
  values(p_account_id,auth.uid(),btrim(p_subject),p_category,btrim(p_message)) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.list_my_distributor_support_requests(p_account_id uuid)
returns setof public.distributor_support_requests language plpgsql security definer set search_path = pg_catalog, public, private as $$
begin
  if auth.uid() is null then raise exception 'Sign in to view support requests'; end if;
  if not exists (select 1 from public.distributor_accounts a where a.id=p_account_id and (
    a.created_by=auth.uid() or exists (select 1 from public.distributor_memberships m where m.account_id=a.id and m.user_id=auth.uid() and m.membership_status='active')
  )) then raise exception 'You do not have access to this distributor account'; end if;
  return query select r.* from public.distributor_support_requests r where r.account_id=p_account_id order by r.created_at desc limit 100;
end;
$$;

create or replace function public.admin_list_distributor_support_requests(p_status text default null)
returns setof public.distributor_support_requests language plpgsql security definer set search_path = pg_catalog, public, private as $$
begin
  if not private.has_admin_role(array['admin','review_manager','distributor_manager']) then raise exception 'Permission denied'; end if;
  return query select r.* from public.distributor_support_requests r where p_status is null or r.status=p_status
  order by case when r.status='pending' then 0 when r.status='in_progress' then 1 else 2 end,r.created_at desc limit 500;
end;
$$;

create or replace function public.admin_review_distributor_support_request(p_request_id uuid,p_status text,p_admin_note text default null)
returns public.distributor_support_requests language plpgsql security definer set search_path = pg_catalog, public, private as $$
declare v_row public.distributor_support_requests;
begin
  if not private.has_admin_role(array['admin','review_manager','distributor_manager']) then raise exception 'Permission denied'; end if;
  if p_status not in ('pending','in_progress','resolved','closed') then raise exception 'Invalid support status'; end if;
  update public.distributor_support_requests set status=p_status,admin_note=nullif(btrim(coalesce(p_admin_note,'')),''),
    updated_at=now(),resolved_at=case when p_status in ('resolved','closed') then coalesce(resolved_at,now()) else null end
  where id=p_request_id returning * into v_row;
  if not found then raise exception 'Support request not found'; end if;
  return v_row;
end;
$$;

revoke all on function public.submit_distributor_support_request(uuid,text,text,text) from public, anon;
revoke all on function public.list_my_distributor_support_requests(uuid) from public, anon;
revoke all on function public.admin_list_distributor_support_requests(text) from public, anon;
revoke all on function public.admin_review_distributor_support_request(uuid,text,text) from public, anon;
grant execute on function public.submit_distributor_support_request(uuid,text,text,text) to authenticated;
grant execute on function public.list_my_distributor_support_requests(uuid) to authenticated;
grant execute on function public.admin_list_distributor_support_requests(text) to authenticated;
grant execute on function public.admin_review_distributor_support_request(uuid,text,text) to authenticated;