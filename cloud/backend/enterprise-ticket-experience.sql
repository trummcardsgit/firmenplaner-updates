-- RHTFLOW 2.2.33 ticket editor, comment whitespace and personal sorting.
begin;
alter table public.tp_ticket_filter_preferences add column sort_filter text not null default 'newest'
 check(sort_filter in ('newest','oldest','priority-high','priority-low'));
-- Retain all original text, while preserving the original permission and length checks.
CREATE OR REPLACE FUNCTION public.tp_ticket_comment(p_ticket bigint, p_message text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); t public.tp_tickets%rowtype; e bigint;
begin
 if not tp_private.enterprise_member() then raise exception 'Access denied'; end if;
 select * into t from public.tp_tickets where id=p_ticket;
 if not found or not (t.creator_id=u or coalesce(t.assignee_id=u,false) or tp_private.enterprise_admin() or exists(select 1 from public.tp_ticket_candidates where ticket_id=p_ticket and user_id=u and response='pending')) then raise exception 'Not allowed'; end if;
 if p_message is null or char_length(p_message) not between 1 and 10000 or p_message !~ '[^[:space:]]' then raise exception 'Invalid comment'; end if;
 insert into public.tp_ticket_events(ticket_id,actor_id,kind,message) values(p_ticket,u,'comment',p_message) returning id into e;
 insert into public.tp_ticket_notifications(ticket_id,recipient_id,event_id,message)
 select p_ticket,v,e,'Neuer Kommentar zu Ticket #'||p_ticket from (select t.creator_id v union select t.assignee_id union select user_id from public.tp_ticket_candidates where ticket_id=p_ticket and response='pending') r where v is not null and v<>u;
end $function$;
revoke all on function public.tp_ticket_comment(bigint,text) from public,anon,authenticated;
grant execute on function public.tp_ticket_comment(bigint,text) to authenticated,service_role;

-- Bring the existing repository's push-test rate limit to the TEST deployment.
-- Atomic per-user claim used by the Edge Function to rate-limit test notifications.
create table if not exists public.tp_push_test_limits (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 last_test_at timestamptz not null
);
alter table public.tp_push_test_limits enable row level security;
revoke all on public.tp_push_test_limits from public,anon,authenticated;
grant select,insert,update,delete on public.tp_push_test_limits to service_role;
create or replace function public.tp_claim_push_test(p_owner uuid)
returns boolean language plpgsql security invoker set search_path=''
as $$
begin
 if p_owner is null then return false; end if;
 insert into public.tp_push_test_limits as limits(owner_id,last_test_at)
 values(p_owner,now())
 on conflict(owner_id) do update set last_test_at=excluded.last_test_at
 where limits.last_test_at<=excluded.last_test_at-interval '1 minute';
 return found;
end;
$$;
revoke all on function public.tp_claim_push_test(uuid) from public,anon,authenticated;
grant execute on function public.tp_claim_push_test(uuid) to service_role;
notify pgrst,'reload schema';
commit;
