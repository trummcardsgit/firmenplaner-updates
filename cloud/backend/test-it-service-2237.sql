-- RHTFLOW 2.2.37 TEST: additive migration. Never apply to production without approval.
begin;

-- Keep the existing firm ownership, insertion and deletion rules; only editing is shared.
alter table public.tp_companies add column if not exists contact2 text not null default '',
 add column if not exists email2 text not null default '',
 add column if not exists phone2 text not null default '';
alter policy shared_company_edit on public.tp_companies using (tp_private.enterprise_member()) with check (tp_private.enterprise_member());
grant insert (contact2,email2,phone2), update (contact2,email2,phone2) on public.tp_companies to authenticated;
-- The telephone password is intentionally excluded from the company record, exports and bulk reads.
create table tp_private.company_phone_secrets (
 company_id uuid primary key references public.tp_companies(id) on delete cascade,
 secret_id uuid not null unique
);
alter table tp_private.company_phone_secrets enable row level security;
revoke all on tp_private.company_phone_secrets from public,anon,authenticated;
create function tp_private.remove_company_phone_secret() returns trigger language plpgsql security definer set search_path='' as $$
begin delete from vault.secrets where id=old.secret_id; return old; end $$;
revoke all on function tp_private.remove_company_phone_secret() from public,anon,authenticated;
create trigger company_phone_secret_cleanup after delete on tp_private.company_phone_secrets for each row execute function tp_private.remove_company_phone_secret();
create function public.tp_company_phone_password(p_company uuid) returns text language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not tp_private.enterprise_member() then raise exception 'Access denied'; end if;
 if not exists(select 1 from public.tp_companies where id=p_company) then raise exception 'Company unavailable'; end if;
 return (select v.decrypted_secret from tp_private.company_phone_secrets c join vault.decrypted_secrets v on v.id=c.secret_id where c.company_id=p_company);
end $$;
create function public.tp_set_company_phone_password(p_company uuid,p_password text) returns void language plpgsql security definer set search_path='' as $$
declare s uuid;
begin
 if auth.uid() is null or not tp_private.enterprise_member() then raise exception 'Access denied'; end if;
 perform 1 from public.tp_companies where id=p_company for update;
 if not found then raise exception 'Company unavailable'; end if;
 if length(coalesce(p_password,''))>256 then raise exception 'Telefonkennwort zu lang'; end if;
 select secret_id into s from tp_private.company_phone_secrets where company_id=p_company;
 if coalesce(p_password,'')='' then
  delete from tp_private.company_phone_secrets where company_id=p_company;
 elsif s is null then
  select vault.create_secret(p_password) into s;
  insert into tp_private.company_phone_secrets(company_id,secret_id) values(p_company,s);
 else perform vault.update_secret(s,p_password); end if;
end $$;
revoke all on function public.tp_company_phone_password(uuid),public.tp_set_company_phone_password(uuid,text) from public,anon,authenticated;
grant execute on function public.tp_company_phone_password(uuid),public.tp_set_company_phone_password(uuid,text) to authenticated;

-- One consistent authorization rule, with the same MFA/member and ticket participant checks as the existing RPCs.
create function tp_private.can_contribute_ticket(p_ticket bigint,p_edit boolean default false) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and tp_private.enterprise_member() and exists(
 select 1 from public.tp_tickets t where t.id=p_ticket and (not p_edit or t.status<>'closed') and
 (t.creator_id=auth.uid() or t.assignee_id=auth.uid() or tp_private.enterprise_admin() or
 (t.status='open' and exists(select 1 from public.tp_ticket_candidates c where c.ticket_id=t.id and c.user_id=auth.uid() and c.response='pending'))))
$$;
revoke all on function tp_private.can_contribute_ticket(bigint,boolean) from public,anon,authenticated;
grant execute on function tp_private.can_contribute_ticket(bigint,boolean) to authenticated;

