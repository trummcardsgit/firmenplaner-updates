-- Production release: independent activation, safe editing, retain scheduled countdown.
-- No changes to existing season content, publication flags, claims or equipment.
-- Independent runtime activation for existing Battle Pass seasons.
-- Published rewards remain immutable, including when paused.
alter table tp_private.bp_seasons add column if not exists enabled boolean not null default true;
alter table tp_private.bp_seasons add column if not exists pause_ranges tstzmultirange not null default '{}'::tstzmultirange;
CREATE OR REPLACE FUNCTION tp_private.bp_challenges(p_owner uuid, p_season integer, p_now timestamp with time zone)
 RETURNS TABLE(period_kind text, period_start date, period_end date, code text, label text, goal integer, xp integer, progress integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with s as (select * from tp_private.bp_seasons where id=p_season),
 days as (select g::date d from s cross join lateral generate_series(s.starts::timestamp,least(s.ends-1,(p_now at time zone 'Europe/Vienna')::date)::timestamp,interval '1 day') g),
 periods as (
 select 'daily'::text k,d a,d+1 b from days
 union all select distinct 'weekly',greatest(s.starts,date_trunc('week',d)::date),least(s.ends,date_trunc('week',d)::date+7) from days cross join s
 union all select 'season',starts,ends from s where starts<=(p_now at time zone 'Europe/Vienna')::date
 ),
 defs(k,code,label,goal,xp,metric) as (select period_kind,code,label,goal,xp,metric from tp_private.bp_missions where season_id=p_season),
 activity as materialized (
 select e.kind::text kind,'t:'||e.ticket_id::text item,e.created_at ts,(e.created_at at time zone 'Europe/Vienna')::date d
 from public.tp_ticket_events e cross join s where e.actor_id=p_owner and e.kind in ('comment','accepted','closed','description_edited') and e.created_at >= (s.starts::timestamp at time zone 'Europe/Vienna') and e.created_at < (s.ends::timestamp at time zone 'Europe/Vienna') and e.created_at<=p_now and not (s.pause_ranges @> e.created_at)
 union all
 select 'task','a:'||e.entry_id::text,e.awarded_at,(e.awarded_at at time zone 'Europe/Vienna')::date
 from public.tp_game_xp_events e cross join s where e.owner_id=p_owner and e.awarded_at >= (s.starts::timestamp at time zone 'Europe/Vienna') and e.awarded_at < (s.ends::timestamp at time zone 'Europe/Vienna') and e.awarded_at<=p_now and not (s.pause_ranges @> e.awarded_at)
 )
 select p.k,p.a,p.b,f.code,f.label,f.goal,f.xp,
 (select case when f.metric='days' then count(distinct x.d) else count(distinct x.item) end::integer from activity x where x.d>=p.a and x.d<p.b and (f.metric='days' or (f.metric='action' and x.kind in ('accepted','closed','description_edited')) or x.kind=f.metric))
 from periods p join defs f on f.k=p.k;
$function$;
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
 if p_action in ('test_unlock','test_reset') then raise exception 'Nur TEST';end if;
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
CREATE OR REPLACE FUNCTION public.tp_sync_battlepass()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); s tp_private.bp_seasons%rowtype; stamp timestamptz:=now(); d date:=(stamp at time zone 'Europe/Vienna')::date; points integer; result jsonb;
begin
 if u is null or not tp_private.enterprise_member() then raise exception 'Access denied';end if;
 perform pg_advisory_xact_lock_shared(hashtextextended('tp_bp_admin',0));
 for s in select * from tp_private.bp_seasons where published and enabled and starts<=d order by id loop
 perform pg_advisory_xact_lock(hashtextextended('tp_bp:'||u::text||':'||s.id::text,0));
 insert into tp_private.bp_claims(season_id,owner_id,period_kind,period_start,code,xp)
 select s.id,u,c.period_kind,c.period_start,c.code,c.xp from tp_private.bp_challenges(u,s.id,stamp) c where c.progress>=c.goal on conflict do nothing;
 insert into tp_private.bp_claims(season_id,owner_id,period_kind,period_start,code,xp)
 select s.id,u,c.period_kind,c.period_start,'bonus',case c.period_kind when 'daily' then s.daily_bonus else s.weekly_bonus end
 from tp_private.bp_claims c where c.season_id=s.id and c.owner_id=u and c.period_kind in ('daily','weekly') and c.code<>'bonus' and exists(select 1 from tp_private.bp_missions m where m.season_id=s.id and m.period_kind=c.period_kind and m.code=c.code) and (case c.period_kind when 'daily' then s.daily_bonus else s.weekly_bonus end)>0 group by c.period_kind,c.period_start having count(*)=(select count(*) from tp_private.bp_missions m where m.season_id=s.id and m.period_kind=c.period_kind) on conflict do nothing;
 end loop;
 select * into s from tp_private.bp_seasons where published and enabled and starts<=d and ends>d order by starts desc,id desc limit 1;
 if not found then
 select * into s from tp_private.bp_seasons where published and enabled and starts>d order by starts,id limit 1;
 if not found then return jsonb_build_object('available',false);end if;
 return jsonb_build_object('available',false,'pending',true,'season_id',s.id,'name',s.name,'starts',s.starts,'starts_at',s.starts::timestamp at time zone 'Europe/Vienna','server_now',stamp,'level_count',s.level_count,'xp_per_level',s.xp_per_level);
 end if;
 select coalesce(sum(c.xp),0)::integer into points from tp_private.bp_claims c where c.season_id=s.id and c.owner_id=u;
 select jsonb_build_object('available',true,'season_id',s.id,'name',s.name,'starts',s.starts,'ends',s.ends,'active',d<s.ends,'days_left',greatest(s.ends-d,0),'xp',points,'level_count',s.level_count,'xp_per_level',s.xp_per_level,'daily_bonus',s.daily_bonus,'weekly_bonus',s.weekly_bonus,'level',least(s.level_count,points/s.xp_per_level),
 'challenges',coalesce((select jsonb_agg(jsonb_build_object('period',c.period_kind,'code',c.code,'label',c.label,'goal',c.goal,'xp',c.xp,'progress',case when a.code is not null then greatest(c.goal,c.progress) else c.progress end,'earned',a.code is not null) order by case c.period_kind when 'daily' then 1 when 'weekly' then 2 else 3 end,c.code) from tp_private.bp_challenges(u,s.id,stamp) c left join tp_private.bp_claims a on a.season_id=s.id and a.owner_id=u and a.period_kind=c.period_kind and a.period_start=c.period_start and a.code=c.code where c.period_kind='season' or (d<s.ends and d>=c.period_start and d<c.period_end)),'[]'::jsonb),
 'archive',(select coalesce(jsonb_agg(jsonb_build_object('id',h.id,'name',h.name,'level',least(h.level_count,coalesce((select sum(c.xp) from tp_private.bp_claims c where c.season_id=h.id and c.owner_id=u),0)/h.xp_per_level),'level_count',h.level_count) order by h.starts desc),'[]'::jsonb) from tp_private.bp_seasons h where h.published and (h.ends<=d or not h.enabled) and h.id<>s.id),'rewards',(select jsonb_agg(jsonb_build_object('season_id',r.season_id,'art',r.art,'level',r.level,'name',r.name,'kind',r.kind,'rarity',r.rarity,'glyph',r.glyph,'unlocked',r.level<=least(s.level_count,points/s.xp_per_level)) order by r.level) from tp_private.bp_rewards r where r.season_id=s.id)) into result;
 return result;
end $function$;
