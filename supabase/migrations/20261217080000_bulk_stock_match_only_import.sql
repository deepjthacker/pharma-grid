alter table public.distributor_product_catalogue
  add column if not exists stock_quantity numeric;

create or replace function public.admin_match_distributor_catalogue_rows(
 p_rows jsonb,p_limit_per_row integer,p_search_all_companies boolean
) returns jsonb
language plpgsql security definer set search_path=public
as $function$
declare v_user uuid:=auth.uid(); v_row jsonb; v_query text; v_result jsonb:='[]'::jsonb; v_candidates jsonb; v_index integer:=0; v_source_company text;
begin
 if v_user is null or not exists(select 1 from public.user_roles ur where ur.user_id=v_user and ur.role in ('admin','data_manager','distributor_manager')) then raise exception 'Administrator permission required'; end if;
 if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)>10000 then raise exception 'Provide a valid row array (maximum 10,000 rows)'; end if;
 for v_row in select value from jsonb_array_elements(p_rows) loop
  v_index:=v_index+1; v_query:=lower(trim(coalesce(v_row->>'product_name',''))); v_source_company:=lower(trim(coalesce(v_row->>'company_name','')));
  if length(v_query)<2 then v_candidates:='[]'::jsonb;
  else
   with query_tokens as (
    select distinct t.token from regexp_split_to_table(regexp_replace(v_query,'[^a-z0-9]+',' ','g'),'[[:space:]]+') as t(token) where length(t.token)>=2 and t.token not in ('inj','injection','tab','tablet','cap','capsule','syp','syrup','drop','drops')
      and t.token !~ '^[0-9]+(ml|l)
    select p.id,p.name,c.name company,sc.name subsidiary,count(distinct qt.token)::integer score,(select count(*) from query_tokens)::integer total_tokens
    from public.products p left join public.companies c on c.id=p.company_id left join public.subsidiary_companies sc on sc.id=p.subsidiary_company_id cross join query_tokens qt
    where regexp_replace(lower(coalesce(p.name,'')),'[^a-z0-9]+',' ','g') like '%'||qt.token||'%'
     and (p_search_all_companies or (v_source_company<>'' and regexp_replace(lower(coalesce(c.name,sc.name,'')),'[^a-z0-9]','','g')=regexp_replace(v_source_company,'[^a-z0-9]','','g')))
    group by p.id,p.name,c.name,sc.name
   )
   select coalesce(jsonb_agg(jsonb_build_object('product_id',s.id,'product_name',s.name,'company_name',coalesce(s.company,s.subsidiary,''),'subsidiary_company_name',coalesce(s.subsidiary,''),'match_score',s.score,'all_terms_matched',s.score=s.total_tokens) order by (s.score=s.total_tokens) desc,s.score desc,s.name),'[]'::jsonb)
   into v_candidates from (select * from scored where score>0 order by (score=total_tokens) desc,score desc,name limit greatest(1,least(coalesce(p_limit_per_row,12),30))) s;
  end if;
  v_result:=v_result||jsonb_build_array(jsonb_build_object('row_number',coalesce((v_row->>'row_number')::integer,v_index),'product_name',v_row->>'product_name','company_name',v_row->>'company_name','search_all_companies',p_search_all_companies,'candidates',coalesce(v_candidates,'[]'::jsonb)));
 end loop;
 return v_result;
end;
$function$;
revoke all on function public.admin_match_distributor_catalogue_rows(jsonb,integer,boolean) from public, anon;
grant execute on function public.admin_match_distributor_catalogue_rows(jsonb,integer,boolean) to authenticated;
revoke all on function public.admin_match_distributor_catalogue_rows(jsonb,integer) from public, anon, authenticated;

