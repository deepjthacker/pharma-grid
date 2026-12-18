-- Require verified GST + drug-licence evidence or an explicit audited override before account approval.
create or replace function private.review_distributor_account_checked(p_account_id uuid,p_decision text,p_note text,p_independent_verification_override boolean)
returns void language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_old_status text; v_gst_verified boolean; v_dl_verified boolean; v_missing text[]:=array[]::text[];
begin
 if (select auth.uid()) is null or not private.is_admin() then raise exception 'Administrator access required'; end if;
 if p_decision not in ('approved','rejected','correction_requested','suspended') then raise exception 'Invalid account decision'; end if;
 select account_status into v_old_status from public.distributor_accounts where id=p_account_id for update;
 if not found then raise exception 'Distributor account not found'; end if;
 select exists(select 1 from public.distributor_documents d where d.account_id=p_account_id and d.document_type='gst_certificate' and d.verification_status='verified' and (d.expires_on is null or d.expires_on>=current_date)),
        exists(select 1 from public.distributor_documents d where d.account_id=p_account_id and d.document_type='drug_licence' and d.verification_status='verified' and (d.expires_on is null or d.expires_on>=current_date))
 into v_gst_verified,v_dl_verified;
 if not v_gst_verified then v_missing:=array_append(v_missing,'GST certificate'); end if;
 if not v_dl_verified then v_missing:=array_append(v_missing,'drug licence'); end if;
 if p_decision='approved' and cardinality(v_missing)>0 then
   if not coalesce(p_independent_verification_override,false) or coalesce(length(trim(p_note)),0)=0 then
     raise exception 'Approval requires verified GST and drug-licence documents, or an explicit independent-verification override with a review note. Missing: %',array_to_string(v_missing,', ');
   end if;
 end if;
 update public.distributor_accounts set account_status=case when p_decision='correction_requested' then 'pending' else p_decision end,
   reviewed_at=now(),reviewed_by=(select auth.uid()),review_note=p_note,updated_at=now() where id=p_account_id;
 update public.distributor_applications set status=p_decision,reviewed_at=now(),reviewed_by=(select auth.uid()),review_note=p_note where account_id=p_account_id;
 insert into public.audit_events(actor_user_id,account_id,entity_type,entity_id,action,details)
 values((select auth.uid()),p_account_id,'distributor_account',p_account_id::text,'account_'||p_decision,
   jsonb_build_object('previous_status',v_old_status,'note',p_note,'independent_verification_override',coalesce(p_independent_verification_override,false),'missing_verified_documents',v_missing));
end $$;
create or replace function public.admin_review_distributor_account(p_account_id uuid,p_decision text,p_note text default null)
returns void language sql security invoker set search_path=pg_catalog,public,private as $$
 select private.review_distributor_account_checked(p_account_id,p_decision,p_note,false);
$$;
create or replace function public.admin_review_distributor_account(p_account_id uuid,p_decision text,p_note text,p_independent_verification_override boolean)
returns void language sql security invoker set search_path=pg_catalog,public,private as $$
 select private.review_distributor_account_checked(p_account_id,p_decision,p_note,p_independent_verification_override);
$$;
revoke all on function public.admin_review_distributor_account(uuid,text,text,boolean) from public,anon;
grant execute on function public.admin_review_distributor_account(uuid,text,text,boolean) to authenticated;
revoke all on function private.review_distributor_account_checked(uuid,text,text,boolean) from public,anon,authenticated;