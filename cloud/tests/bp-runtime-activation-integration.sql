
do $verify$
declare u uuid:=gen_random_uuid(); sess uuid:=gen_random_uuid(); inviter uuid; aid int; bid int; rev bigint; d date:=(now() at time zone 'Europe/Vienna')::date; data jsonb; h text; before_hash text; after_hash text;
begin
 begin
 select user_id into strict inviter from public.tp_members where active limit 1;
 insert into public.tp_invites(email,invited_by,status) values(u::text||'@example.invalid',inviter,'pending');
 insert into auth.users(id,email) values(u,u::text||'@example.invalid');
 insert into public.tp_members(user_id,display_name,active) values(u,'CI BP activation',true) on conflict(user_id) do update set active=true;
 insert into auth.sessions(id,user_id,aal) values(sess,u,'aal2');
 insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at) values(gen_random_uuid(),u,'totp','verified',now(),now());
 perform set_config('request.jwt.claim.sub',u::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'aal','aal2','session_id',sess,'amr',jsonb_build_array(jsonb_build_object('method','totp','timestamp',extract(epoch from now())::bigint)))::text,true);
 if not tp_private.enterprise_member() then raise exception 'Fixture MFA failed';end if;
 begin perform public.tp_admin_bp_seasons('activate_now',1,1,null); raise exception 'Nonadmin authorization bypass';exception when raise_exception then if sqlerrm<>'Access denied' then raise;end if;end;
 insert into public.tp_app_admins(user_id) values(u);
 if not tp_private.enterprise_admin() then raise exception 'Fixture admin failed';end if;
 select md5(jsonb_agg(to_jsonb(r) order by season_id,level)::text) into before_hash from tp_private.bp_rewards r;
 select coalesce(max(id),0)+1 into aid from tp_private.bp_seasons;bid:=aid+1;
 insert into tp_private.bp_seasons(id,name,starts,ends,published,level_count,xp_per_level,daily_bonus,weekly_bonus) values(aid,'CI active BP',d+10,d+40,false,1,1000,0,0),(bid,'CI other BP',d,d+30,true,1,1000,0,0);
 insert into tp_private.bp_rewards(season_id,level,name,kind,rarity,glyph) values(aid,1,'CI trophy','Trophäe','common','★'),(bid,1,'CI title','Titel','common','★');
 select revision into rev from tp_private.bp_seasons where id=aid;
 data:=public.tp_admin_bp_seasons('activate_now',aid,rev,null);
 if not (data->>'enabled')::boolean or not (data->>'published')::boolean or (data->>'starts')::date<>d or (data->>'ends')::date<>d+30 then raise exception 'Activation failed';end if;
 if exists(select 1 from tp_private.bp_seasons where id<>aid and published and enabled and starts<=d and ends>d) then raise exception 'Multiple active seasons';end if;
 data:=public.tp_sync_battlepass();if (data->>'season_id')::int<>aid then raise exception 'Sync did not switch';end if;
 insert into tp_private.bp_claims(season_id,owner_id,period_kind,period_start,code,xp) values(aid,u,'season',d,'ci-retain',1000);
 select revision into rev from tp_private.bp_seasons where id=aid;
 data:=public.tp_admin_bp_seasons('deactivate',aid,rev,null);
 if (data->>'enabled')::boolean or not (data->>'published')::boolean then raise exception 'Deactivation unlocked published content';end if;
 if (public.tp_sync_battlepass()->>'available')::boolean then raise exception 'Paused BP still visible';end if;
 if (select sum(xp) from tp_private.bp_claims where season_id=aid and owner_id=u)<>1000 then raise exception 'Claim lost';end if;
 if not (select pause_ranges @> now() from tp_private.bp_seasons where id=aid) then raise exception 'Pause interval missing';end if;
 begin perform public.tp_admin_bp_seasons('activate_now',aid,rev,null);raise exception 'Stale revision accepted';exception when raise_exception then if sqlerrm<>'Battle Pass wurde geändert. Bitte neu laden.' then raise;end if;end;
 select revision into rev from tp_private.bp_seasons where id=aid;
 data:=public.tp_admin_bp_seasons('activate_now',aid,rev,null);
 if not (data->>'enabled')::boolean or (select sum(xp) from tp_private.bp_claims where season_id=aid and owner_id=u)<>1000 or (public.tp_sync_battlepass()->>'season_id')::int<>aid then raise exception 'Resume failed';end if;
 select md5(jsonb_agg(to_jsonb(r) order by season_id,level)::text) into after_hash from tp_private.bp_rewards r where season_id not in(aid,bid);
 if after_hash is distinct from before_hash then raise exception 'Original rewards changed';end if;
 raise sqlstate 'PT901' using message='rollback test records';
 exception when sqlstate 'PT901' then null;
 end;
end $verify$;
