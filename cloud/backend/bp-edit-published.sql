-- Existing seasons support visual edits with progress-safe structural editing.
CREATE OR REPLACE FUNCTION public.tp_admin_bp_seasons(p_action text, p_id integer DEFAULT NULL::integer, p_revision bigint DEFAULT NULL::bigint, p_payload jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s tp_private.bp_seasons%rowtype; d date:=(now() at time zone 'Europe/Vienna')::date; start_date date; end_date date; levels integer; rate integer; daily integer; weekly integer; nm text; r jsonb; img text; raw bytea; link_id bigint; link_revision bigint; selected_level integer; u uuid:=auth.uid(); stamp timestamptz:=now(); other_id integer; duration_days integer; new_start date; new_end date; pause_excluded tstzmultirange; structure_locked boolean:=false; old_rewards jsonb; old_missions jsonb;
begin
 if u is null or not tp_private.enterprise_admin() then raise exception 'Access denied';end if;
 if p_action='list' then return coalesce((select jsonb_agg(to_jsonb(x) order by x.id desc) from tp_private.bp_seasons x),'[]'::jsonb);end if;
 if p_action='get' then
 select * into s from tp_private.bp_seasons where id=p_id;if not found then raise exception 'Season nicht gefunden';end if;
 return to_jsonb(s)||jsonb_build_object('structure_locked',(s.published and ((s.enabled and s.starts<=d and d<s.ends) or exists(select 1 from tp_private.bp_claims c where c.season_id=s.id) or exists(select 1 from tp_private.bp_equipped e where e.season_id=s.id))),'rewards',(select coalesce(jsonb_agg(to_jsonb(rw) order by rw.level),'[]'::jsonb) from tp_private.bp_rewards rw where rw.season_id=s.id),'missions',(select coalesce(jsonb_agg(to_jsonb(m) order by m.period_kind,m.code),'[]'::jsonb) from tp_private.bp_missions m where m.season_id=s.id));
 end if;
 perform pg_advisory_xact_lock(hashtextextended('tp_bp_admin',0));
 -- Publishing preserves reward identities and earned progress; visual edits remain possible.
 if p_action in ('activate_now','deactivate') then
 select * into s from tp_private.bp_seasons where id=p_id and revision=p_revision for update;
 if not found then raise exception 'Battle Pass wurde geändert. Bitte neu laden.';end if;
 if p_action='deactivate' then
 if not s.published then raise exception 'Entwurf ist noch nicht veröffentlicht';end if;
 if not s.enabled then return to_jsonb(s);end if;
 update tp_private.bp_seasons set enabled=false,pause_ranges=pause_ranges+tstzmultirange(tstzrange(stamp,null,'[)')),revision=revision+1 where id=s.id returning * into s;
 return to_jsonb(s);
 end if;
 if s.published and s.enabled and s.starts<=d and d<s.ends then return to_jsonb(s);end if;
 duration_days:=least(62,greatest(7,s.ends-s.starts));
 new_start:=s.starts;new_end:=s.ends;
 pause_excluded:=s.pause_ranges*tstzmultirange(tstzrange(null,stamp,'[)'));
 if not s.published or s.starts>d then
 new_start:=d;new_end:=d+duration_days;
 pause_excluded:=pause_excluded+tstzmultirange(tstzrange(d::timestamp at time zone 'Europe/Vienna',stamp,'[)'));
 elsif s.ends<=d then
 new_end:=d+duration_days;
 pause_excluded:=pause_excluded+tstzmultirange(tstzrange(s.ends::timestamp at time zone 'Europe/Vienna',stamp,'[)'));
 end if;
 -- Pause competing scheduled passes rather than changing/deleting their content.
 for other_id in select id from tp_private.bp_seasons where id<>s.id and published and enabled and starts<new_end and ends>new_start order by id for update loop
 update tp_private.bp_seasons set enabled=false,pause_ranges=pause_ranges+tstzmultirange(tstzrange(stamp,null,'[)')),revision=revision+1 where id=other_id;
 end loop;
 update tp_private.bp_seasons set published=true,enabled=true,starts=new_start,ends=new_end,pause_ranges=pause_excluded,revision=revision+1 where id=s.id returning * into s;
 return to_jsonb(s);
 end if;
 if p_action='test_unlock' or p_action='test_reset' then
 if to_regclass('tp_private.bp_test_art_installers') is null then raise exception 'Nur TEST';end if;
 select * into s from tp_private.bp_seasons where id=p_id and published;if not found then raise exception 'Nur veröffentlichte Seasons';end if;
 perform pg_advisory_xact_lock(hashtextextended('tp_bp:'||u::text||':'||s.id::text,0));
 perform pg_advisory_xact_lock(hashtextextended('tp_bp_equip:'||u::text,0));
 delete from tp_private.bp_claims where owner_id=u and season_id=s.id and code in ('manual-test-unlock-v1','manual-test-unlock-v2');
 if p_action='test_unlock' then
 selected_level:=(p_payload->>'level')::integer;
 if selected_level is null or selected_level not between 1 and s.level_count then raise exception 'Ungültige Stufe';end if;
 insert into tp_private.bp_claims(season_id,owner_id,period_kind,period_start,code,xp) select s.id,u,'season',s.starts,'manual-test-unlock-v2',v.points::integer from (select selected_level*s.xp_per_level-coalesce(sum(xp),0) points from tp_private.bp_claims where owner_id=u and season_id=s.id) v where v.points>0;
 end if;
 delete from tp_private.bp_equipped e where e.owner_id=u and e.season_id=s.id and e.level*s.xp_per_level>coalesce((select sum(c.xp) from tp_private.bp_claims c where c.owner_id=u and c.season_id=s.id),0);
 return jsonb_build_object('ok',true);
 end if;
 if p_action='publish' then
 select * into s from tp_private.bp_seasons where id=p_id and revision=p_revision and not published for update;
 if not found then raise exception 'Entwurf wurde geändert oder bereits veröffentlicht';end if;
 if s.starts<d then raise exception 'Startdatum liegt in der Vergangenheit';end if;
 if exists(select 1 from tp_private.bp_seasons x where x.published and x.enabled and x.starts<s.ends and x.ends>s.starts) then raise exception 'Zeitraum überschneidet sich mit veröffentlichter Season';end if;
 link_id:=(p_payload->>'design_id')::bigint;link_revision:=(p_payload->>'design_revision')::bigint;
 if link_id is not null then
 perform pg_advisory_xact_lock(hashtextextended('tp_season_design',0));
 update tp_private.season_designs set starts=s.starts,ends=s.ends,published=true,revision=revision+1,updated_at=now() where id=link_id and revision=link_revision;
 if not found then raise exception 'Design wurde geändert. Bitte neu laden.';end if;
 end if;
 update tp_private.bp_seasons set published=true,enabled=true,revision=revision+1 where id=s.id returning * into s;return to_jsonb(s);
 end if;
 if p_action<>'save' or jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text)>3500000 then raise exception 'Ungültiger Entwurf';end if;
 if p_id is not null then
 select * into s from tp_private.bp_seasons where id=p_id and revision=p_revision for update;
 if not found then raise exception 'Battle Pass wurde geändert. Bitte neu laden.';end if;
 structure_locked:=(s.published and ((s.enabled and s.starts<=d and d<s.ends) or exists(select 1 from tp_private.bp_claims c where c.season_id=s.id) or exists(select 1 from tp_private.bp_equipped e where e.season_id=s.id)));
 end if;
 nm:=trim(p_payload->>'name');start_date:=(p_payload->>'starts')::date;end_date:=(p_payload->>'ends')::date;levels:=(p_payload->>'level_count')::integer;rate:=(p_payload->>'xp_per_level')::integer;daily:=(p_payload->>'daily_bonus')::integer;weekly:=(p_payload->>'weekly_bonus')::integer;
 if nm is null or length(nm) not between 1 and 80 or start_date is null or end_date is null or (end_date-start_date not between 7 and 62 and (p_id is null or start_date is distinct from s.starts or end_date is distinct from s.ends)) or levels is null or levels not between 1 and 30 or rate is null or rate not between 100 and 5000 or daily is null or daily not between 0 and 2000 or weekly is null or weekly not between 0 and 5000 or jsonb_typeof(p_payload->'rewards') is distinct from 'array' or jsonb_typeof(p_payload->'missions') is distinct from 'array' then raise exception 'Ungültige Season-Daten';end if;
 if jsonb_array_length(p_payload->'rewards')<>levels or jsonb_array_length(p_payload->'missions') not between 1 and 20 then raise exception 'Belohnungen oder Aufgaben fehlen';end if;
 if structure_locked then
 if row(start_date,end_date,levels,rate,daily,weekly) is distinct from row(s.starts,s.ends,s.level_count,s.xp_per_level,s.daily_bonus,s.weekly_bonus) then raise exception 'Fortschrittsregeln sind geschützt';end if;
 select jsonb_agg(jsonb_build_array(rw.level,rw.kind) order by rw.level) into old_rewards from tp_private.bp_rewards rw where rw.season_id=s.id;
 if old_rewards is distinct from (select jsonb_agg(jsonb_build_array((v->>'level')::integer,v->>'kind') order by (v->>'level')::integer) from jsonb_array_elements(p_payload->'rewards') as x(v)) then raise exception 'Stufen und Kategorien sind geschützt';end if;
 select jsonb_agg(jsonb_build_array(m.period_kind,m.code,m.goal,m.xp,m.metric) order by m.period_kind,m.code) into old_missions from tp_private.bp_missions m where m.season_id=s.id;
 if old_missions is distinct from (select jsonb_agg(jsonb_build_array(v->>'period_kind',v->>'code',(v->>'goal')::integer,(v->>'xp')::integer,v->>'metric') order by v->>'period_kind',v->>'code') from jsonb_array_elements(p_payload->'missions') as x(v)) then raise exception 'Aufgabenregeln sind geschützt';end if;
 end if;
 if p_id is not null and s.published and s.enabled and exists(select 1 from tp_private.bp_seasons x where x.id<>s.id and x.published and x.enabled and x.starts<end_date and x.ends>start_date) then raise exception 'Zeitraum überschneidet sich mit veröffentlichter Season';end if;
 if (select count(distinct (v->>'level')::integer) from jsonb_array_elements(p_payload->'rewards') as x(v))<>levels then raise exception 'Stufen fehlen oder sind doppelt';end if;
 if (select count(distinct (v->>'period_kind',v->>'code')) from jsonb_array_elements(p_payload->'missions') as x(v))<>jsonb_array_length(p_payload->'missions') then raise exception 'Doppelte Aufgaben';end if;
 if p_id is null then
 if (select count(*) from tp_private.bp_seasons)>=24 then raise exception 'Maximal 24 Seasons';end if;
 insert into tp_private.bp_seasons(id,name,starts,ends,published,level_count,xp_per_level,daily_bonus,weekly_bonus) select coalesce(max(id),0)+1,nm,start_date,end_date,false,levels,rate,daily,weekly from tp_private.bp_seasons returning * into s;
 else
 update tp_private.bp_seasons set name=nm,starts=start_date,ends=end_date,level_count=levels,xp_per_level=rate,daily_bonus=daily,weekly_bonus=weekly,revision=revision+1 where id=p_id and revision=p_revision returning * into s;
 if not found then raise exception 'Battle Pass wurde geändert. Bitte neu laden.';end if;
 if not structure_locked then
 delete from tp_private.bp_rewards where season_id=s.id and level>levels;
 delete from tp_private.bp_missions where season_id=s.id and not exists(select 1 from jsonb_array_elements(p_payload->'missions') as x(v) where v->>'period_kind'=bp_missions.period_kind and v->>'code'=bp_missions.code);
 end if;
 end if;
 for r in select value from jsonb_array_elements(p_payload->'rewards') loop
 if (r->>'level')::integer is null or (r->>'level')::integer not between 1 and levels or length(trim(r->>'name')) not between 1 and 80 or r->>'name' is null or r->>'rarity' is null or r->>'rarity' not in ('common','rare','epic','legendary') or tp_private.bp_slot(r->>'kind') is null then raise exception 'Ungültige Belohnung';end if;
 img:=r->>'art';
 if img is not null and img is distinct from ('./icons/bp-winter-'||(r->>'level')||'.svg') then
 if length(img)>220000 or img !~ '^data:image/webp;base64,[A-Za-z0-9+/]+={0,2}$' then raise exception 'Ungültige Grafik';end if;
 raw:=decode(split_part(img,',',2),'base64');if octet_length(raw)<24 or substring(raw from 1 for 4)<>convert_to('RIFF','UTF8') or substring(raw from 9 for 4)<>convert_to('WEBP','UTF8') then raise exception 'Ungültiges WebP-Bild';end if;
 end if;
 insert into tp_private.bp_rewards(season_id,level,name,kind,rarity,glyph,art) values(s.id,(r->>'level')::integer,trim(r->>'name'),r->>'kind',r->>'rarity','★',img) on conflict(season_id,level) do update set name=excluded.name,kind=excluded.kind,rarity=excluded.rarity,art=excluded.art;
 end loop;
 for r in select value from jsonb_array_elements(p_payload->'missions') loop
 insert into tp_private.bp_missions(season_id,period_kind,code,label,goal,xp,metric) values(s.id,r->>'period_kind',r->>'code',r->>'label',(r->>'goal')::integer,(r->>'xp')::integer,r->>'metric') on conflict(season_id,period_kind,code) do update set label=excluded.label,goal=excluded.goal,xp=excluded.xp,metric=excluded.metric;
 end loop;
 return to_jsonb(s);