-- Comments retain existing event IDs, historical dates and notification foreign keys.
alter table public.tp_ticket_events add column if not exists edited_at timestamptz, add column if not exists deleted_at timestamptz;
create function public.tp_add_ticket_comment(p_ticket bigint,p_message text) returns bigint language plpgsql security definer set search_path='' as $$
declare e bigint;
begin
 if not tp_private.can_contribute_ticket(p_ticket,false) then raise exception 'Access denied'; end if;
 if p_message is null or length(p_message) not between 1 and 10000 or p_message !~ '[^[:space:]]' then raise exception 'Invalid comment'; end if;
 insert into public.tp_ticket_events(ticket_id,actor_id,kind,message) values(p_ticket,auth.uid(),'comment',p_message) returning id into e;
 return e;
end $$;
create function public.tp_edit_ticket_comment(p_comment bigint,p_message text,p_expected text) returns void language plpgsql security definer set search_path='' as $$
declare c public.tp_ticket_events%rowtype;
begin
 if not tp_private.enterprise_member() or auth.uid() is null then raise exception 'Access denied'; end if;
 select * into c from public.tp_ticket_events where id=p_comment and kind='comment' and deleted_at is null for update;
 if not found or not (coalesce(c.actor_id=auth.uid(),false) or tp_private.enterprise_admin()) then raise exception 'Access denied'; end if;
 if c.message is distinct from p_expected then raise exception 'Kommentar wurde geändert. Bitte neu laden.'; end if;
 if p_message is null or length(p_message) not between 1 and 10000 or p_message !~ '[^[:space:]]' then raise exception 'Invalid comment'; end if;
 update public.tp_ticket_events set message=p_message,edited_at=now() where id=p_comment;
end $$;
create function public.tp_set_comment_checkbox(p_comment bigint,p_line integer,p_checked boolean,p_expected text) returns text language plpgsql security definer set search_path='' as $$
declare c public.tp_ticket_events%rowtype; a text[]; m text[]; idx integer;
begin
 if auth.uid() is null or not tp_private.enterprise_member() or p_line is null or p_line<0 or p_line>10000 or p_checked is null then raise exception 'Access denied'; end if;
 select * into c from public.tp_ticket_events where id=p_comment and kind='comment' and deleted_at is null for update;
 if not found or not tp_private.can_contribute_ticket(c.ticket_id,true) then raise exception 'Access denied'; end if;
 if c.message is distinct from p_expected then raise exception 'Kommentar wurde geändert. Bitte neu laden.'; end if;
 a:=string_to_array(c.message,E'\n'); idx:=p_line+1;
 if idx>cardinality(a) then raise exception 'Invalid checklist line'; end if;
 m:=regexp_match(a[idx],'^([[:blank:]]*(?:-[[:blank:]]+)?\[)([ xX])(\].*)$');
 if m is null then raise exception 'Invalid checklist line'; end if;
 if (lower(m[2])='x')<>p_checked then
  a[idx]:=m[1]||case when p_checked then 'x' else ' ' end||m[3];
  update public.tp_ticket_events set message=array_to_string(a,E'\n') where id=p_comment returning message into c.message;
 end if;
 return c.message;
end $$;
create function public.tp_delete_ticket_comment(p_comment bigint,p_expected text) returns void language plpgsql security definer set search_path='' as $$
declare c public.tp_ticket_events%rowtype;
begin
 if auth.uid() is null or not tp_private.enterprise_member() then raise exception 'Access denied'; end if;
 select * into c from public.tp_ticket_events where id=p_comment and kind='comment' and deleted_at is null for update;
 if not found or not (coalesce(c.actor_id=auth.uid(),false) or tp_private.enterprise_admin()) then raise exception 'Access denied'; end if;
 if c.message is distinct from p_expected then raise exception 'Kommentar wurde geändert. Bitte neu laden.'; end if;
 -- File deletion uses the Storage API, never direct SQL deletion of storage metadata.
 if exists(select 1 from storage.objects o where o.bucket_id='tp-ticket-attachments' and (storage.foldername(o.name))[1]=c.ticket_id::text and (storage.foldername(o.name))[3]=c.id::text) then raise exception 'Zuerst die Dateianhänge entfernen.'; end if;
 update public.tp_ticket_events set message='',deleted_at=now() where id=p_comment;
