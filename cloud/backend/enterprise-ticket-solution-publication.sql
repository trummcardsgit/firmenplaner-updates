-- Ticket solution publication: no mandatory task link and no duplicate ticket solutions.
begin;
alter table public.tp_solutions add column source_ticket_id bigint references public.tp_tickets(id) on delete set null;
alter table public.tp_solutions add constraint tp_solutions_source_ticket_id_key unique(source_ticket_id);
-- Preserve previously published task solutions and associate only verified ticket links.
update public.tp_solutions s set source_ticket_id=t.id
from public.tp_ticket_task_links l join public.tp_tickets t on t.id=l.ticket_id
where s.source_entry_id=l.entry_id and s.owner_id=l.owner_id and t.assignee_id=l.owner_id and t.status='closed';

-- The ticket provenance is server-controlled. Existing user-editable columns remain editable under their existing RLS.
revoke insert,update on public.tp_solutions from authenticated;
grant insert(id,owner_id,source_entry_id,company_name,problem_title,problem_description,solution_text,created_at,updated_at,work_category),
 update(id,owner_id,source_entry_id,company_name,problem_title,problem_description,solution_text,created_at,updated_at,work_category)
 on public.tp_solutions to authenticated;

create or replace function public.tp_publish_ticket_solution(p_ticket bigint,p_solution text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t public.tp_tickets%rowtype; entry uuid; firm text; body text; sid uuid; u uuid:=auth.uid();
begin
 if u is null or not tp_private.enterprise_member() then raise exception 'Access denied';end if;
 select * into t from public.tp_tickets where id=p_ticket for update;
 if not found or t.status<>'closed' or (t.assignee_id is distinct from u and not tp_private.enterprise_admin()) then
  raise exception 'Nur der Bearbeiter oder ein Administrator kann ein erledigtes Ticket übernehmen.';
 end if;
 select id into sid from public.tp_solutions where source_ticket_id=t.id;
 if found then return jsonb_build_object('id',sid,'created',false);end if;
 select l.entry_id into entry from public.tp_ticket_task_links l
 where l.ticket_id=t.id and l.owner_id=t.assignee_id;
 if entry is not null then
  update public.tp_solutions set source_ticket_id=t.id
  where source_entry_id=entry and owner_id=t.assignee_id and source_ticket_id is null returning id into sid;
  if found then return jsonb_build_object('id',sid,'created',false);end if;
 end if;
 body:=trim(coalesce(p_solution,t.resolution,''));
 if length(body) not between 3 and 20000 then raise exception 'Bitte eine Lösung mit mindestens drei Zeichen und höchstens 20.000 Zeichen eingeben.';end if;
 select name into firm from public.tp_companies where id=t.company_id;
 insert into public.tp_solutions(owner_id,source_entry_id,source_ticket_id,company_name,problem_title,problem_description,solution_text,work_category)
 values(t.assignee_id,entry,t.id,coalesce(firm,''),left(t.title,180),t.description,body,t.work_category)
 on conflict(source_entry_id) do nothing returning id into sid;
 if found then return jsonb_build_object('id',sid,'created',true);end if;
 -- A task solution may have been saved concurrently. Associate it, never overwrite its text.
 update public.tp_solutions set source_ticket_id=t.id
 where source_entry_id=entry and owner_id=t.assignee_id and source_ticket_id is null returning id into sid;
 if found then return jsonb_build_object('id',sid,'created',false);end if;
 -- If a preexisting entry link belongs to someone else, retain independent ticket provenance.
 insert into public.tp_solutions(owner_id,source_ticket_id,company_name,problem_title,problem_description,solution_text,work_category)
 values(t.assignee_id,t.id,coalesce(firm,''),left(t.title,180),t.description,body,t.work_category) returning id into sid;
 return jsonb_build_object('id',sid,'created',true);
end $$;
revoke all on function public.tp_publish_ticket_solution(bigint,text) from public,anon,authenticated;
grant execute on function public.tp_publish_ticket_solution(bigint,text) to authenticated,service_role;
-- Preserve the older app signature for clients still updating.
create or replace function public.tp_publish_ticket_solution(p_ticket bigint)
returns void language plpgsql security invoker set search_path='' as $$
begin perform public.tp_publish_ticket_solution(p_ticket,null::text);end $$;
revoke all on function public.tp_publish_ticket_solution(bigint) from public,anon,authenticated;
grant execute on function public.tp_publish_ticket_solution(bigint) to authenticated,service_role;
notify pgrst,'reload schema';
commit;