end $function$;
CREATE OR REPLACE FUNCTION public.tp_bp_equip(p_season integer, p_level integer, p_equip boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); target_slot text; points bigint;
begin
 if u is null or not tp_private.enterprise_member() then raise exception 'Access denied';end if;
 if p_equip is null then raise exception 'Invalid action';end if;
 perform pg_advisory_xact_lock_shared(hashtextextended('tp_bp_admin',0));
 select tp_private.bp_slot(r.kind) into target_slot from tp_private.bp_rewards r join tp_private.bp_seasons s on s.id=r.season_id and s.published where r.season_id=p_season and r.level=p_level;
 if target_slot is null then raise exception 'Invalid reward';end if;
 perform pg_advisory_xact_lock(hashtextextended('tp_bp_equip:'||u::text,0));
 select coalesce(sum(xp),0) into points from tp_private.bp_claims where owner_id=u and season_id=p_season;
 if points<p_level*(select xp_per_level from tp_private.bp_seasons where id=p_season) then raise exception 'Belohnung noch gesperrt';end if;
 if p_equip then
 insert into tp_private.bp_equipped(owner_id,slot,season_id,level) values(u,target_slot,p_season,p_level)
 on conflict(owner_id,slot) do update set season_id=excluded.season_id,level=excluded.level;
 else delete from tp_private.bp_equipped where owner_id=u and slot=target_slot and season_id=p_season and level=p_level;
 end if;
 return public.tp_bp_inventory();
end $function$;