end $$;
revoke all on function public.tp_add_ticket_comment(bigint,text),public.tp_edit_ticket_comment(bigint,text,text),public.tp_set_comment_checkbox(bigint,integer,boolean,text),public.tp_delete_ticket_comment(bigint,text) from public,anon,authenticated;
grant execute on function public.tp_add_ticket_comment(bigint,text),public.tp_edit_ticket_comment(bigint,text,text),public.tp_set_comment_checkbox(bigint,integer,boolean,text),public.tp_delete_ticket_comment(bigint,text) to authenticated;

-- Direct legacy files remain ticket/user/file. New comment files use ticket/user/comment/file.
-- Each object belongs to exactly one scope, never aliases another stored object.
create function tp_private.ticket_file_allowed(p_name text,p_delete boolean) returns boolean language plpgsql security definer set search_path='' as $$
declare f text[]:=storage.foldername(p_name); tid bigint; cid bigint; e public.tp_ticket_events%rowtype;
begin
 if auth.uid() is null or not tp_private.enterprise_member() or cardinality(f) not in (2,3) or f[1] !~ '^[0-9]{1,18}$' then return false; end if;
 tid:=f[1]::bigint;
 if not exists(select 1 from public.tp_tickets where id=tid) then return false; end if;
 if not p_delete and (f[2]<>auth.uid()::text or storage.extension(p_name) not in ('png','jpg','jpeg','webp','pdf','txt','csv','docx','xlsx','pptx','zip')) then return false; end if;
 if cardinality(f)=2 then
  return case when p_delete then f[2]=auth.uid()::text or tp_private.enterprise_admin() else tp_private.can_contribute_ticket(tid,true) and exists(select 1 from public.tp_tickets where id=tid and status in ('open','accepted')) end;
 end if;
 if f[3] !~ '^[0-9]{1,18}$' then return false; end if;
 cid:=f[3]::bigint;
 select * into e from public.tp_ticket_events where id=cid and ticket_id=tid and kind='comment' and deleted_at is null for key share;
 return found and (coalesce(e.actor_id=auth.uid(),false) or tp_private.enterprise_admin());
end $$;
revoke all on function tp_private.ticket_file_allowed(text,boolean) from public,anon,authenticated;
grant execute on function tp_private.ticket_file_allowed(text,boolean) to authenticated;
alter policy tp_ticket_files_insert on storage.objects with check (bucket_id='tp-ticket-attachments' and tp_private.ticket_file_allowed(name,false));
alter policy tp_ticket_files_delete on storage.objects using (bucket_id='tp-ticket-attachments' and tp_private.ticket_file_allowed(name,true));
update storage.buckets set public=false,file_size_limit=10485760,allowed_mime_types=array['image/png','image/jpeg','image/webp','application/pdf','text/plain','text/csv','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.presentationml.presentation','application/zip'] where id='tp-ticket-attachments';
create function public.tp_ticket_file_index() returns table(ticket_id text,comment_id text,path text,filename text,bytes bigint,uploader text) language sql stable security definer set search_path='' as $$
 select f.folders[1],case when cardinality(f.folders)=3 then f.folders[3] else null end,o.name,
 substring(storage.filename(o.name) from 38),
 case when o.metadata->>'size' ~ '^[0-9]{1,12}$' then (o.metadata->>'size')::bigint else 0 end,f.folders[2]
 from storage.objects o cross join lateral (select storage.foldername(o.name) folders) f
 join public.tp_tickets t on t.id::text=f.folders[1]
 where o.bucket_id='tp-ticket-attachments' and auth.uid() is not null and tp_private.enterprise_member()
 and (cardinality(f.folders)=2 or (cardinality(f.folders)=3 and exists(select 1 from public.tp_ticket_events e where e.id::text=f.folders[3] and e.ticket_id=t.id and e.kind='comment' and e.deleted_at is null)))
 order by o.created_at,o.name
$$;
revoke all on function public.tp_ticket_file_index() from public,anon,authenticated;
grant execute on function public.tp_ticket_file_index() to authenticated;
create view public.tp_ticket_attachment_index with (security_invoker=true) as select * from public.tp_ticket_file_index();
revoke all on public.tp_ticket_attachment_index from public,anon,authenticated;
grant select on public.tp_ticket_attachment_index to authenticated;
create function public.tp_ticket_storage_usage() returns jsonb language sql stable security definer set search_path='' as $$
 select case when auth.uid() is not null and tp_private.enterprise_member() then jsonb_build_object('files',count(*),'bytes',coalesce(sum(case when metadata->>'size' ~ '^[0-9]{1,12}$' then (metadata->>'size')::bigint else 0 end),0)) else null end
 from storage.objects where bucket_id='tp-ticket-attachments'