create or replace function public.admin_import_distributor_catalogue_selected(p_account_id uuid,p_rows jsonb)
returns jsonb language plpgsql security definer set search_path=public
as $function$
declare
 v_user uuid:=auth.uid(); v_row jsonb; v_product_id uuid; v_name text; v_company text;
 v_mrp numeric; v_price numeric; v_stock text; v_stock_quantity numeric; v_scheme text;
 v_inserted integer:=0; v_row_number integer:=0; v_unmatched jsonb:='[]'::jsonb;
 v_product_name text; v_company_name text; v_count integer;
begin
 if v_user is null or not exists(select 1 from public.user_roles ur where ur.user_id=v_user and ur.role in ('admin','data_manager','distributor_manager')) then raise exception 'Administrator permission required'; end if;
 if not exists(select 1 from public.distributor_accounts where id=p_account_id) then raise exception 'Selected distributor was not found'; end if;
 if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)=0 then raise exception 'No confirmed product matches were supplied'; end if;
 if jsonb_array_length(p_rows)>10000 then raise exception 'Maximum 10,000 rows per upload'; end if;
 for v_row in select value from jsonb_array_elements(p_rows) loop
  v_row_number:=v_row_number+1; v_name:=nullif(trim(v_row->>'product_name'),''); v_company:=nullif(trim(v_row->>'company_name'),''); v_product_id:=nullif(v_row->>'product_id','')::uuid;
  if v_name is null or v_product_id is null then
   v_unmatched:=v_unmatched||jsonb_build_array(jsonb_build_object('row_number',coalesce((v_row->>'row_number')::int,v_row_number),'product_name',v_name,'company_name',v_company,'reason','A product match must be selected before import')); continue;
  end if;
  select count(*) into v_count from public.products p where p.id=v_product_id;
  if v_count<>1 then
   v_unmatched:=v_unmatched||jsonb_build_array(jsonb_build_object('row_number',coalesce((v_row->>'row_number')::int,v_row_number),'product_name',v_name,'company_name',v_company,'reason','Selected product no longer exists in the master directory')); continue;
  end if;
  select p.name,coalesce(c.name,sc.name,'') into v_product_name,v_company_name from public.products p left join public.companies c on c.id=p.company_id left join public.subsidiary_companies sc on sc.id=p.subsidiary_company_id where p.id=v_product_id;
  v_mrp:=nullif(trim(coalesce(v_row->>'mrp','')),'')::numeric; v_price:=nullif(trim(coalesce(v_row->>'distributor_price','')),'')::numeric;
  v_stock_quantity:=nullif(trim(coalesce(v_row->>'stock_quantity','')),'')::numeric;
  v_stock:=coalesce(nullif(trim(v_row->>'stock_status'),''),case when v_stock_quantity is null or v_stock_quantity>0 then 'in_stock' else 'out_of_stock' end);
  if v_stock not in ('in_stock','limited','out_of_stock','on_order') then
   v_unmatched:=v_unmatched||jsonb_build_array(jsonb_build_object('row_number',coalesce((v_row->>'row_number')::int,v_row_number),'product_name',v_name,'company_name',v_company,'reason','Invalid stock_status')); continue;
  end if;
  v_scheme:=nullif(trim(v_row->>'scheme'),'');
  insert into public.distributor_product_catalogue(account_id,product_id,mrp,distributor_price,stock_status,scheme,is_available,source,updated_by,source_product_name,source_company_name,stock_quantity)
  values(p_account_id,v_product_id,v_mrp,v_price,v_stock,v_scheme,v_stock<>'out_of_stock','admin_upload',v_user,v_name,v_company,v_stock_quantity)
  on conflict(account_id,product_id) do update set
   mrp=coalesce(excluded.mrp,public.distributor_product_catalogue.mrp),
   distributor_price=coalesce(excluded.distributor_price,public.distributor_product_catalogue.distributor_price),
   stock_status=excluded.stock_status,scheme=coalesce(excluded.scheme,public.distributor_product_catalogue.scheme),
   is_available=excluded.is_available,source='admin_upload',
   source_product_name=excluded.source_product_name,source_company_name=excluded.source_company_name,
   stock_quantity=coalesce(excluded.stock_quantity,public.distributor_product_catalogue.stock_quantity),
   updated_at=now(),updated_by=v_user;
  v_inserted:=v_inserted+1;
 end loop;
 return jsonb_build_object('processed',v_row_number,'inserted_or_updated',v_inserted,'unmatched',v_unmatched);
