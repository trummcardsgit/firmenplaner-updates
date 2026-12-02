-- RHTFLOW 2.2.29: required work category for tickets/tasks, inherited solution category.
-- Existing entries cannot be classified reliably, so backfill Sonstiges. Notes remain uncategorized.
begin;
alter table public.tp_entries add column work_category text;
alter table public.tp_tickets add column work_category text;
alter table public.tp_solutions add column work_category text;
alter table tp_private.recurring_tickets add column work_category text;
update public.tp_entries set work_category='Sonstiges' where kind='task';
update public.tp_tickets set work_category='Sonstiges';
update tp_private.recurring_tickets set work_category='Sonstiges';
update public.tp_solutions s set work_category=coalesce((select e.work_category from public.tp_entries e where e.id=s.source_entry_id),'Sonstiges');
alter table public.tp_entries add constraint tp_entries_work_category_valid check(
 (kind='task' and work_category is not null and work_category in ('Softline','IT','Sonstiges'))
 or (kind='note' and work_category is null));
alter table public.tp_tickets alter column work_category set not null, add constraint tp_tickets_work_category_valid check(work_category in ('Softline','IT','Sonstiges'));
alter table tp_private.recurring_tickets alter column work_category set not null, add constraint tp_recurring_work_category_valid check(work_category in ('Softline','IT','Sonstiges'));
alter table public.tp_solutions alter column work_category set not null, add constraint tp_solutions_work_category_valid check(work_category in ('Softline','IT','Sonstiges'));
create index tp_solutions_work_category_idx on public.tp_solutions(work_category);

