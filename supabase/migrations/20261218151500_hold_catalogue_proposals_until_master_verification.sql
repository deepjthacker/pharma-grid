alter table public.products add column if not exists publication_hold boolean not null default false;
alter table public.companies add column if not exists publication_hold boolean not null default false;

create or replace function public.keep_directory_records_public_until_rejected()
returns trigger language plpgsql
set search_path to 'public','pg_temp'
as $function$
declare
  v_status text:=lower(coalesce(new.verification_status,''));
  v_hold boolean:=coalesce((to_jsonb(new)->>'publication_hold')::boolean,false);
begin
  if v_status='rejected' then
    new.is_published:=false;
  elsif v_hold and v_status<>'verified' then
    new.is_published:=false;
  else
    if v_hold then new:=jsonb_populate_record(new,jsonb_build_object('publication_hold',false)); end if;
    new.is_published:=true;
  end if;
  return new;
end;
$function$;

do $migration$
declare v_definition text; v_old text;
begin
  v_definition:=pg_get_functiondef('public.admin_review_distributor_catalogue_proposal(uuid,text,text,uuid)'::regprocedure);
  v_old:='insert into public.companies(name,normalized_name,is_published,verification_status)';
  if position(v_old in v_definition)=0 then raise exception 'Company insert columns not found'; end if;
  v_definition:=replace(v_definition,v_old,'insert into public.companies(name,normalized_name,is_published,verification_status,publication_hold)');
  v_old:='values(v_company_name,v_company_norm,false,''pending'')';
  if position(v_old in v_definition)=0 then raise exception 'Company insert values not found'; end if;
  v_definition:=replace(v_definition,v_old,'values(v_company_name,v_company_norm,false,''pending'',true)');
  v_old:='composition,strength_text,dosage_form,release_type,product_variant';
  if position(v_old in v_definition)=0 then raise exception 'Product insert columns not found'; end if;
  v_definition:=replace(v_definition,v_old,'composition,strength_text,dosage_form,release_type,product_variant,publication_hold');
  v_old:='v_row.composition,v_row.strength,v_row.dosage_form,v_row.release_type,v_row.product_variant';
  if position(v_old in v_definition)=0 then raise exception 'Product insert values not found'; end if;
  v_definition:=replace(v_definition,v_old,'v_row.composition,v_row.strength,v_row.dosage_form,v_row.release_type,v_row.product_variant,true');
  execute v_definition;
end;
$migration$;