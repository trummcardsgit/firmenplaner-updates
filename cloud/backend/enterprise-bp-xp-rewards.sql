-- Private delivery ledger; XP is credited atomically in the existing claims ledger.
create table tp_private.bp_xp_rewards (
 id uuid primary key,
 recipient_id uuid not null references public.tp_members(user_id) on delete cascade,
 granted_by uuid not null,
 season_id integer not null,
 season_name text not null,
 xp integer not null check (xp > 0),
 message text not null check (length(message) <= 1000),
 granted_at timestamptz not null default now(),
 acknowledged_at timestamptz
);
alter table tp_private.bp_xp_rewards enable row level security;
revoke all on tp_private.bp_xp_rewards from public, anon, authenticated;
create index bp_xp_rewards_pending on tp_private.bp_xp_rewards(recipient_id, granted_at, id) where acknowledged_at is null;

-- The existing season total (unlike other consumers of bp_claims) used int4.
-- Preserve the installed sync, including TEST's daily rotation and season selection.
do $$
declare src text:=pg_get_functiondef('public.tp_sync_battlepass()'::regprocedure);
begin
 if position('points integer; result jsonb;' in src) = 0 or position('coalesce(sum(c.xp),0)::integer into points' in src) = 0 then
  raise exception 'Unexpected Battle Pass sync definition; review cumulative XP type';
 end if;
 execute replace(replace(src,'points integer; result jsonb;','points bigint; result jsonb;'),'coalesce(sum(c.xp),0)::integer into points','coalesce(sum(c.xp),0) into points');
end $$;

create function public.tp_admin_grant_bp_xp(p_request uuid,p_recipient uuid,p_season integer,p_xp integer,p_message text)
returns integer language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); day date:=(now() at time zone 'Europe/Vienna')::date;
 s tp_private.bp_seasons%rowtype; prior tp_private.bp_xp_rewards%rowtype;
 msg text:=btrim(coalesce(p_message,''));
begin
 if u is null or not tp_private.enterprise_admin() then raise exception 'Kein Admin-Zugriff' using errcode='42501';end if;
 if p_request is null or p_recipient is null or p_season is null or p_xp is null or p_xp<1 or length(msg)>1000 then
  raise exception 'Bitte gültige XP und eine Nachricht mit maximal 1000 Zeichen eingeben' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('tp_bp_reward:'||p_request::text,0));
 select * into prior from tp_private.bp_xp_rewards where id=p_request;
 if found then
  if (prior.granted_by,prior.recipient_id,prior.season_id,prior.xp,prior.message) is distinct from (u,p_recipient,p_season,p_xp,msg) then
   raise exception 'Diese Vergabe-ID gehört zu einer anderen Vergabe' using errcode='22023';
  end if;
  return prior.xp;
 end if;
 perform 1 from public.tp_members where user_id=p_recipient and active for share;
 if not found then raise exception 'Empfänger ist nicht aktiv' using errcode='22023';end if;
 perform pg_advisory_xact_lock_shared(hashtextextended('tp_bp_admin',0));
 select * into s from tp_private.bp_seasons where published and enabled and starts<=day and ends>day order by starts desc,id desc limit 1;
 if not found or p_season<>s.id then raise exception 'Der aktive Battle Pass hat sich geändert. Bitte Seite neu laden.' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('tp_bp:'||p_recipient::text||':'||s.id::text,0));
 -- This code is longer than mission-code limits and never participates in daily/weekly bonuses.
 insert into tp_private.bp_claims(season_id,owner_id,period_kind,period_start,code,xp)
 values(s.id,p_recipient,'season',s.starts,'admin_reward_'||p_request::text,p_xp);
 insert into tp_private.bp_xp_rewards(id,recipient_id,granted_by,season_id,season_name,xp,message)
 values(p_request,p_recipient,u,s.id,s.name,p_xp,msg);
 return p_xp;
end $$;

create function public.tp_pending_bp_xp_rewards()
returns table(id uuid,xp integer,message text,season_name text)
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or not tp_private.enterprise_member() then raise exception 'Kein Zugriff' using errcode='42501';end if;
 return query select r.id,r.xp,r.message,r.season_name from tp_private.bp_xp_rewards r
 where r.recipient_id=u and r.acknowledged_at is null order by r.granted_at,r.id limit 25;
end $$;