exception when invalid_text_representation or numeric_value_out_of_range then
 raise exception 'Invalid product ID or numeric value in MRP, distributor price or stock quantity. Correct the row and retry.';
end;
$function$;
revoke all on function public.admin_import_distributor_catalogue_selected(uuid,jsonb) from public, anon;
grant execute on function public.admin_import_distributor_catalogue_selected(uuid,jsonb) to authenticated;

   ), scored as (
    select p.id,p.name,c.name company,sc.name subsidiary,count(distinct qt.token)::integer score,(select count(*) from query_tokens)::integer total_tokens
    from public.products p left join public.companies c on c.id=p.company_id left join public.subsidiary_companies sc on sc.id=p.subsidiary_company_id cross join query_tokens qt
    where regexp_replace(lower(coalesce(p.name,'')),'[^a-z0-9]+',' ','g') like '%'||qt.token||'%'
     and (p_search_all_companies or (v_source_company<>'' and regexp_replace(lower(coalesce(c.name,sc.name,'')),'[^a-z0-9]','','g')=regexp_replace(v_source_company,'[^a-z0-9]','','g')))
    group by p.id,p.name,c.name,sc.name
   )
   select coalesce(jsonb_agg(jsonb_build_object('product_id',s.id,'product_name',s.name,'company_name',coalesce(s.company,s.subsidiary,''),'subsidiary_company_name',coalesce(s.subsidiary,''),'match_score',s.score,'all_terms_matched',s.score=s.total_tokens) order by (s.score=s.total_tokens) desc,s.score desc,s.name),'[]'::jsonb)
   into v_candidates from (select * from scored where score>0 order by (score=total_tokens) desc,score desc,name limit greatest(1,least(coalesce(p_limit_per_row,12),30))) s;
  end if;
  v_result:=v_result||jsonb_build_array(jsonb_build_object('row_number',coalesce((v_row->>'row_number')::integer,v_index),'product_name',v_row->>'product_name','company_name',v_row->>'company_name','search_all_companies',p_search_all_companies,'candidates',coalesce(v_candidates,'[]'::jsonb)));
 end loop;
 return v_result;
end;
$function$;
revoke all on function public.admin_match_distributor_catalogue_rows(jsonb,integer,boolean) from public, anon;
grant execute on function public.admin_match_distributor_catalogue_rows(jsonb,integer,boolean) to authenticated;
revoke all on function public.admin_match_distributor_catalogue_rows(jsonb,integer) from public, anon, authenticated;

create or replace function public.admin_import_distributor_catalogue_selected(p_account_id uuid,p_rows jsonb)
returns jsonb language plpgsql security definer set search_path=public
as $function$
declare
 v_user uuid:=auth.uid(); v_row jsonb; v_product_id uuid; v_name text; v_company text;
 v_mrp numeric; v_price numeric; v_stock text; v_stock_quantity numeric; v_scheme text;
 v_inserted integer:=0; v_row_number integer:=0; v_unmatched jsonb:='[]'::jsonb;
 v_product_name text; v_company_name text; v_count integer;
