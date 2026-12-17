create or replace function public.admin_list_distributor_catalogue(p_account_id uuid)
returns jsonb language plpgsql security definer set search_path=public
as $function$
declare v_user uuid:=auth.uid(); v_result jsonb;
begin
 if v_user is null or not exists(select 1 from public.user_roles ur where ur.user_id=v_user and ur.role in ('admin','data_manager','distributor_manager')) then raise exception 'Administrator permission required'; end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',dpc.id,'product_id',p.id,'product_name',p.name,'company_name',coalesce(c.name,sc.name),
  'source_product_name',dpc.source_product_name,'source_company_name',dpc.source_company_name,
  'mrp',dpc.mrp,'distributor_price',dpc.distributor_price,'stock_status',dpc.stock_status,
  'stock_quantity',dpc.stock_quantity,'scheme',dpc.scheme,'is_available',dpc.is_available,'updated_at',dpc.updated_at
 ) order by p.name),'[]'::jsonb) into v_result
 from public.distributor_product_catalogue dpc
 join public.products p on p.id=dpc.product_id
 left join public.companies c on c.id=p.company_id
 left join public.subsidiary_companies sc on sc.id=p.subsidiary_company_id
 where dpc.account_id=p_account_id;
 return v_result;
end;
$function$;
