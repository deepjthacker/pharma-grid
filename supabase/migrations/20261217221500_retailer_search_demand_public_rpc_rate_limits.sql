create or replace function public.record_search_demand(
  p_search_type text,
  p_search_term text,
  p_result_count integer,
  p_distributor_count integer default 0
)
returns void
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_term text;
  v_type text := trim(coalesce(p_search_type,''));
begin
  v_term := lower(trim(regexp_replace(coalesce(p_search_term,''),'[[:space:]]+',' ','g')));
  if v_term = '' or length(v_term) > 160 then return; end if;
  if v_type not in ('Product','Company','Division','Brand','Distributor','Everything') then return; end if;

  -- Serialize identical terms and suppress repeat submissions from rapid
  -- refreshes or automated clients. The global cap limits anonymous write
  -- volume if a client submits many different random terms.
  perform pg_advisory_xact_lock(hashtextextended(v_type||':'||v_term,0));
  if exists(
    select 1 from public.search_demand_events
    where search_type=v_type and search_term=v_term
      and created_at > now()-interval '30 seconds'
  ) then return; end if;
  if (select count(*) from public.search_demand_events
      where created_at > now()-interval '1 minute') >= 200 then return; end if;

  insert into public.search_demand_events(search_type,search_term,result_count,distributor_count)
  values(v_type,v_term,greatest(0,least(coalesce(p_result_count,0),10000)),greatest(0,least(coalesce(p_distributor_count,0),10000)));
end;
$function$;