$$;
revoke all on function public.tp_ticket_storage_usage() from public,anon,authenticated;
grant execute on function public.tp_ticket_storage_usage() to authenticated;

-- Inventory is shared by the same enrolled users as shared tickets. No destructive device deletion.
create table public.tp_it_devices(
 id uuid primary key default gen_random_uuid(),
 inventory_number bigint generated always as identity(start with 1000 increment by 1 no cycle) unique not null,
 name text not null check(length(trim(name)) between 1 and 200),
 serial_number text not null check(length(trim(serial_number)) between 1 and 200),
 company_id uuid references public.tp_companies(id) on delete set null,
 location text not null default '' check(length(location)<=200),
 category text not null default '' check(length(category)<=100),
 manufacturer text not null default '' check(length(manufacturer)<=100),
 model text not null default '' check(length(model)<=100),
 employee_id uuid references public.tp_members(user_id) on delete set null,
 purchased_on date,
 notes text not null default '' check(length(notes)<=10000),
 status text not null default 'in_use' check(status in ('in_use','stock','repair','defective','retired')),
 created_at timestamptz not null default now()
);
create index tp_it_devices_company_idx on public.tp_it_devices(company_id);
create index tp_it_devices_employee_idx on public.tp_it_devices(employee_id);
alter table public.tp_it_devices enable row level security;
revoke all on public.tp_it_devices from public,anon,authenticated;
grant select on public.tp_it_devices to authenticated;
grant insert(name,serial_number,company_id,location,category,manufacturer,model,employee_id,purchased_on,notes,status),update(name,serial_number,company_id,location,category,manufacturer,model,employee_id,purchased_on,notes,status) on public.tp_it_devices to authenticated;
grant usage on sequence public.tp_it_devices_inventory_number_seq to authenticated;
create policy it_device_read on public.tp_it_devices for select to authenticated using(tp_private.enterprise_member());
create policy it_device_insert on public.tp_it_devices for insert to authenticated with check(tp_private.enterprise_member());
create policy it_device_update on public.tp_it_devices for update to authenticated using(tp_private.enterprise_member()) with check(tp_private.enterprise_member());
create table public.tp_ticket_devices(
 ticket_id bigint references public.tp_tickets(id) on delete cascade,
 device_id uuid references public.tp_it_devices(id) on delete restrict,
 primary key(ticket_id,device_id)
);
create index tp_ticket_devices_device_idx on public.tp_ticket_devices(device_id);
alter table public.tp_ticket_devices enable row level security;
revoke all on public.tp_ticket_devices from public,anon,authenticated;
grant select on public.tp_ticket_devices to authenticated;
create policy ticket_devices_read on public.tp_ticket_devices for select to authenticated using(tp_private.enterprise_member() and exists(select 1 from public.tp_tickets t where t.id=ticket_id));
create function public.tp_set_ticket_devices(p_ticket bigint,p_devices uuid[]) returns void language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.tp_tickets where id=p_ticket for update;
 if not found or not tp_private.can_contribute_ticket(p_ticket,true) then raise exception 'Access denied'; end if;
 if p_devices is null or cardinality(p_devices)>100 or array_position(p_devices,null) is not null then raise exception 'Invalid devices'; end if;
 if exists(select 1 from unnest(p_devices) d where not exists(select 1 from public.tp_it_devices x where x.id=d)) then raise exception 'Invalid device'; end if;
 delete from public.tp_ticket_devices where ticket_id=p_ticket and not(device_id=any(p_devices));
 insert into public.tp_ticket_devices(ticket_id,device_id) select p_ticket,d from unnest(p_devices) d on conflict do nothing;