CREATE OR REPLACE FUNCTION public.tp_complete_task(p_entry_id uuid, p_solution text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  e public.tp_entries%rowtype;
  company text;
  solution_id uuid;
begin
  if auth.uid() is null then raise exception 'Bitte anmelden'; end if;
  if p_solution is null or char_length(trim(p_solution)) < 3 or char_length(p_solution) > 20000 then
    raise exception 'Bitte eine Problemlösung mit mindestens drei Zeichen eintragen';
  end if;
  select * into e from public.tp_entries
   where id=p_entry_id and owner_id=(select auth.uid()) and kind='task'
   for update;
  if not found then raise exception 'Aufgabe nicht gefunden'; end if;
  select c.name into company from public.tp_companies c
    where c.id=e.company_id;
  insert into public.tp_solutions(
    owner_id,source_entry_id,company_name,problem_title,problem_description,solution_text,work_category
  ) values(
    e.owner_id,e.id,coalesce(company,''),e.title,e.description,trim(p_solution),e.work_category
  )
  on conflict (source_entry_id) do update set
    company_name=excluded.company_name,
    problem_title=excluded.problem_title,
    problem_description=excluded.problem_description,
    solution_text=excluded.solution_text,
    work_category=excluded.work_category,
    updated_at=now()
  returning id into solution_id;
  update public.tp_entries set status='done',updated_at=now() where id=e.id and owner_id=(select auth.uid());
  return solution_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tp_create_recurring_ticket(p_company uuid, p_title text, p_description text, p_priority text, p_cycle text, p_work_category text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); d date:=(now() at time zone 'Europe/Vienna')::date; s bigint;
begin
 if u is null or not tp_private.enterprise_member() then raise exception 'Access denied'; end if;
 if p_work_category is null or p_work_category not in ('Softline','IT','Sonstiges') then raise exception 'Bitte eine gültige Kategorie auswählen.'; end if;
 if not exists(select 1 from public.tp_companies where id=p_company) then raise exception 'Invalid company'; end if;
 if p_cycle is null or p_cycle not in ('daily','weekly','monthly','quarterly','yearly') then raise exception 'Invalid cycle'; end if;
 perform pg_advisory_xact_lock(hashtextextended('recurring:'||u::text,0));
 if (select count(*) from tp_private.recurring_tickets where creator_id=u and active)>=100 then raise exception 'Maximal 100 aktive Wiederholungen'; end if;
 insert into tp_private.recurring_tickets(creator_id,company_id,title,description,priority,cycle,anchor_date,next_date,work_category) values(u,p_company,trim(p_title),trim(p_description),p_priority,p_cycle,d,tp_private.recurring_date(d,p_cycle,1),p_work_category) returning id into s;
 return tp_private.insert_recurring_ticket(s,d);
end $function$;

CREATE OR REPLACE FUNCTION public.tp_create_ticket(p_company uuid, p_title text, p_description text, p_priority text, p_users uuid[], p_work_category text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); t bigint; e bigint; n integer;
begin
 if not tp_private.enterprise_member() then raise exception 'Access denied'; end if;
 if p_work_category is null or p_work_category not in ('Softline','IT','Sonstiges') then raise exception 'Bitte eine gültige Kategorie auswählen.'; end if;
 if not exists(select 1 from public.tp_companies where id=p_company) then raise exception 'Invalid company'; end if;
 if p_users is null or cardinality(p_users) not between 1 and 100 or array_position(p_users,null) is not null then raise exception 'Select at least one employee'; end if;
 select count(*) into n from public.tp_members where active and user_id=any(p_users);
 if n<>(select count(distinct x) from unnest(p_users) x) then raise exception 'Invalid employee'; end if;
 insert into public.tp_tickets(creator_id,company_id,title,description,priority,work_category) values(u,p_company,trim(p_title),trim(p_description),p_priority,p_work_category) returning id into t;
 insert into public.tp_ticket_candidates(ticket_id,user_id) select distinct t,x from unnest(p_users) x;
 insert into public.tp_ticket_events(ticket_id,actor_id,kind) values(t,u,'created') returning id into e;
 insert into public.tp_ticket_notifications(ticket_id,recipient_id,event_id,message) select t,c.user_id,e,'Neues Ticket #'||t||' für dich verfügbar.' from public.tp_ticket_candidates c where c.ticket_id=t;
 return t;
end $function$;

CREATE OR REPLACE FUNCTION public.tp_edit_ticket(p_ticket bigint, p_title text, p_company uuid, p_priority text, p_description text, p_expected jsonb, p_work_category text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.tp_tickets%rowtype; u uuid:=auth.uid(); nm text:=trim(p_title); body text:=trim(p_description); changed text[]:='{}'; old_company text; new_company text;
begin
 if u is null or not tp_private.enterprise_member() then raise exception 'Access denied'; end if;
 select * into t from public.tp_tickets where id=p_ticket for update;
 if not found or t.status='closed' or not (t.creator_id=u or coalesce(t.assignee_id=u,false) or tp_private.enterprise_admin() or (t.status='open' and exists(select 1 from public.tp_ticket_candidates c where c.ticket_id=p_ticket and c.user_id=u and c.response='pending'))) then raise exception 'Not allowed'; end if;
 if p_work_category is null or p_work_category not in ('Softline','IT','Sonstiges') then raise exception 'Bitte eine gültige Kategorie auswählen.'; end if;
 if nm is null or length(nm) not between 1 and 200 then raise exception 'Ungültiger Titel'; end if;
 if body is null or length(body) not between 1 and 20000 then raise exception 'Ungültige Beschreibung'; end if;
 if p_priority is null or p_priority not in ('low','normal','high','urgent') then raise exception 'Ungültige Priorität'; end if;
 select name into new_company from public.tp_companies where id=p_company;
 if not found then raise exception 'Ungültige Firma'; end if;
 if p_expected is distinct from jsonb_build_object('title',t.title,'company_id',t.company_id,'priority',t.priority,'description',t.description,'work_category',t.work_category) then raise exception 'Ticket wurde inzwischen geändert. Bitte Dialog schließen, aktualisieren und erneut bearbeiten.'; end if;
 if nm is distinct from t.title then changed:=array_append(changed,'Titel: '||t.title||' → '||nm); end if;
 if p_company is distinct from t.company_id then
  select name into old_company from public.tp_companies where id=t.company_id;
  changed:=array_append(changed,'Firma: '||coalesce(old_company,'Unbekannt')||' → '||new_company);
 end if;
 if p_priority is distinct from t.priority then changed:=array_append(changed,'Priorität: '||case t.priority when 'low' then 'Niedrig' when 'normal' then 'Normal' when 'high' then 'Hoch' else 'Dringend' end||' → '||case p_priority when 'low' then 'Niedrig' when 'normal' then 'Normal' when 'high' then 'Hoch' else 'Dringend' end); end if;
 if p_work_category is distinct from t.work_category then changed:=array_append(changed,'Kategorie: '||t.work_category||' → '||p_work_category); end if;
 if cardinality(changed)=0 and body=t.description then return; end if;
 update public.tp_tickets set title=nm,company_id=p_company,priority=p_priority,description=body,work_category=p_work_category,updated_at=now() where id=p_ticket;
 if cardinality(changed)>0 then insert into public.tp_ticket_events(ticket_id,actor_id,kind,message) values(p_ticket,u,'ticket_edited',array_to_string(changed,E'\n')); end if;
 if body is distinct from t.description then insert into public.tp_ticket_events(ticket_id,actor_id,kind,message) values(p_ticket,u,'description_edited','Ticketbeschreibung wurde bearbeitet.'); end if;
end $function$;

CREATE OR REPLACE FUNCTION public.tp_publish_ticket_solution(p_ticket bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.tp_tickets%rowtype; entry uuid; firm text;
begin
 if not tp_private.enterprise_member() then raise exception 'Access denied'; end if;
 select * into t from public.tp_tickets where id=p_ticket for update;
 if not found or t.status<>'closed' or (t.assignee_id is distinct from auth.uid() and not tp_private.enterprise_admin()) then raise exception 'Not allowed'; end if;
 if length(trim(t.resolution))<3 then raise exception 'Lösung benötigt mindestens drei Zeichen'; end if;
 select entry_id into entry from public.tp_ticket_task_links where ticket_id=p_ticket;
 if entry is null then raise exception 'Linked task missing'; end if;
 select name into firm from public.tp_companies where id=t.company_id;
 insert into public.tp_solutions(owner_id,source_entry_id,company_name,problem_title,problem_description,solution_text,work_category)
 values(t.assignee_id,entry,firm,left(t.title,180),t.description,t.resolution,t.work_category)
 on conflict(source_entry_id) do nothing;
end $function$;

CREATE OR REPLACE FUNCTION tp_private.insert_recurring_ticket(p_series bigint, p_date date)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare s tp_private.recurring_tickets%rowtype; t bigint; e bigint;
begin
 select * into strict s from tp_private.recurring_tickets where id=p_series and active;
 if not exists(select 1 from public.tp_members where user_id=s.creator_id and active) then raise exception 'Inactive creator'; end if;
 insert into public.tp_tickets(creator_id,company_id,title,description,priority,status,assignee_id,recurring_series_id,recurring_occurrence,work_category)
 values(s.creator_id,s.company_id,s.title,s.description,s.priority,'accepted',s.creator_id,s.id,p_date,s.work_category)
 on conflict (recurring_series_id,recurring_occurrence) where recurring_series_id is not null do nothing returning id into t;
 if t is null then select id into t from public.tp_tickets where recurring_series_id=s.id and recurring_occurrence=p_date; return t; end if;
 insert into public.tp_ticket_candidates(ticket_id,user_id,response,responded_at) values(t,s.creator_id,'accepted',now());
 insert into public.tp_ticket_events(ticket_id,actor_id,kind,message) values(t,s.creator_id,'created','Wiederkehrendes Ticket') returning id into e;
 insert into public.tp_ticket_events(ticket_id,actor_id,kind,message) values(t,s.creator_id,'accepted','Automatisch dem Ersteller zugewiesen');
 insert into public.tp_ticket_notifications(ticket_id,recipient_id,event_id,message) values(t,s.creator_id,e,'Wiederkehrendes Ticket #'||t||' wurde dir zugewiesen.');
 return t;
end $function$;

CREATE OR REPLACE FUNCTION tp_private.ticket_task(p_ticket bigint)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.tp_tickets%rowtype; entry uuid;
begin
 select * into t from public.tp_tickets where id=p_ticket for update;
 if not found or t.status not in ('accepted','closed') or t.assignee_id is null then raise exception 'Ticket unavailable'; end if;
 select entry_id into entry from public.tp_ticket_task_links where ticket_id=p_ticket and owner_id=t.assignee_id;
 if entry is not null then return entry; end if;
 insert into public.tp_entries(owner_id,company_id,title,description,kind,status,priority,work_category)
 values(t.assignee_id,t.company_id,left('Ticket #'||t.id||' – '||t.title,180),t.description,'task','open',case when t.priority='urgent' then 'high' else t.priority end,t.work_category) returning id into entry;
 insert into public.tp_ticket_task_links(ticket_id,owner_id,entry_id) values(p_ticket,t.assignee_id,entry);
 return entry;
end $function$;

-- The new RPC overloads require an explicit category. No old creation path can bypass it.
revoke execute on function public.tp_create_ticket(uuid,text,text,text,uuid[]) from authenticated;
revoke execute on function public.tp_create_recurring_ticket(uuid,text,text,text,text) from authenticated;
revoke all on function public.tp_create_ticket(uuid,text,text,text,uuid[],text) from public,anon,authenticated;
grant execute on function public.tp_create_ticket(uuid,text,text,text,uuid[],text) to authenticated,service_role;
revoke all on function public.tp_create_recurring_ticket(uuid,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.tp_create_recurring_ticket(uuid,text,text,text,text,text) to authenticated,service_role;
revoke all on function public.tp_edit_ticket(bigint,text,uuid,text,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.tp_edit_ticket(bigint,text,uuid,text,text,jsonb,text) to authenticated,service_role;
notify pgrst,'reload schema';
commit;
