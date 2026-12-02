-- RHTFLOW 2.2.37 TEST: exactly the initial recipient set; preserve in-app history.
begin;
create table tp_private.ticket_initial_recipients(
 ticket_id bigint not null references public.tp_tickets(id) on delete cascade,
 user_id uuid not null references public.tp_members(user_id) on delete cascade,
 primary key(ticket_id,user_id)
);
alter table tp_private.ticket_initial_recipients enable row level security;
revoke all on tp_private.ticket_initial_recipients from public,anon,authenticated;
-- Historical created-event notifications record the original selection, even after reassignment.
insert into tp_private.ticket_initial_recipients(ticket_id,user_id)
 select distinct n.ticket_id,n.recipient_id from public.tp_ticket_notifications n
 join public.tp_ticket_events e on e.id=n.event_id and e.ticket_id=n.ticket_id
 where e.kind='created' and exists(select 1 from public.tp_tickets t where t.id=n.ticket_id and t.recurring_series_id is null) on conflict do nothing;
create function tp_private.record_ticket_push_recipients() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.kind='created' and exists(select 1 from public.tp_tickets t where t.id=new.ticket_id and t.recurring_series_id is null) then
  insert into tp_private.ticket_initial_recipients(ticket_id,user_id)
   select new.ticket_id,c.user_id from public.tp_ticket_candidates c where c.ticket_id=new.ticket_id on conflict do nothing;
 elsif new.kind='accepted' then
  insert into public.tp_ticket_notifications(ticket_id,recipient_id,event_id,message)
   select new.ticket_id,r.user_id,new.id,'Ticket übernommen' from tp_private.ticket_initial_recipients r
   join public.tp_members m on m.user_id=r.user_id and m.active
   where r.ticket_id=new.ticket_id and r.user_id is distinct from new.actor_id
   on conflict(event_id,recipient_id) do nothing;
 end if;
 return new;
end $$;
revoke all on function tp_private.record_ticket_push_recipients() from public,anon,authenticated;
create trigger tp_ticket_initial_push_recipients after insert on public.tp_ticket_events for each row execute function tp_private.record_ticket_push_recipients();
-- The old creator notification is retained in the in-app history, but can overlap with a selected employee.
do $$ declare d text; n text; begin
 select pg_get_functiondef('public.tp_respond_ticket(bigint,boolean)'::regprocedure) into d;
 n:=replace(d,'values(p_ticket,t.creator_id,e,msg);','values(p_ticket,t.creator_id,e,msg) on conflict(event_id,recipient_id) do nothing;');
 if n=d then raise exception 'Unexpected tp_respond_ticket definition';end if;
 execute n;
end $$;
-- One attempt per event/recipient, including concurrent cron dispatches. A failed
-- delivery remains in-app and is not retried automatically (avoids duplicates on
-- partial provider success or an interrupted worker).
alter table public.tp_ticket_notifications add column push_attempted_at timestamptz;
create index tp_ticket_push_attempt_queue on public.tp_ticket_notifications(id) where delivered_at is null and push_attempted_at is null;
create or replace function public.tp_ticket_claim_notifications(p_limit integer default 50) returns setof public.tp_ticket_notifications language sql security definer set search_path='' as $$
 with batch as (
  select n.id from public.tp_ticket_notifications n
  join public.tp_ticket_events e on e.id=n.event_id and e.ticket_id=n.ticket_id
  join tp_private.ticket_initial_recipients r on r.ticket_id=n.ticket_id and r.user_id=n.recipient_id
  join public.tp_members m on m.user_id=n.recipient_id and m.active
  where n.delivered_at is null and n.push_attempted_at is null and (n.lease_until is null or n.lease_until<now())
   and (e.kind='created' or (e.kind='accepted' and n.recipient_id is distinct from e.actor_id))
  order by n.id limit greatest(1,least(p_limit,100)) for update of n skip locked
 )
 update public.tp_ticket_notifications n set push_attempted_at=clock_timestamp(),lease_until=null
 from batch where n.id=batch.id returning n.*
$$;
revoke all on function public.tp_ticket_claim_notifications(integer) from public,anon,authenticated;
grant execute on function public.tp_ticket_claim_notifications(integer) to service_role;
-- Revalidate delivery immediately before the edge function sends. No client-supplied recipient or visible content is trusted.
create function public.tp_ticket_push_details(p_notification bigint) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',t.id,'company',c.name,'title',t.title,'priority',t.priority,
  'kind',e.kind,'actor',a.display_name,'recipient_id',n.recipient_id,'event_id',e.id)
 from public.tp_ticket_notifications n
 join public.tp_ticket_events e on e.id=n.event_id and e.ticket_id=n.ticket_id
 join public.tp_tickets t on t.id=n.ticket_id join public.tp_companies c on c.id=t.company_id
 join tp_private.ticket_initial_recipients r on r.ticket_id=n.ticket_id and r.user_id=n.recipient_id
 join public.tp_members m on m.user_id=n.recipient_id and m.active
 left join public.tp_members a on a.user_id=e.actor_id
 where n.id=p_notification and n.push_attempted_at is not null and n.delivered_at is null
 and (e.kind='created' or (e.kind='accepted' and n.recipient_id is distinct from e.actor_id))
$$;
revoke all on function public.tp_ticket_push_details(bigint) from public,anon,authenticated;
grant execute on function public.tp_ticket_push_details(bigint) to service_role;
notify pgrst,'reload schema';
commit;
