alter table public.distributor_product_catalogue add column if not exists source_row_number integer;

create or replace function public.admin_import_distributor_catalogue_selected(p_account_id uuid,p_rows jsonb)
returns jsonb language plpgsql security definer set search_path=public
as $function$
declare
 v_user uuid:=auth.uid(); v_row jsonb; v_product_id uuid; v_name text; v_company text;
 v_mrp numeric; v_price numeric; v_stock text; v_stock_quantity numeric; v_scheme text; v_source_row integer;
 v_inserted integer:=0; v_row_number integer:=0; v_unmatched jsonb:='[]'::jsonb;
 v_product_name text; v_company_name text; v_count integer;
begin
 if v_user is null or not exists(select 1 from public.user_roles ur where ur.user_id=v_user and ur.role in ('admin','data_manager','distributor_manager')) then raise exception 'Administrator permission required'; end if;
 if not exists(select 1 from public.distributor_accounts where id=p_account_id) then raise exception 'Selected distributor was not found'; end if;
 if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)=0 then raise exception 'No confirmed product matches were supplied'; end if;
 if jsonb_array_length(p_rows)>10000 then raise exception 'Maximum 10,000 rows per upload'; end if;
 for v_row in select value from jsonb_array_elements(p_rows) loop
  v_row_number:=v_row_number+1; v_name:=nullif(trim(v_row->>'product_name'),''); v_company:=nullif(trim(v_row->>'company_name'),''); v_product_id:=nullif(v_row->>'product_id','')::uuid;
  v_source_row:=nullif(trim(v_row->>'row_number'),'')::integer;
  if v_name is null or v_product_id is null then
   v_unmatched:=v_unmatched||jsonb_build_array(jsonb_build_object('row_number',coalesce(v_source_row,v_row_number),'product_name',v_name,'company_name',v_company,'reason','A product match must be selected before import')); continue;
  end if;
  select count(*) into v_count from public.products p where p.id=v_product_id;
  if v_count<>1 then
   v_unmatched:=v_unmatched||jsonb_build_array(jsonb_build_object('row_number',coalesce(v_source_row,v_row_number),'product_name',v_name,'company_name',v_company,'reason','Selected product no longer exists in the master directory')); continue;
  end if;
  select p.name,coalesce(c.name,sc.name,'') into v_product_name,v_company_name from public.products p left join public.companies c on c.id=p.company_id left join public.subsidiary_companies sc on sc.id=p.subsidiary_company_id where p.id=v_product_id;
  v_mrp:=nullif(trim(coalesce(v_row->>'mrp','')),'')::numeric; v_price:=nullif(trim(coalesce(v_row->>'distributor_price','')),'')::numeric;
  v_stock_quantity:=nullif(trim(coalesce(v_row->>'stock_quantity','')),'')::numeric;
  if v_stock_quantity<0 then
   v_unmatched:=v_unmatched||jsonb_build_array(jsonb_build_object('row_number',coalesce(v_source_row,v_row_number),'product_name',v_name,'company_name',v_company,'reason','Stock quantity cannot be negative')); continue;
  end if;
  v_stock:=coalesce(nullif(trim(v_row->>'stock_status'),''),case when v_stock_quantity is null or v_stock_quantity>0 then 'in_stock' else 'out_of_stock' end);
  if v_stock not in ('in_stock','limited','out_of_stock','on_order') then
   v_unmatched:=v_unmatched||jsonb_build_array(jsonb_build_object('row_number',coalesce(v_source_row,v_row_number),'product_name',v_name,'company_name',v_company,'reason','Invalid stock_status')); continue;
  end if;
  v_scheme:=nullif(trim(v_row->>'scheme'),'');
  insert into public.distributor_product_catalogue(account_id,product_id,mrp,distributor_price,stock_status,scheme,is_available,source,updated_by,source_product_name,source_company_name,stock_quantity,source_row_number)
  values(p_account_id,v_product_id,v_mrp,v_price,v_stock,v_scheme,v_stock<>'out_of_stock','admin_upload',v_user,v_name,v_company,v_stock_quantity,v_source_row)
  on conflict(account_id,product_id) do update set
   mrp=coalesce(excluded.mrp,public.distributor_product_catalogue.mrp),
   distributor_price=coalesce(excluded.distributor_price,public.distributor_product_catalogue.distributor_price),
   stock_status=excluded.stock_status,scheme=coalesce(excluded.scheme,public.distributor_product_catalogue.scheme),
   is_available=excluded.is_available,source='admin_upload',
   source_product_name=excluded.source_product_name,source_company_name=excluded.source_company_name,
   stock_quantity=coalesce(excluded.stock_quantity,public.distributor_product_catalogue.stock_quantity),
   source_row_number=coalesce(excluded.source_row_number,public.distributor_product_catalogue.source_row_number),
   updated_at=now(),updated_by=v_user;
  v_inserted:=v_inserted+1;
 end loop;
 return jsonb_build_object('processed',v_row_number,'inserted_or_updated',v_inserted,'unmatched',v_unmatched);
exception when invalid_text_representation or numeric_value_out_of_range then
 raise exception 'Invalid product ID or numeric value in MRP, distributor price or stock quantity. Correct the row and retry.';
end;
$function$;

create or replace function public.admin_list_distributor_catalogue(p_account_id uuid)
returns jsonb language plpgsql security definer set search_path=public
as $function$
declare v_user uuid:=auth.uid(); v_result jsonb;
begin
 if v_user is null or not exists(select 1 from public.user_roles ur where ur.user_id=v_user and ur.role in ('admin','data_manager','distributor_manager')) then raise exception 'Administrator permission required'; end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',dpc.id,'product_id',p.id,'product_name',p.name,'company_name',coalesce(c.name,sc.name),
  'source_product_name',dpc.source_product_name,'source_company_name',dpc.source_company_name,
  'source_row_number',dpc.source_row_number,'mrp',dpc.mrp,'distributor_price',dpc.distributor_price,
  'stock_status',dpc.stock_status,'stock_quantity',dpc.stock_quantity,'scheme',dpc.scheme,
  'is_available',dpc.is_available,'updated_at',dpc.updated_at
 ) order by p.name),'[]'::jsonb) into v_result
 from public.distributor_product_catalogue dpc join public.products p on p.id=dpc.product_id
 left join public.companies c on c.id=p.company_id left join public.subsidiary_companies sc on sc.id=p.subsidiary_company_id
 where dpc.account_id=p_account_id;
 return v_result;
end;
$function$;
