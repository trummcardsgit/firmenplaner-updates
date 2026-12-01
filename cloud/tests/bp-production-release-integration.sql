
do $prodverify$
declare u uuid:=gen_random_uuid(); sess uuid:=gen_random_uuid(); inviter uuid; aid int; d date:=(now() at time zone 'Europe/Vienna')::date; data jsonb;
begin
 begin
 select user_id into strict inviter from public.tp_members where active limit 1;
 insert into public.tp_invites(email,invited_by,status) values(u::text||'@example.invalid',inviter,'pending');
 insert into auth.users(id,email) values(u,u::text||'@example.invalid');
 insert into public.tp_members(user_id,display_name,active) values(u,'CI BP release pending',true) on conflict(user_id) do update set active=true;
 insert into auth.sessions(id,user_id,aal) values(sess,u,'aal2');
 insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at) values(gen_random_uuid(),u,'totp','verified',now(),now());
 insert into public.tp_app_admins(user_id) values(u);
 perform set_config('request.jwt.claim.sub',u::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'aal','aal2','session_id',sess,'amr',jsonb_build_array(jsonb_build_object('method','totp','timestamp',extract(epoch from now())::bigint)))::text,true);
 if not tp_private.enterprise_admin() then raise exception 'Fixture admin failed';end if;
 select coalesce(max(id),0)+1 into aid from tp_private.bp_seasons;
 update tp_private.bp_seasons set enabled=false where published and enabled;
 insert into tp_private.bp_seasons(id,name,starts,ends,published,enabled,level_count,xp_per_level,daily_bonus,weekly_bonus) values(aid,'CI pending BP',d+1,d+31,true,true,1,1000,0,0);
 data:=public.tp_sync_battlepass();
 if data->>'pending' is distinct from 'true' or (data->>'season_id')::int<>aid or data->>'starts_at' is null or data->>'server_now' is null then raise exception 'Production countdown regression';end if;
 begin perform public.tp_admin_bp_seasons('test_unlock',aid,null,jsonb_build_object('level',1));raise exception 'Production TEST unlock allowed';exception when raise_exception then if sqlerrm<>'Nur TEST' then raise;end if;end;
 raise sqlstate 'PT901' using message='rollback test records';
 exception when sqlstate 'PT901' then null;
 end;
end $prodverify$;
