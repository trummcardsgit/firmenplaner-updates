-- Recurring tickets: private templates, owner-only RPC, calendar-anchored dates.
create table tp_private.recurring_tickets (
 id bigint generated always as identity primary key,
 creator_id uuid not null references public.tp_members(user_id),
 company_id uuid not null references public.tp_companies(id) on delete restrict,
 title text not null check(length(trim(title)) between 1 and 200),
 description text not null check(length(trim(description)) between 1 and 20000),
 priority text not null check(priority in ('low','normal','high','urgent')),
 cycle text not null check(cycle in ('daily','weekly','monthly','quarterly','yearly')),
 anchor_date date not null,
 next_index integer not null default 1 check(next_index>0),
 next_date date not null,
 active boolean not null default true
);
alter table tp_private.recurring_tickets enable row level security;
revoke all on tp_private.recurring_tickets from public, anon, authenticated;
alter table public.tp_tickets add column recurring_series_id bigint references tp_private.recurring_tickets(id) on delete restrict, add column recurring_occurrence date;
alter table public.tp_tickets add constraint tp_ticket_recurring_pair check ((recurring_series_id is null)=(recurring_occurrence is null));
create unique index tp_recurring_ticket_occurrence_unique on public.tp_tickets(recurring_series_id,recurring_occurrence) where recurring_series_id is not null;
create index tp_recurring_due on tp_private.recurring_tickets(next_date) where active;
create function tp_private.recurring_date(p_anchor date,p_cycle text,p_index integer) returns date language sql immutable set search_path='' as $$
 select case p_cycle when 'daily' then p_anchor+p_index when 'weekly' then p_anchor+7*p_index when 'monthly' then (p_anchor+make_interval(months=>p_index))::date when 'quarterly' then (p_anchor+make_interval(months=>3*p_index))::date when 'yearly' then (p_anchor+make_interval(years=>p_index))::date end
$$;
revoke all on function tp_private.recurring_date(date,text,integer) from public,anon,authenticated;
create function tp_private.insert_recurring_ticket(p_series bigint,p_date date) returns bigint language plpgsql set search_path='' as $$
declare s tp_private.recurring_tickets%rowtype; t bigint; e bigint;
begin
 select * into strict s from tp_private.recurring_tickets where id=p_series and active;
 if not exists(select 1 from public.tp_members where user_id=s.creator_id and active) then raise exception 'Inactive creator'; end if;
 insert into public.tp_tickets(creator_id,company_id,title,description,priority,status,assignee_id,recurring_series_id,recurring_occurrence)
 values(s.creator_id,s.company_id,s.title,s.description,s.priority,'accepted',s.creator_id,s.id,p_date)
 on conflict (recurring_series_id,recurring_occurrence) where recurring_series_id is not null do nothing returning id into t;
 if t is null then select id into t from public.tp_tickets where recurring_series_id=s.id and recurring_occurrence=p_date; return t; end if;
 insert into public.tp_ticket_candidates(ticket_id,user_id,response,responded_at) values(t,s.creator_id,'accepted',now());
 insert into public.tp_ticket_events(ticket_id,actor_id,kind,message) values(t,s.creator_id,'created','Wiederkehrendes Ticket') returning id into e;
 insert into public.tp_ticket_events(ticket_id,actor_id,kind,message) values(t,s.creator_id,'accepted','Automatisch dem Ersteller zugewiesen');
 insert into public.tp_ticket_notifications(ticket_id,recipient_id,event_id,message) values(t,s.creator_id,e,'Wiederkehrendes Ticket #'||t||' wurde dir zugewiesen.');
 return t;
end $$;
revoke all on function tp_private.insert_recurring_ticket(bigint,date) from public,anon,authenticated;
create function public.tp_create_recurring_ticket(p_company uuid,p_title text,p_description text,p_priority text,p_cycle text) returns bigint language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); d date:=(now() at time zone 'Europe/Vienna')::date; s bigint;
begin
 if u is null or not tp_private.enterprise_member() then raise exception 'Access denied'; end if;
 if not exists(select 1 from public.tp_companies where id=p_company) then raise exception 'Invalid company'; end if;
 if p_cycle is null or p_cycle not in ('daily','weekly','monthly','quarterly','yearly') then raise exception 'Invalid cycle'; end if;
 perform pg_advisory_xact_lock(hashtextextended('recurring:'||u::text,0));
 if (select count(*) from tp_private.recurring_tickets where creator_id=u and active)>=100 then raise exception 'Maximal 100 aktive Wiederholungen'; end if;
 insert into tp_private.recurring_tickets(creator_id,company_id,title,description,priority,cycle,anchor_date,next_date) values(u,p_company,trim(p_title),trim(p_description),p_priority,p_cycle,d,tp_private.recurring_date(d,p_cycle,1)) returning id into s;
 return tp_private.insert_recurring_ticket(s,d);
end $$;
revoke all on function public.tp_create_recurring_ticket(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.tp_create_recurring_ticket(uuid,text,text,text,text) to authenticated;
create function public.tp_stop_recurring_ticket(p_ticket bigint) returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); s bigint;
begin
 if u is null or not tp_private.enterprise_member() then raise exception 'Access denied'; end if;
 select recurring_series_id into s from public.tp_tickets where id=p_ticket and creator_id=u;
 if s is null then raise exception 'Not allowed'; end if;
 update tp_private.recurring_tickets set active=false where id=s and creator_id=u;
end $$;
revoke all on function public.tp_stop_recurring_ticket(bigint) from public,anon,authenticated;
grant execute on function public.tp_stop_recurring_ticket(bigint) to authenticated;
create function tp_private.run_recurring_tickets() returns integer language plpgsql set search_path='' as $$
declare s tp_private.recurring_tickets%rowtype; d date:=(now() at time zone 'Europe/Vienna')::date; idx integer; nxt date; n integer:=0;
begin
 for s in select r.* from tp_private.recurring_tickets r where r.active and r.next_date<=d and exists(select 1 from public.tp_members m where m.user_id=r.creator_id and m.active) order by r.next_date,r.id limit 100 for update of r skip locked loop
  perform tp_private.insert_recurring_ticket(s.id,s.next_date);
  idx:=s.next_index+1; nxt:=tp_private.recurring_date(s.anchor_date,s.cycle,idx);
  -- If downtime caused missed cycles, create one ticket and resume the original calendar without a backlog flood.
  while nxt<=d loop idx:=idx+1; nxt:=tp_private.recurring_date(s.anchor_date,s.cycle,idx); end loop;
  update tp_private.recurring_tickets set next_index=idx,next_date=nxt where id=s.id;
  n:=n+1;
 end loop;
 return n;
end $$;
revoke all on function tp_private.run_recurring_tickets() from public,anon,authenticated;
select cron.schedule('rhtflow-recurring-tickets','*/15 * * * *','select tp_private.run_recurring_tickets()');