begin
 if v_user is null or not exists(select 1 from public.user_roles ur where ur.user_id=v_user and ur.role in ('admin','data_manager','distributor_manager')) then raise exception 'Administrator permission required'; end if;
 if not exists(select 1 from public.distributor_accounts where id=p_account_id) then raise exception 'Selected distributor was not found'; end if;
 if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)=0 then raise exception 'No confirmed product matches were supplied'; end if;
 if jsonb_array_length(p_rows)>10000 then raise exception 'Maximum 10,000 rows per upload'; end if;
 for v_row in select value from jsonb_array_elements(p_rows) loop
  v_row_number:=v_row_number+1; v_name:=nullif(trim(v_row->>'product_name'),''); v_company:=nullif(trim(v_row->>'company_name'),''); v_product_id:=nullif(v_row->>'product_id','')::uuid;
  if v_name is null or v_product_id is null then
   v_unmatched:=v_unmatched||jsonb_build_array(jsonb_build_object('row_number',coalesce((v_row->>'row_number')::int,v_row_number),'product_name',v_name,'company_name',v_company,'reason','A product match must be selected before import')); continue;
  end if;
  select count(*) into v_count from public.products p where p.id=v_product_id;
  if v_count<>1 then
   v_unmatched:=v_unmatched||jsonb_build_array(jsonb_build_object('row_number',coalesce((v_row->>'row_number')::int,v_row_number),'product_name',v_name,'company_name',v_company,'reason','Selected product no longer exists in the master directory')); continue;
  end if;
  select p.name,coalesce(c.name,sc.name,'') into v_product_name,v_company_name from public.products p left join public.companies c on c.id=p.company_id left join public.subsidiary_companies sc on sc.id=p.subsidiary_company_id where p.id=v_product_id;
  v_mrp:=nullif(trim(coalesce(v_row->>'mrp','')),'')::numeric; v_price:=nullif(trim(coalesce(v_row->>'distributor_price','')),'')::numeric;
  v_stock_quantity:=nullif(trim(coalesce(v_row->>'stock_quantity','')),'')::numeric;
  v_stock:=coalesce(nullif(trim(v_row->>'stock_status'),''),case when v_stock_quantity is null or v_stock_quantity>0 then 'in_stock' else 'out_of_stock' end);
  if v_stock not in ('in_stock','limited','out_of_stock','on_order') then
   v_unmatched:=v_unmatched||jsonb_build_array(jsonb_build_object('row_number',coalesce((v_row->>'row_number')::int,v_row_number),'product_name',v_name,'company_name',v_company,'reason','Invalid stock_status')); continue;
  end if;
  v_scheme:=nullif(trim(v_row->>'scheme'),'');
  insert into public.distributor_product_catalogue(account_id,product_id,mrp,distributor_price,stock_status,scheme,is_available,source,updated_by,source_product_name,source_company_name,stock_quantity)
  values(p_account_id,v_product_id,v_mrp,v_price,v_stock,v_scheme,v_stock<>'out_of_stock','admin_upload',v_user,v_name,v_company,v_stock_quantity)
  on conflict(account_id,product_id) do update set
   mrp=coalesce(excluded.mrp,public.distributor_product_catalogue.mrp),
   distributor_price=coalesce(excluded.distributor_price,public.distributor_product_catalogue.distributor_price),
   stock_status=excluded.stock_status,scheme=coalesce(excluded.scheme,public.distributor_product_catalogue.scheme),
   is_available=excluded.is_available,source='admin_upload',
   source_product_name=excluded.source_product_name,source_company_name=excluded.source_company_name,
   stock_quantity=coalesce(excluded.stock_quantity,public.distributor_product_catalogue.stock_quantity),
   updated_at=now(),updated_by=v_user;
  v_inserted:=v_inserted+1;
 end loop;
 return jsonb_build_object('processed',v_row_number,'inserted_or_updated',v_inserted,'unmatched',v_unmatched);
exception when invalid_text_representation or numeric_value_out_of_range then
 raise exception 'Invalid product ID or numeric value in MRP, distributor price or stock quantity. Correct the row and retry.';
end;
$function$;
revoke all on function public.admin_import_distributor_catalogue_selected(uuid,jsonb) from public, anon;
grant execute on function public.admin_import_distributor_catalogue_selected(uuid,jsonb) to authenticated;
