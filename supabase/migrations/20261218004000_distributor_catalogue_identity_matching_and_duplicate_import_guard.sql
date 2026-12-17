CREATE OR REPLACE FUNCTION public.admin_match_distributor_catalogue_rows(
 p_rows jsonb,
 p_limit_per_row integer,
 p_search_all_companies boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public'
AS $function$
DECLARE
 v_user uuid:=auth.uid();
 v_row jsonb;
 v_query text;
 v_source_company text;
 v_result jsonb:='[]'::jsonb;
 v_candidates jsonb;
 v_index integer:=0;
BEGIN
 IF v_user IS NULL OR NOT EXISTS(
   SELECT 1 FROM public.user_roles ur
   WHERE ur.user_id=v_user AND ur.role IN ('admin','data_manager','distributor_manager')
 ) THEN
   RAISE EXCEPTION 'Administrator permission required';
 END IF;
 IF jsonb_typeof(p_rows)<>'array' OR jsonb_array_length(p_rows)>10000 THEN
   RAISE EXCEPTION 'Provide a valid row array (maximum 10,000 rows)';
 END IF;

 FOR v_row IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
   v_index:=v_index+1;
   v_query:=lower(trim(concat_ws(' ',
     nullif(v_row->>'product_name',''),
     nullif(v_row->>'strength',''),
     nullif(v_row->>'pack_size','')
   )));
   -- Treat "3 ml" and "3ml", "500 mg" and "500mg" as the same token.
   v_query:=regexp_replace(v_query,'([0-9]+)[[:space:]]+(mcg|ug|μg|mg|gm|g|ml|l|iu|units?)','\1\2','gi');
   v_source_company:=lower(trim(coalesce(v_row->>'company_name','')));

   IF length(v_query)<2 THEN
     v_candidates:='[]'::jsonb;
   ELSE
     WITH query_tokens AS (
       SELECT DISTINCT token
       FROM regexp_split_to_table(regexp_replace(v_query,'[^a-z0-9]+',' ','g'),'[[:space:]]+') AS t(token)
       WHERE length(token)>=2
         AND token NOT IN ('inj','injection','tab','tablet','cap','capsule','syp','syrup','drop','drops')
     ),
     normalized_products AS (
       SELECT
         p.id,p.name,p.strength_text,p.strength_value,p.strength_unit,
         p.dosage_form,p.release_type,p.composition,p.product_variant,
         c.name AS company,sc.name AS subsidiary,
         regexp_replace(
           regexp_replace(
             lower(concat_ws(' ',p.name,p.strength_text,p.strength_value::text,p.strength_unit)),
             '([0-9]+)[[:space:]]+(mcg|ug|μg|mg|gm|g|ml|l|iu|units?)','\1\2','gi'
           ),
           '[^a-z0-9]+',' ','g'
         ) AS normalized_name
       FROM public.products p
       LEFT JOIN public.companies c ON c.id=p.company_id
       LEFT JOIN public.subsidiary_companies sc ON sc.id=p.subsidiary_company_id
       WHERE p.is_published=true
         AND lower(coalesce(p.verification_status,''))<>'rejected'
     ),
     scored AS (
       SELECT
         p.*,
         count(DISTINCT qt.token)::integer AS score,
         (SELECT count(*) FROM query_tokens)::integer AS total_tokens
       FROM normalized_products p
       CROSS JOIN query_tokens qt
       WHERE (' '||p.normalized_name||' ') LIKE '% '||qt.token||' %'
         AND (
           p_search_all_companies
           OR (
             v_source_company<>''
             AND (
               regexp_replace(lower(coalesce(p.company,'')),'[^a-z0-9]','','g')=regexp_replace(v_source_company,'[^a-z0-9]','','g')
               OR regexp_replace(lower(coalesce(p.subsidiary,'')),'[^a-z0-9]','','g')=regexp_replace(v_source_company,'[^a-z0-9]','','g')
             )
           )
         )
       GROUP BY p.id,p.name,p.strength_text,p.strength_value,p.strength_unit,
                p.dosage_form,p.release_type,p.composition,p.product_variant,
                p.company,p.subsidiary,p.normalized_name
     )
     SELECT coalesce(jsonb_agg(jsonb_build_object(
       'product_id',s.id,
       'product_name',s.name,
       'company_name',coalesce(s.company,s.subsidiary,''),
       'subsidiary_company_name',coalesce(s.subsidiary,''),
       'strength_text',coalesce(s.strength_text,concat_ws(' ',s.strength_value::text,s.strength_unit)),
       'strength_value',s.strength_value,
       'strength_unit',s.strength_unit,
       'dosage_form',s.dosage_form,
       'release_type',s.release_type,
       'composition',s.composition,
       'product_variant',s.product_variant,
       'match_score',s.score,
       'all_terms_matched',true
     ) ORDER BY s.score DESC,s.name),'[]'::jsonb)
     INTO v_candidates
     FROM (
       SELECT * FROM scored
       WHERE score=total_tokens AND total_tokens>0
       ORDER BY score DESC,name
       LIMIT greatest(1,least(coalesce(p_limit_per_row,12),30))
     ) s;
   END IF;

   v_result:=v_result||jsonb_build_array(jsonb_build_object(
     'row_number',coalesce((v_row->>'row_number')::integer,v_index),
     'product_name',v_row->>'product_name',
     'company_name',v_row->>'company_name',
     'search_all_companies',p_search_all_companies,
     'candidates',coalesce(v_candidates,'[]'::jsonb)
   ));
 END LOOP;
 RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_match_distributor_catalogue_rows(jsonb,integer,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_match_distributor_catalogue_rows(jsonb,integer,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_import_distributor_catalogue_selected(p_account_id uuid,p_rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public'
AS $function$
DECLARE
 v_user uuid:=auth.uid();
 v_row jsonb;
 v_product_id uuid;
 v_name text;
 v_company text;
 v_mrp numeric;
 v_price numeric;
 v_stock text;
 v_stock_quantity numeric;
 v_scheme text;
 v_source_row integer;
 v_inserted integer:=0;
 v_row_number integer:=0;
 v_unmatched jsonb:='[]'::jsonb;
 v_count integer;
 v_seen_product_ids uuid[]:=ARRAY[]::uuid[];
BEGIN
 IF v_user IS NULL OR NOT EXISTS(
   SELECT 1 FROM public.user_roles ur
   WHERE ur.user_id=v_user AND ur.role IN ('admin','data_manager','distributor_manager')
 ) THEN RAISE EXCEPTION 'Administrator permission required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.distributor_accounts WHERE id=p_account_id) THEN
   RAISE EXCEPTION 'Selected distributor was not found';
 END IF;
 IF jsonb_typeof(p_rows)<>'array' OR jsonb_array_length(p_rows)=0 THEN
   RAISE EXCEPTION 'No confirmed product matches were supplied';
 END IF;
 IF jsonb_array_length(p_rows)>10000 THEN RAISE EXCEPTION 'Maximum 10,000 rows per upload'; END IF;

 FOR v_row IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
   v_row_number:=v_row_number+1;
   v_name:=nullif(trim(v_row->>'product_name'),'');
   v_company:=nullif(trim(v_row->>'company_name'),'');
   v_product_id:=nullif(v_row->>'product_id','')::uuid;
   v_source_row:=nullif(trim(v_row->>'row_number'),'')::integer;

   IF v_name IS NULL OR v_product_id IS NULL THEN
     v_unmatched:=v_unmatched||jsonb_build_array(jsonb_build_object(
       'row_number',coalesce(v_source_row,v_row_number),'product_name',v_name,'company_name',v_company,
       'reason','A product match must be selected before import'));
     CONTINUE;
   END IF;

   IF v_product_id=ANY(v_seen_product_ids) THEN
     v_unmatched:=v_unmatched||jsonb_build_array(jsonb_build_object(
       'row_number',coalesce(v_source_row,v_row_number),'product_name',v_name,'company_name',v_company,
       'reason','This master product is selected more than once in the same upload. Keep one source row or resolve the duplicate before importing.'));
     CONTINUE;
   END IF;

   SELECT count(*) INTO v_count
   FROM public.products p
   WHERE p.id=v_product_id AND p.is_published=true
     AND lower(coalesce(p.verification_status,''))<>'rejected';
   IF v_count<>1 THEN
     v_unmatched:=v_unmatched||jsonb_build_array(jsonb_build_object(
       'row_number',coalesce(v_source_row,v_row_number),'product_name',v_name,'company_name',v_company,
       'reason','Selected product is not an eligible published master product'));
     CONTINUE;
   END IF;

   v_seen_product_ids:=array_append(v_seen_product_ids,v_product_id);

   v_mrp:=nullif(trim(coalesce(v_row->>'mrp','')),'')::numeric;
   v_price:=nullif(trim(coalesce(v_row->>'distributor_price','')),'')::numeric;
   v_stock_quantity:=nullif(trim(coalesce(v_row->>'stock_quantity','')),'')::numeric;
   IF v_stock_quantity<0 THEN
     v_unmatched:=v_unmatched||jsonb_build_array(jsonb_build_object(
       'row_number',coalesce(v_source_row,v_row_number),'product_name',v_name,'company_name',v_company,
       'reason','Stock quantity cannot be negative'));
     CONTINUE;
   END IF;
   v_stock:=coalesce(nullif(trim(v_row->>'stock_status'),''),case when v_stock_quantity is null or v_stock_quantity>0 then 'in_stock' else 'out_of_stock' end);
   IF v_stock NOT IN ('in_stock','limited','out_of_stock','on_order') THEN
     v_unmatched:=v_unmatched||jsonb_build_array(jsonb_build_object(
       'row_number',coalesce(v_source_row,v_row_number),'product_name',v_name,'company_name',v_company,
       'reason','Invalid stock_status'));
     CONTINUE;
   END IF;
   v_scheme:=nullif(trim(v_row->>'scheme'),'');

   INSERT INTO public.distributor_product_catalogue(
     account_id,product_id,mrp,distributor_price,stock_status,scheme,is_available,source,updated_by,
     source_product_name,source_company_name,stock_quantity,source_row_number
   )
   VALUES(
     p_account_id,v_product_id,v_mrp,v_price,v_stock,v_scheme,v_stock<>'out_of_stock','admin_upload',v_user,
     v_name,v_company,v_stock_quantity,v_source_row
   )
   ON CONFLICT(account_id,product_id) DO UPDATE SET
     mrp=coalesce(excluded.mrp,public.distributor_product_catalogue.mrp),
     distributor_price=coalesce(excluded.distributor_price,public.distributor_product_catalogue.distributor_price),
     stock_status=excluded.stock_status,
     scheme=coalesce(excluded.scheme,public.distributor_product_catalogue.scheme),
     is_available=excluded.is_available,
     source='admin_upload',
     source_product_name=excluded.source_product_name,
     source_company_name=excluded.source_company_name,
     stock_quantity=coalesce(excluded.stock_quantity,public.distributor_product_catalogue.stock_quantity),
     source_row_number=coalesce(excluded.source_row_number,public.distributor_product_catalogue.source_row_number),
     updated_at=now(),updated_by=v_user;
   v_inserted:=v_inserted+1;
 END LOOP;

 RETURN jsonb_build_object('processed',v_row_number,'inserted_or_updated',v_inserted,'unmatched',v_unmatched);
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
 RAISE EXCEPTION 'Invalid product ID or numeric value in MRP, distributor price or stock quantity. Correct the row and retry.';
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_import_distributor_catalogue_selected(uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_import_distributor_catalogue_selected(uuid,jsonb) TO authenticated;
