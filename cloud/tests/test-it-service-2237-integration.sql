begin;

-- Rollback-only security and functionality fixture. No push dispatch, no actual file upload.
insert into public.tp_invites(email,invited_by,status) select 'rhtflow-ci-'||i||'@example.invalid',(select user_id from public.tp_members where active limit 1),'pending' from generate_series(1,4) i;
insert into auth.users(id,email) select ('c1b20000-0000-4000-8000-00000000000'||i)::uuid,'rhtflow-ci-'||i||'@example.invalid' from generate_series(1,4) i;
insert into public.tp_members(user_id,display_name,active) values
 ('c1b20000-0000-4000-8000-000000000001','CI A',true),('c1b20000-0000-4000-8000-000000000002','CI B',true),('c1b20000-0000-4000-8000-000000000003','CI C',true),('c1b20000-0000-4000-8000-000000000004','CI inactive',false);
insert into auth.sessions(id,user_id,aal) select ('c1b21000-0000-4000-8000-00000000000'||i)::uuid,('c1b20000-0000-4000-8000-00000000000'||i)::uuid,'aal2'::auth.aal_level from generate_series(1,4) i;
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at) select ('c1b22000-0000-4000-8000-00000000000'||i)::uuid,('c1b20000-0000-4000-8000-00000000000'||i)::uuid,'totp','verified',now(),now() from generate_series(1,4) i;
set local role authenticated;
select set_config('request.jwt.claim.sub','c1b20000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims',jsonb_build_object('sub','c1b20000-0000-4000-8000-000000000001','aal','aal2','session_id','c1b21000-0000-4000-8000-000000000001','amr',jsonb_build_array(jsonb_build_object('method','totp','timestamp',extract(epoch from now())::bigint)))::text,true);
do $$ declare a uuid:='c1b20000-0000-4000-8000-000000000001'; b uuid:='c1b20000-0000-4000-8000-000000000002'; c uuid:='c1b20000-0000-4000-8000-000000000003'; firm uuid; d1 uuid; d2 uuid; n1 bigint; n2 bigint; t bigint; t2 bigint; e bigint; oldmsg text:=E'[[b]]CI[[/b]]\n- [ ] Schritt'; newmsg text;
begin
 if not tp_private.enterprise_member() then raise exception 'Fixture MFA failed';end if;
 insert into public.tp_companies(owner_id,name,contact2,email2,phone2) values(a,'RHTFLOW CI only','Zwei','ci@example.invalid','123') returning id into firm;
 perform public.tp_set_company_phone_password(firm,'synthetic-ci-secret');
 if public.tp_company_phone_password(firm) is distinct from 'synthetic-ci-secret' then raise exception 'Vault roundtrip failed';end if;
 insert into public.tp_it_devices(name,serial_number,company_id) values('CI notebook','CI001',firm) returning id,inventory_number into d1,n1;
 insert into public.tp_it_devices(name,serial_number,company_id) values('CI dock','CI002',firm) returning id,inventory_number into d2,n2;
 if n1<1000 or n2<>n1+1 then raise exception 'Inventory sequence failed';end if;
 t:=public.tp_create_ticket_with_devices(firm,'CI multi','CI','normal',array[a,b,c],'IT',array[d1,d2]);
 t2:=public.tp_create_ticket_with_devices(firm,'CI second','CI','high',array[b],'IT',array[d1]);
 if (select count(*) from public.tp_ticket_devices where device_id=d1)<>2 or (select count(*) from public.tp_ticket_devices where ticket_id=t)<>2 then raise exception 'Many-to-many failed';end if;
 e:=public.tp_add_ticket_comment(t,oldmsg);
 if not tp_private.ticket_file_allowed(t::text||'/'||a::text||'/'||e::text||'/a.pdf',false) then raise exception 'Own upload denied';end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'aal','aal2','session_id','c1b21000-0000-4000-8000-000000000002','amr',jsonb_build_array(jsonb_build_object('method','totp','timestamp',extract(epoch from now())::bigint)))::text,true);
 update public.tp_companies set contact2='New contact',email2='second@example.invalid',phone2='456' where id=firm;
 if not found then raise exception 'Non-owner company edit failed';end if;
 if public.tp_company_phone_password(firm) is distinct from 'synthetic-ci-secret' then raise exception 'Authorized password read failed';end if;
 if tp_private.ticket_file_allowed(t::text||'/'||b::text||'/'||e::text||'/a.pdf',false) or tp_private.ticket_file_allowed(t::text||'/'||a::text||'/'||e::text||'/a.pdf',true) then raise exception 'Foreign attachment write/delete permitted';end if;
 begin perform public.tp_edit_ticket_comment(e,'Forbidden',oldmsg); raise exception 'Foreign edit unexpectedly allowed'; exception when raise_exception then if sqlerrm<>'Access denied' then raise;end if;end;
 begin perform public.tp_delete_ticket_comment(e,oldmsg); raise exception 'Foreign delete unexpectedly allowed'; exception when raise_exception then if sqlerrm<>'Access denied' then raise;end if;end;
 newmsg:=public.tp_set_comment_checkbox(e,1,true,oldmsg);
 if newmsg is distinct from replace(oldmsg,'[ ]','[x]') then raise exception 'Checklist format failed';end if;
 perform public.tp_respond_ticket(t,true);
 perform public.tp_respond_ticket(t2,true);
 perform public.tp_close_ticket(t2,'CI done',false);
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'aal','aal2','session_id','c1b21000-0000-4000-8000-000000000001','amr',jsonb_build_array(jsonb_build_object('method','totp','timestamp',extract(epoch from now())::bigint)))::text,true);
 perform public.tp_edit_ticket_comment(e,'Edited CI',newmsg);
 if (select edited_at is null from public.tp_ticket_events where id=e) then raise exception 'Edited flag missing';end if;
 perform public.tp_delete_ticket_comment(e,'Edited CI');
 if (select deleted_at is null from public.tp_ticket_events where id=e) then raise exception 'Deleted flag missing';end if;
 update public.tp_it_devices set status='retired' where id=d1;
 if (select count(*) from public.tp_ticket_devices where device_id=d1)<>2 then raise exception 'Archived history lost';end if;
 if (select count(*) from public.tp_ticket_notifications where ticket_id=t and recipient_id=a) < 2 then raise exception 'Accepted recipient missing';end if;
 perform set_config('rhtflow.ci.ticket',t::text,true);perform set_config('rhtflow.ci.ticket2',t2::text,true);perform set_config('rhtflow.ci.firm',firm::text,true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 if exists(select 1 from public.tp_it_devices) then raise exception 'AAL1 device access';end if;
 begin perform public.tp_company_phone_password(firm);raise exception 'AAL1 secret read';exception when raise_exception then if sqlerrm<>'Access denied' then raise;end if;end;
end $$;
reset role;
do $$ declare t bigint:=current_setting('rhtflow.ci.ticket')::bigint; t2 bigint:=current_setting('rhtflow.ci.ticket2')::bigint; a uuid:='c1b20000-0000-4000-8000-000000000001'; b uuid:='c1b20000-0000-4000-8000-000000000002'; c uuid:='c1b20000-0000-4000-8000-000000000003'; ids bigint[]; qty integer;
begin
 if has_function_privilege('anon','public.tp_company_phone_password(uuid)','EXECUTE') or has_function_privilege('authenticated','public.tp_ticket_push_details(bigint)','EXECUTE') or has_table_privilege('authenticated','public.tp_ticket_events','UPDATE') then raise exception 'Unsafe grants';end if;
 select array_agg(id) into ids from public.tp_ticket_claim_notifications(100) where ticket_id in(t,t2);
 if cardinality(ids)<>6 then raise exception 'Expected 6 pushes, got %',cardinality(ids);end if;
 if exists(select 1 from public.tp_ticket_notifications n join public.tp_ticket_events e on e.id=n.event_id where n.id=any(ids) and (e.kind not in('created','accepted') or e.kind='accepted' and n.recipient_id=b)) then raise exception 'Unexpected push recipient';end if;
 if exists(select 1 from public.tp_ticket_claim_notifications(100) where ticket_id in(t,t2)) then raise exception 'Duplicate claim';end if;
 if exists(select 1 from unnest(ids) i where public.tp_ticket_push_details(i) is null) then raise exception 'Push validation failed';end if;
end $$;
set local role anon;
do $$ begin
 if has_table_privilege('anon','public.tp_it_devices','SELECT') or has_function_privilege('anon','public.tp_set_comment_checkbox(bigint,integer,boolean,text)','EXECUTE') then raise exception 'Anon access';end if;
end $$;
reset role;
select 'PASS: devices, shared companies, Vault, comment permissions, checkbox, archive, push filtering, duplicate prevention, MFA and anon grants' as result;

rollback;
