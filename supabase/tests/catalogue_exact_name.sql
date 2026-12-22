do $$
declare n integer; found_id uuid;
begin
  select count(*),min(id::text)::uuid into n,found_id from public.catalogue_exact_name_candidates('alpha 500');
  if n<>1 or found_id<>'00000000-0000-0000-0000-000000000011'::uuid then
    raise exception 'Punctuation-normalized candidate lookup failed';
  end if;
  select count(*) into n from public.catalogue_exact_name_candidates('!!!');
  if n<>0 then raise exception 'Empty name should not match'; end if;
end $$;