end $$;
revoke all on function public.tp_set_ticket_devices(bigint,uuid[]) from public,anon,authenticated;
grant execute on function public.tp_set_ticket_devices(bigint,uuid[]) to authenticated;
-- Ticket data and device relationships commit together. Old RPC signatures remain available.
create function public.tp_create_ticket_with_devices(p_company uuid,p_title text,p_description text,p_priority text,p_users uuid[],p_work_category text,p_devices uuid[]) returns bigint language plpgsql security invoker set search_path='' as $$
declare tid bigint;
begin
 tid:=public.tp_create_ticket(p_company,p_title,p_description,p_priority,p_users,p_work_category);
 perform public.tp_set_ticket_devices(tid,p_devices);return tid;
end $$;
create function public.tp_create_recurring_ticket_with_devices(p_company uuid,p_title text,p_description text,p_priority text,p_cycle text,p_work_category text,p_devices uuid[]) returns bigint language plpgsql security invoker set search_path='' as $$
declare tid bigint;
begin
 tid:=public.tp_create_recurring_ticket(p_company,p_title,p_description,p_priority,p_cycle,p_work_category);
 perform public.tp_set_ticket_devices(tid,p_devices);return tid;
end $$;
create function public.tp_edit_ticket_with_devices(p_ticket bigint,p_title text,p_company uuid,p_priority text,p_description text,p_expected jsonb,p_work_category text,p_devices uuid[],p_expected_devices uuid[]) returns void language plpgsql security invoker set search_path='' as $$
declare actual uuid[]; expected uuid[];
begin
 perform public.tp_edit_ticket(p_ticket,p_title,p_company,p_priority,p_description,p_expected,p_work_category);
 select coalesce(array_agg(device_id order by device_id),'{}'::uuid[]) into actual from public.tp_ticket_devices where ticket_id=p_ticket;
 select coalesce(array_agg(x order by x),'{}'::uuid[]) into expected from unnest(p_expected_devices) x;
 if actual is distinct from expected then raise exception 'Geräteverknüpfungen wurden inzwischen geändert. Bitte neu laden.'; end if;
 perform public.tp_set_ticket_devices(p_ticket,p_devices);
end $$;
revoke all on function public.tp_create_ticket_with_devices(uuid,text,text,text,uuid[],text,uuid[]),public.tp_create_recurring_ticket_with_devices(uuid,text,text,text,text,text,uuid[]),public.tp_edit_ticket_with_devices(bigint,text,uuid,text,text,jsonb,text,uuid[],uuid[]) from public,anon,authenticated;
grant execute on function public.tp_create_ticket_with_devices(uuid,text,text,text,uuid[],text,uuid[]),public.tp_create_recurring_ticket_with_devices(uuid,text,text,text,text,text,uuid[]),public.tp_edit_ticket_with_devices(bigint,text,uuid,text,text,jsonb,text,uuid[],uuid[]) to authenticated;

-- Menu preferences and season art: preserve every existing item and add the new key.
alter table public.tp_menu_preferences drop constraint tp_menu_hidden_valid,drop constraint tp_menu_order_valid;
alter table public.tp_menu_preferences add constraint tp_menu_hidden_valid check(cardinality(hidden_items)<=14 and coalesce(array_ndims(hidden_items),1)=1 and array_position(hidden_items,null) is null and hidden_items <@ array['dashboard','career','tickets','statistics','inventory','tasks','notes','solutions','projects','documents','companies','admin','settings','devices']),
 add constraint tp_menu_order_valid check(cardinality(menu_order)<=14 and coalesce(array_ndims(menu_order),1)=1 and array_position(menu_order,null) is null and menu_order <@ array['dashboard','career','tickets','statistics','inventory','tasks','notes','solutions','projects','documents','companies','admin','settings','devices']);
do $$ declare d text; begin
 select pg_get_functiondef('public.tp_admin_season_design(text,bigint,bigint,jsonb)'::regprocedure) into d;
 d:=replace(d,')>19 then raise exception ''Zu viele Grafiken''',')>20 then raise exception ''Zu viele Grafiken''');
 d:=replace(d,'''companies'',''admin'',''settings'')','''companies'',''admin'',''settings'',''devices'')');
 if position('''devices''' in d)=0 then raise exception 'Season asset contract changed'; end if;
 execute d;
end $$;
notify pgrst,'reload schema';
commit;