create function public.tp_ack_bp_xp_reward(p_reward uuid)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or not tp_private.enterprise_member() then raise exception 'Kein Zugriff' using errcode='42501';end if;
 update tp_private.bp_xp_rewards set acknowledged_at=now() where id=p_reward and recipient_id=u and acknowledged_at is null;
end $$;

revoke all on function public.tp_admin_grant_bp_xp(uuid,uuid,integer,integer,text),public.tp_pending_bp_xp_rewards(),public.tp_ack_bp_xp_reward(uuid) from public, anon, authenticated;
grant execute on function public.tp_admin_grant_bp_xp(uuid,uuid,integer,integer,text),public.tp_pending_bp_xp_rewards(),public.tp_ack_bp_xp_reward(uuid) to authenticated;

alter table tp_private.bp_xp_rewards add column icon text
 check (icon is null or (length(icon) between 35 and 75000 and icon ~ '^data:image/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$'));

-- Preserve the existing grant API for old app versions. Add the icon to the same transaction.
create function public.tp_admin_grant_bp_xp_v2(p_request uuid,p_recipient uuid,p_season integer,p_xp integer,p_message text,p_icon text)
returns integer language plpgsql security definer set search_path='' as $$
declare already_granted boolean; points integer;
begin
 if auth.uid() is null or not tp_private.enterprise_admin() then raise exception 'Kein Admin-Zugriff' using errcode='42501';end if;
 if p_request is null then raise exception 'Ungültige Vergabe-ID' using errcode='22023';end if;
 if p_icon is not null and (length(p_icon) not between 35 and 75000 or p_icon !~ '^data:image/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$') then
  raise exception 'Ungültiges Reward-Icon' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('tp_bp_reward:'||p_request::text,0));
 select exists(select 1 from tp_private.bp_xp_rewards where id=p_request) into already_granted;
 points:=public.tp_admin_grant_bp_xp(p_request,p_recipient,p_season,p_xp,p_message);
 if already_granted then
  if (select icon from tp_private.bp_xp_rewards where id=p_request) is distinct from p_icon then
   raise exception 'Diese Vergabe-ID gehört zu einer anderen Vergabe' using errcode='22023';
  end if;
 else
  update tp_private.bp_xp_rewards set icon=p_icon where id=p_request;
 end if;
 return points;
end $$;

create function public.tp_pending_bp_xp_rewards_v2()
returns table(id uuid,xp integer,message text,season_name text,icon text)
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or not tp_private.enterprise_member() then raise exception 'Kein Zugriff' using errcode='42501';end if;
 return query select r.id,r.xp,r.message,r.season_name,r.icon from tp_private.bp_xp_rewards r
 where r.recipient_id=u and r.acknowledged_at is null order by r.granted_at,r.id limit 10;
end $$;

revoke all on function public.tp_admin_grant_bp_xp_v2(uuid,uuid,integer,integer,text,text),public.tp_pending_bp_xp_rewards_v2() from public,anon,authenticated;
grant execute on function public.tp_admin_grant_bp_xp_v2(uuid,uuid,integer,integer,text,text),public.tp_pending_bp_xp_rewards_v2() to authenticated;

-- Do not notify historical grants; queue only new unacknowledged rewards.
alter table tp_private.bp_xp_rewards add column push_attempted_at timestamptz default now();
alter table tp_private.bp_xp_rewards alter column push_attempted_at drop default;
create index bp_xp_rewards_push_pending on tp_private.bp_xp_rewards(granted_at,id)
 where push_attempted_at is null and acknowledged_at is null;
create function public.tp_claim_bp_xp_reward_push(p_limit integer default 10)
returns table(id uuid,recipient_id uuid)
language sql volatile security definer set search_path='' as $$
 with pending as (
  select r.id from tp_private.bp_xp_rewards r
  join public.tp_members m on m.user_id=r.recipient_id and m.active
  where r.push_attempted_at is null and r.acknowledged_at is null
  order by r.granted_at,r.id
  limit least(greatest(coalesce(p_limit,10),1),10)
  for update of r skip locked
 )
 update tp_private.bp_xp_rewards r set push_attempted_at=clock_timestamp()
 from pending p where p.id=r.id
 returning r.id,r.recipient_id;
$$;
revoke all on function public.tp_claim_bp_xp_reward_push(integer) from public,anon,authenticated;
grant execute on function public.tp_claim_bp_xp_reward_push(integer) to service_role;
