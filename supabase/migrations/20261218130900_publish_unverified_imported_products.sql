-- Imported products must be publicly visible while retaining unverified status; rejected products remain hidden.
create or replace function public.admin_process_catalogue_import_chunk(p_batch_id uuid,p_limit integer default 500)
returns jsonb language plpgsql set search_path=public,private set statement_timeout='60s' as $function$
declare
 v_batch public.admin_catalogue_import_batches; r record; v_company_id uuid; v_division_id uuid;
 v_brand_id uuid; v_product_id uuid; v_inserted integer:=0; v_skipped integer:=0; v_remaining integer:=0;
 v_company_norm text; v_product_norm text; v_division_norm text; v_brand_norm text;
begin
 if not private.is_admin() then raise exception 'Administrator access required'; end if;
 if p_limit<1 or p_limit>1000 then raise exception 'Chunk size must be between 1 and 1000'; end if;
 select * into v_batch from public.admin_catalogue_import_batches where id=p_batch_id and uploaded_by=auth.uid() for update;
 if not found then raise exception 'Import batch not found'; end if;
 if v_batch.status not in ('ready','importing') then raise exception 'This batch is not ready to import'; end if;
 update public.admin_catalogue_import_batches set status='importing' where id=p_batch_id;
 insert into public.product_pack_variants(product_id,pack_description,normalized_pack,verification_status)
 select r.product_id,r.pack_size,regexp_replace(lower(trim(r.pack_size)),'[[:space:]]+',' ','g'),'unverified'
 from public.admin_catalogue_import_rows r join public.products p on p.id=r.product_id and p.verification_status<>'rejected'
 where r.batch_id=p_batch_id and r.row_status='duplicate_existing' and r.product_id is not null and coalesce(trim(r.pack_size),'')<>''
 on conflict(product_id,normalized_pack) do nothing;

 for r in select * from public.admin_catalogue_import_rows where batch_id=p_batch_id and row_status='staged' order by row_number limit p_limit for update
 loop
  v_company_id:=r.company_id;v_division_id:=null;v_brand_id:=null;v_product_id:=null;
  v_company_norm:=regexp_replace(lower(trim(r.company_name)),'[[:space:]]+',' ','g');
  v_product_norm:=regexp_replace(lower(trim(r.product_name)),'[[:space:]]+',' ','g');
  if v_company_id is null then
   select id into v_company_id from public.companies where regexp_replace(lower(trim(name)),'[^a-z0-9]+','','g')=regexp_replace(lower(trim(r.company_name)),'[^a-z0-9]+','','g') order by created_at asc limit 1;
  end if;
  if v_company_id is null then
   insert into public.companies(name,normalized_name,is_published,verification_status) values(r.company_name,v_company_norm,false,'unverified') returning id into v_company_id;
  end if;
  if r.division_name is not null then
   v_division_norm:=regexp_replace(lower(trim(r.division_name)),'[[:space:]]+',' ','g');
   select id into v_division_id from public.divisions where company_id=v_company_id and lower(trim(regexp_replace(name,'[[:space:]]+',' ','g')))=v_division_norm order by created_at asc limit 1;
   if v_division_id is null then insert into public.divisions(company_id,name,normalized_name,is_published,verification_status) values(v_company_id,r.division_name,v_division_norm,false,'unverified') returning id into v_division_id; end if;
  end if;
  if r.brand_name is not null then
   v_brand_norm:=regexp_replace(lower(trim(r.brand_name)),'[[:space:]]+',' ','g');
   select id into v_brand_id from public.brands where company_id=v_company_id and division_id is not distinct from v_division_id and lower(trim(regexp_replace(name,'[[:space:]]+',' ','g')))=v_brand_norm order by created_at asc limit 1;
   if v_brand_id is null then insert into public.brands(company_id,division_id,name,normalized_name,is_published,verification_status) values(v_company_id,v_division_id,r.brand_name,v_brand_norm,false,'unverified') returning id into v_brand_id; end if;
  end if;
  select id into v_product_id from public.products where company_id=v_company_id
   and lower(trim(regexp_replace(name,'[[:space:]]+',' ','g')))=v_product_norm
   and lower(trim(coalesce(generic_name,'')))=lower(trim(coalesce(r.generic_name,'')))
   and lower(trim(coalesce(composition,'')))=lower(trim(coalesce(r.composition,'')))
   and lower(trim(coalesce(strength_text,'')))=lower(trim(coalesce(r.strength,'')))
   and lower(trim(coalesce(dosage_form,'')))=lower(trim(coalesce(r.dosage_form,'')))
   and lower(trim(coalesce(release_type,'')))=lower(trim(coalesce(r.release_type,'')))
   and lower(trim(coalesce(product_variant,'')))=lower(trim(coalesce(r.product_variant,'')))
   order by created_at asc limit 1;
  if v_product_id is not null then
   if exists(select 1 from public.products where id=v_product_id and verification_status='rejected') then
    update public.admin_catalogue_import_rows set row_status='duplicate_existing',issue_note='An exact master product exists but is rejected; it remains unpublished and requires separate administrator resolution.',company_id=v_company_id,division_id=v_division_id,brand_id=v_brand_id,product_id=v_product_id where id=r.id;
    v_skipped:=v_skipped+1;
    continue;
   end if;
   update public.products set is_published=true where id=v_product_id;
   if r.pack_size is not null then
    insert into public.product_pack_variants(product_id,pack_description,normalized_pack,verification_status) values(v_product_id,r.pack_size,regexp_replace(lower(trim(r.pack_size)),'[[:space:]]+',' ','g'),'unverified') on conflict(product_id,normalized_pack) do nothing;
   end if;
   update public.admin_catalogue_import_rows set row_status='duplicate_existing',issue_note='This product-company combination already exists in Pharma Grid',company_id=v_company_id,division_id=v_division_id,brand_id=v_brand_id,product_id=v_product_id where id=r.id;
   v_skipped:=v_skipped+1;
  else
   insert into public.products(company_id,division_id,brand_id,name,normalized_name,generic_name,composition,strength_text,release_type,product_variant,dosage_form,is_published,verification_status)
   values(v_company_id,v_division_id,v_brand_id,r.product_name,v_product_norm,r.generic_name,r.composition,r.strength,r.release_type,r.product_variant,r.dosage_form,true,'unverified') returning id into v_product_id;
   if r.pack_size is not null then insert into public.product_pack_variants(product_id,pack_description,normalized_pack,verification_status) values(v_product_id,r.pack_size,regexp_replace(lower(trim(r.pack_size)),'[[:space:]]+',' ','g'),'unverified') on conflict(product_id,normalized_pack) do nothing; end if;
   update public.admin_catalogue_import_rows set row_status='imported',product_id=v_product_id,company_id=v_company_id,division_id=v_division_id,brand_id=v_brand_id,issue_note=null where id=r.id;
   v_inserted:=v_inserted+1;
  end if;
 end loop;
 select count(*) into v_remaining from public.admin_catalogue_import_rows where batch_id=p_batch_id and row_status='staged';
 update public.admin_catalogue_import_batches set imported_rows=imported_rows+v_inserted,skipped_rows=skipped_rows+v_skipped,status=case when v_remaining=0 then 'completed' else 'importing' end,completed_at=case when v_remaining=0 then now() else null end where id=p_batch_id;
 return jsonb_build_object('batch_id',p_batch_id,'inserted_this_chunk',v_inserted,'skipped_this_chunk',v_skipped,'remaining_rows',v_remaining,'status',case when v_remaining=0 then 'completed' else 'importing' end);
end;
$function$;