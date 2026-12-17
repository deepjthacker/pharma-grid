create or replace function public.submit_directory_dispute(
  p_entity_type text,
  p_reason text,
  p_explanation text default null,
  p_product_id uuid default null,
  p_account_id uuid default null,
  p_company_id uuid default null,
  p_brand_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id uuid;
  v_user uuid := auth.uid();
  v_type text := lower(trim(coalesce(p_entity_type,'')));
  v_reason text := lower(trim(coalesce(p_reason,'')));
  v_target_count integer;
begin
  if v_user is null then
    raise exception 'Sign in to submit a directory report';
  end if;

  if (select count(*) from public.directory_disputes
      where submitted_by=v_user and created_at > now()-interval '15 minutes') >= 5 then
    raise exception 'You have reached the report limit. Try again later.';
  end if;

  if v_type not in ('distributor_mapping','distributor','product','company','brand') then
    raise exception 'Invalid report type';
  end if;
  if v_reason not in ('not_authorised','wrong_company','wrong_product','outdated_information','duplicate_listing','other') then
    raise exception 'Select a valid reason';
  end if;
  if length(coalesce(trim(p_explanation),'')) > 2000 then
    raise exception 'Explanation is too long';
  end if;

  v_target_count := (p_product_id is not null)::integer
                  + (p_company_id is not null)::integer
                  + (p_brand_id is not null)::integer;

  if v_type='product' then
    if p_product_id is null or p_account_id is not null or p_company_id is not null or p_brand_id is not null then
      raise exception 'A product report must identify only one product';
    end if;
    if not exists(select 1 from public.products where id=p_product_id and is_published=true and lower(coalesce(verification_status,''))<>'rejected') then
      raise exception 'The selected public product was not found';
    end if;
  elsif v_type='company' then
    if p_company_id is null or p_product_id is not null or p_account_id is not null or p_brand_id is not null then
      raise exception 'A company report must identify only one company';
    end if;
    if not exists(select 1 from public.companies where id=p_company_id and is_published=true and lower(coalesce(verification_status,''))<>'rejected') then
      raise exception 'The selected public company was not found';
    end if;
  elsif v_type='brand' then
    if p_brand_id is null or p_product_id is not null or p_account_id is not null or p_company_id is not null then
      raise exception 'A brand report must identify only one brand';
    end if;
    if not exists(select 1 from public.brands where id=p_brand_id and is_published=true and lower(coalesce(verification_status,''))<>'rejected') then
      raise exception 'The selected public brand was not found';
    end if;
  elsif v_type='distributor' then
    if p_account_id is null or v_target_count<>0 then
      raise exception 'A distributor report must identify only one distributor';
    end if;
    if not exists(
      select 1 from public.distributor_accounts a
      join public.distributor_public_profiles dp on dp.account_id=a.id
      where a.id=p_account_id and a.account_status='approved' and dp.public_listing_enabled=true
    ) then raise exception 'The selected public distributor was not found'; end if;
  else
    if p_account_id is null or v_target_count<>1 then
      raise exception 'A distributor mapping report must identify one distributor and one related directory record';
    end if;
    if not exists(
      select 1 from public.distributor_accounts a
      join public.distributor_public_profiles dp on dp.account_id=a.id
      where a.id=p_account_id and a.account_status='approved' and dp.public_listing_enabled=true
    ) then raise exception 'The selected public distributor was not found'; end if;
    if p_product_id is not null and not exists(select 1 from public.products where id=p_product_id and is_published=true and lower(coalesce(verification_status,''))<>'rejected') then raise exception 'The selected public product was not found'; end if;
    if p_company_id is not null and not exists(select 1 from public.companies where id=p_company_id and is_published=true and lower(coalesce(verification_status,''))<>'rejected') then raise exception 'The selected public company was not found'; end if;
    if p_brand_id is not null and not exists(select 1 from public.brands where id=p_brand_id and is_published=true and lower(coalesce(verification_status,''))<>'rejected') then raise exception 'The selected public brand was not found'; end if;
  end if;

  insert into public.directory_disputes(submitted_by,entity_type,reason,explanation,product_id,account_id,company_id,brand_id)
  values(v_user,v_type,v_reason,nullif(trim(p_explanation),''),p_product_id,p_account_id,p_company_id,p_brand_id)
  returning id into v_id;
  return v_id;
end;
$function$;

revoke all on function public.submit_directory_dispute(text,text,text,uuid,uuid,uuid,uuid) from public, anon;
grant execute on function public.submit_directory_dispute(text,text,text,uuid,uuid,uuid,uuid) to authenticated;