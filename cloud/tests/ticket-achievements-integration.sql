begin;
insert into public.tp_members(user_id,display_name,active) values ('00000000-0000-0000-0000-000000000002','CI assignee',true) on conflict(user_id) do update set active=true;
insert into auth.sessions values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','aal2',null),('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000002','aal2',null);
insert into auth.mfa_factors select id,user_id,'totp','verified' from auth.sessions;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
select set_config('request.jwt.claims',jsonb_build_object('aal','aal2','session_id','10000000-0000-0000-0000-000000000001','amr',jsonb_build_array(jsonb_build_object('method','totp','timestamp',extract(epoch from now())::bigint)))::text,true);
select public.tp_admin_company('Award CI');
select id as company from public.tp_companies where name='Award CI' \gset
select public.tp_create_ticket(:'company','Urgent award','Test','urgent',array['00000000-0000-0000-0000-000000000002']::uuid[]) as ticket \gset
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
select set_config('request.jwt.claims',jsonb_build_object('aal','aal2','session_id','10000000-0000-0000-0000-000000000002','amr',jsonb_build_array(jsonb_build_object('method','totp','timestamp',extract(epoch from now())::bigint)))::text,true);
select public.tp_respond_ticket(:ticket,true);
select public.tp_close_ticket(:ticket,'Done');
do $$ declare a jsonb; b jsonb; begin
 a:=public.tp_sync_ticket_achievements();
 if jsonb_array_length(a->'items')<>20 or not (a->'new' ? 'urgent_1') or (a->>'xp')::int<>100 then raise exception 'Missing award or incorrect XP';end if;
 b:=public.tp_sync_ticket_achievements();
 if (b->>'xp')::int<>0 or b->'profile'->>'total_xp'<>a->'profile'->>'total_xp' then raise exception 'Duplicate XP';end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
select set_config('request.jwt.claims',jsonb_build_object('aal','aal2','session_id','10000000-0000-0000-0000-000000000001','amr',jsonb_build_array(jsonb_build_object('method','totp','timestamp',extract(epoch from now())::bigint)))::text,true);
do $$ begin if exists(select 1 from jsonb_array_elements(public.tp_sync_ticket_achievements()->'items') x where x->>'code'='urgent_1' and x->>'awarded_at' is not null) then raise exception 'Foreign trophy exposed';end if;end $$;
select set_config('request.jwt.claims','{"aal":"aal1"}',true);
do $$ begin begin perform public.tp_sync_ticket_achievements();raise exception 'MFA bypass';exception when raise_exception then if sqlerrm<>'Access denied' then raise;end if;end;end $$;
reset role;
do $$ begin if has_function_privilege('anon','public.tp_sync_ticket_achievements()','EXECUTE') or has_table_privilege('authenticated','tp_private.ticket_achievement_awards','INSERT') then raise exception 'Unsafe grants';end if;end $$;
rollback;
