begin;
create table tp_private.ticket_achievements(
 code text primary key, title text not null, rarity text not null check(rarity in ('Bronze','Silber','Gold','Platin')), target integer not null check(target>0), xp integer not null check(xp>0), metric text not null, description text not null, glyph text not null, sort_order integer not null unique
);
create table tp_private.ticket_achievement_awards(
 owner_id uuid not null references public.tp_members(user_id),code text not null references tp_private.ticket_achievements(code),awarded_at timestamptz not null default now(),primary key(owner_id,code)
);
alter table tp_private.ticket_achievements enable row level security;
alter table tp_private.ticket_achievement_awards enable row level security;
revoke all on tp_private.ticket_achievements,tp_private.ticket_achievement_awards from public,anon,authenticated;
insert into tp_private.ticket_achievements values
('closed_5','Kleinvieh macht auch Mist','Bronze',5,75,'closed','5 Tickets abschließen','✓',1),
('closed_25','Ticket-Tornado','Silber',25,250,'closed','25 Tickets abschließen','↻',2),
('closed_75','Stapelverkleinerer','Gold',75,750,'closed','75 Tickets abschließen','▤',3),
('closed_150','Support-Maschine','Gold',150,1250,'closed','150 Tickets abschließen','⚙',4),
('closed_250','Endgegner der Warteschlange','Platin',250,2000,'closed','250 Tickets abschließen','♜',5),
('closed_500','Ticket-Imperator','Platin',500,3500,'closed','500 Tickets abschließen','♛',6),
('closed_1000','Ich bin das Ticketsystem','Platin',1000,5000,'closed','1.000 Tickets abschließen','★',7),
('urgent_1','Feuerwehr','Bronze',1,100,'urgent','1 dringendes Ticket abschließen','!',8),
('high_10','Alarmstufe Rot','Silber',10,250,'high','10 Tickets mit hoher Priorität abschließen','⚡',9),
('low_10','Kleinvieh-Spezialist','Silber',10,150,'low','10 Tickets mit niedriger Priorität abschließen','◇',10),
('company_5','Firmen-Tournee','Silber',5,250,'companies','Tickets für 5 unterschiedliche Firmen abschließen','⌂',11),
('comment_10','Roman-Autor','Bronze',10,100,'comments','10 verschiedene Tickets kommentieren','✎',12),
('comment_50','Der Ticket-Poet','Gold',50,500,'comments','50 verschiedene Tickets kommentieren','❝',13),
('edit_5','Rechtschreibpolizei','Silber',5,150,'edits','Beschreibungen von 5 verschiedenen Tickets bearbeiten','✎',14),
('accept_20','Her damit!','Silber',20,200,'accepted','20 verschiedene Tickets annehmen','➜',15),
('resolution_15','Fall abgeschlossen','Silber',15,200,'resolved','15 Tickets mit dokumentierter Lösung abschließen','☑',16),
('timed_10','Dienst nach Vorschrift','Silber',10,200,'timed','10 abgeschlossene Tickets mit beendeter Zeiterfassung','◷',17),
('day_3','Triple Kill','Silber',3,150,'day_max','3 eigene Tickets am selben Kalendertag abschließen','Ⅲ',18),
('days_15','Steter Tropfen','Gold',15,400,'days','An 15 verschiedenen Tagen Tickets abschließen','☀',19),
('people_5','Everybody’s Darling','Gold',5,300,'creators','Tickets von 5 verschiedenen anderen Kollegen abschließen','♥',20);
create function public.tp_sync_ticket_achievements() returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); p public.tp_game_profiles%rowtype; totals jsonb; gain integer:=0; lv integer; xp integer; cap integer; req integer; newly jsonb; result jsonb;
begin
 if u is null or not tp_private.enterprise_member() then raise exception 'Access denied';end if;
 -- Serialize with existing career XP updates, not with client-supplied values.
 insert into public.tp_game_profiles(owner_id) values(u) on conflict do nothing;
 select * into p from public.tp_game_profiles where owner_id=u for update;
 with closed as materialized(select id,company_id,creator_id,priority,resolution from public.tp_tickets where assignee_id=u and status='closed'),
 days as (select (e.created_at at time zone 'Europe/Vienna')::date d,count(distinct e.ticket_id) n from public.tp_ticket_events e join closed c on c.id=e.ticket_id where e.kind='closed' group by 1)
 select jsonb_build_object(
 'closed',(select count(*) from closed),
 'urgent',(select count(*) from closed where priority='urgent'),
 'high',(select count(*) from closed where priority='high'),
 'low',(select count(*) from closed where priority='low'),
 'companies',(select count(distinct company_id) from closed),
 'comments',(select count(distinct ticket_id) from public.tp_ticket_events where actor_id=u and kind='comment'),
 'edits',(select count(distinct ticket_id) from public.tp_ticket_events where actor_id=u and kind='description_edited'),
 'accepted',(select count(distinct ticket_id) from public.tp_ticket_events where actor_id=u and kind='accepted'),
 'resolved',(select count(*) from closed where length(trim(coalesce(resolution,'')))>0),
 'timed',(select count(distinct c.id) from closed c join public.tp_ticket_time_sessions t on t.ticket_id=c.id where t.owner_id=u and t.ended_at is not null and t.ended_at>t.started_at),
 'day_max',(select coalesce(max(n),0) from days),'days',(select count(*) from days),
 'creators',(select count(distinct creator_id) from closed where creator_id<>u)) into totals;
 with awarded as (
 insert into tp_private.ticket_achievement_awards(owner_id,code)
 select u,d.code from tp_private.ticket_achievements d where coalesce((totals->>d.metric)::bigint,0)>=d.target
 on conflict do nothing returning code
 )
 select coalesce(sum(d.xp),0)::integer,coalesce(jsonb_agg(d.code order by d.sort_order),'[]'::jsonb) into gain,newly from awarded a join tp_private.ticket_achievements d on d.code=a.code;
 if gain>0 then
 lv:=p.level;xp:=p.xp_in_level+gain;cap:=case when p.stage='master' then 1000 else 55 end;
 while lv<cap loop
 req:=case when p.stage='master' then 250+5*(lv-1) else 150+12*(lv-1) end;
 exit when xp<req;xp:=xp-req;lv:=lv+1;
 end loop;
 if lv=cap then xp:=0;end if;
 update public.tp_game_profiles set level=lv,xp_in_level=xp,total_xp=total_xp+gain,updated_at=now() where owner_id=u returning * into p;
 end if;
 select jsonb_agg(jsonb_build_object('code',d.code,'title',d.title,'rarity',d.rarity,'target',d.target,'xp',d.xp,'description',d.description,'glyph',d.glyph,'progress',least(d.target,coalesce((totals->>d.metric)::bigint,0)),'awarded_at',a.awarded_at) order by d.sort_order) into result from tp_private.ticket_achievements d left join tp_private.ticket_achievement_awards a on a.code=d.code and a.owner_id=u;
 return jsonb_build_object('items',coalesce(result,'[]'::jsonb),'new',newly,'xp',gain,'profile',to_jsonb(p));
end $$;
revoke all on function public.tp_sync_ticket_achievements() from public,anon,authenticated;
grant execute on function public.tp_sync_ticket_achievements() to authenticated;
notify pgrst,'reload schema';
commit;
