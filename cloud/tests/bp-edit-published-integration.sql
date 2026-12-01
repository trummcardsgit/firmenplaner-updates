
do $verify$
declare u uuid:=gen_random_uuid(); sess uuid:=gen_random_uuid(); inviter uuid; aid int; rev bigint; d date:=(now() at time zone 'Europe/Vienna')::date; data jsonb; payload jsonb; original_claims jsonb; original_equipped jsonb; original_rewards text; result jsonb;
begin
 begin
 select user_id into strict inviter from public.tp_members where active limit 1;
 insert into public.tp_invites(email,invited_by,status) values(u::text||'@example.invalid',inviter,'pending');
 insert into auth.users(id,email) values(u,u::text||'@example.invalid');
 insert into public.tp_members(user_id,display_name,active) values(u,'CI published BP edit',true) on conflict(user_id) do update set active=true;
 insert into auth.sessions(id,user_id,aal) values(sess,u,'aal2');
 insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at) values(gen_random_uuid(),u,'totp','verified',now(),now());
 perform set_config('request.jwt.claim.sub',u::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'aal','aal2','session_id',sess,'amr',jsonb_build_array(jsonb_build_object('method','totp','timestamp',extract(epoch from now())::bigint)))::text,true);
 if not tp_private.enterprise_member() then raise exception 'Fixture MFA failed';end if;
 begin perform public.tp_admin_bp_seasons('save',1,1,'{}');raise exception 'Nonadmin authorization bypass';exception when raise_exception then if sqlerrm<>'Access denied' then raise;end if;end;
 insert into public.tp_app_admins(user_id) values(u);
 select md5(jsonb_agg(to_jsonb(r) order by season_id,level)::text) into original_rewards from tp_private.bp_rewards r;
 select coalesce(max(id),0)+1 into aid from tp_private.bp_seasons;
 insert into tp_private.bp_seasons(id,name,starts,ends,published,enabled,level_count,xp_per_level,daily_bonus,weekly_bonus) values(aid,'CI editable BP',d,d+30,true,false,1,1000,0,0);
 insert into tp_private.bp_rewards(season_id,level,name,kind,rarity,glyph) values(aid,1,'CI trophy','Trophäe','common','★');
 insert into tp_private.bp_missions(season_id,period_kind,code,label,goal,xp,metric) values(aid,'season','ci_mission','CI mission',1,100,'task');
 data:=public.tp_admin_bp_seasons('get',aid,null,null);
 if (data->>'structure_locked')::boolean then raise exception 'Empty paused season should be editable';end if;
 rev:=(data->>'revision')::bigint;
 payload:=jsonb_set(jsonb_set(data,'{xp_per_level}','500'),'{rewards,0,kind}','"Titel"');
 result:=public.tp_admin_bp_seasons('save',aid,rev,payload);
 if not (result->>'published')::boolean or (result->>'enabled')::boolean or (result->>'xp_per_level')::int<>500 then raise exception 'Existing unpublished-state change';end if;
 if (select kind from tp_private.bp_rewards where season_id=aid and level=1)<>'Titel' then raise exception 'Structural edit failed';end if;
 insert into tp_private.bp_claims(season_id,owner_id,period_kind,period_start,code,xp) values(aid,u,'season',d,'ci-retain',500);
 perform public.tp_bp_equip(aid,1,true);
 select jsonb_agg(to_jsonb(c)) into original_claims from tp_private.bp_claims c where c.season_id=aid;
 select jsonb_agg(to_jsonb(e)) into original_equipped from tp_private.bp_equipped e where e.season_id=aid;
 data:=public.tp_admin_bp_seasons('get',aid,null,null);
 if not (data->>'structure_locked')::boolean then raise exception 'Claimed season not protected';end if;
 rev:=(data->>'revision')::bigint;
 payload:=jsonb_set(jsonb_set(jsonb_set(data,'{rewards,0,name}','"CI new title"'),'{rewards,0,rarity}','"epic"'),'{missions,0,label}','"CI new mission label"');
 result:=public.tp_admin_bp_seasons('save',aid,rev,payload);
 if (select name from tp_private.bp_rewards where season_id=aid and level=1)<>'CI new title' then raise exception 'Visual edit failed';end if;
 if (select label from tp_private.bp_missions where season_id=aid and code='ci_mission')<>'CI new mission label' then raise exception 'Mission label edit failed';end if;
 if original_claims is distinct from (select jsonb_agg(to_jsonb(c)) from tp_private.bp_claims c where c.season_id=aid) or original_equipped is distinct from (select jsonb_agg(to_jsonb(e)) from tp_private.bp_equipped e where e.season_id=aid) then raise exception 'Progress or equipment changed';end if;
 begin perform public.tp_admin_bp_seasons('save',aid,rev,payload);raise exception 'Stale revision accepted';exception when raise_exception then if sqlerrm<>'Battle Pass wurde geändert. Bitte neu laden.' then raise;end if;end;
 data:=public.tp_admin_bp_seasons('get',aid,null,null);rev:=(data->>'revision')::bigint;
 begin perform public.tp_admin_bp_seasons('save',aid,rev,jsonb_set(data,'{xp_per_level}','1000'));raise exception 'XP threshold changed';exception when raise_exception then if sqlerrm<>'Fortschrittsregeln sind geschützt' then raise;end if;end;
 begin perform public.tp_admin_bp_seasons('save',aid,rev,jsonb_set(data,'{rewards,0,kind}','"Trophäe"'));raise exception 'Reward slot changed';exception when raise_exception then if sqlerrm<>'Stufen und Kategorien sind geschützt' then raise;end if;end;
 if original_rewards is distinct from (select md5(jsonb_agg(to_jsonb(r) order by season_id,level)::text) from tp_private.bp_rewards r where season_id<>aid) then raise exception 'Original rewards changed';end if;
 raise sqlstate 'PT901' using message='rollback test records';
 exception when sqlstate 'PT901' then null;
 end;
end $verify$;
