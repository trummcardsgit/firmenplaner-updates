import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const db=new PGlite(), dbSql=q=>db.exec(q), run=async(q,args)=> (await db.query(q,args)).rows;
const A="11111111-1111-4111-8111-111111111111", B="22222222-2222-4222-8222-222222222222", C="33333333-3333-4333-8333-333333333333", D="44444444-4444-4444-8444-444444444444", P="55555555-5555-4555-8555-555555555555", F="66666666-6666-4666-8666-666666666666", T="77777777-7777-4777-8777-777777777777", H="88888888-8888-4888-8888-888888888888", W="99999999-9999-4999-8999-999999999999", Q="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
await dbSql(`
create role authenticated; create role anon;
create schema auth; create schema tp_private; create schema storage;
grant usage on schema auth,tp_private,storage to authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;
create table public.tp_members(user_id uuid primary key,active boolean not null);
insert into public.tp_members values ('${A}',true),('${B}',true),('${C}',true),('${D}',false);
create function tp_private.enterprise_member() returns boolean language sql stable security definer as $$
 select current_setting('app.mfa',true)='yes' and exists(select from public.tp_members where user_id=auth.uid() and active);
$$;
create table public.tp_projects(id uuid primary key, owner_id uuid default auth.uid(), company_id uuid not null, unique(id,company_id,owner_id),unique(id,owner_id));
create table public.tp_entries(id uuid primary key, owner_id uuid default auth.uid(), company_id uuid not null, project_id uuid, kind text default 'task',priority text default 'normal',status text default 'open',work_category text default 'IT',title text not null,description text default '',due_at timestamptz,updated_at timestamptz default now(), unique(id,owner_id),
 constraint tp_entries_project_same_company_owner_fk foreign key(project_id,company_id,owner_id) references public.tp_projects(id,company_id,owner_id) on delete set null(project_id));
create table public.tp_documents(id uuid primary key,owner_id uuid default auth.uid(), project_id uuid, entry_id uuid, storage_path text unique,
 constraint tp_docs_project_owner_fk foreign key(project_id,owner_id) references public.tp_projects(id,owner_id) on delete set null(project_id),foreign key(entry_id,owner_id) references public.tp_entries(id,owner_id) on delete set null(entry_id));
create table public.tp_attachments(id uuid primary key,owner_id uuid default auth.uid(), project_id uuid, entry_id uuid, storage_path text unique,
 constraint tp_attach_project_owner_fk foreign key(project_id,owner_id) references public.tp_projects(id,owner_id) on delete cascade,foreign key(entry_id,owner_id) references public.tp_entries(id,owner_id) on delete cascade);
create table storage.objects(name text primary key,owner_id text,bucket_id text);
alter table storage.objects enable row level security;
grant select on storage.objects to authenticated;
create policy old_storage on storage.objects for select to authenticated using (owner_id=auth.uid()::text);
create policy old_storage_mfa on storage.objects as restrictive for select to authenticated using (tp_private.enterprise_member());
insert into public.tp_projects values ('${P}','${A}','${F}');
insert into public.tp_entries(id,owner_id,company_id,project_id,kind,title) values ('${T}','${A}','${F}','${P}','task','Task'),('${H}','${A}','${F}',null,'note','Private note');
insert into public.tp_attachments(id,owner_id,project_id,storage_path) values ('${H}','${A}','${P}','${A}/files/project.pdf');
insert into public.tp_attachments(id,owner_id,entry_id,storage_path) values ('${W}','${A}','${T}','${A}/files/task.pdf');
insert into public.tp_documents(id,owner_id,project_id,storage_path) values ('${W}','${A}','${P}','${A}/docs/${W}.docx');
insert into storage.objects values ('${A}/files/project.pdf','${A}','tp-private-files'),('${A}/files/task.pdf','${A}','tp-private-files'),
 ('${A}/files/unlinked.pdf','${A}','tp-private-files'),('${A}/docs/${W}.docx','${A}','tp-private-files'),('unrelated','${C}','tp-private-files');`);
for(const table of ["tp_projects","tp_entries","tp_documents","tp_attachments"]){
 await dbSql(`alter table public.${table} enable row level security;
 grant select,insert,update,delete on ${table} to authenticated;
 create policy own on ${table} for all to authenticated using (owner_id=auth.uid()) with check(owner_id=auth.uid());
 create policy mfa on ${table} as restrictive for all to authenticated using (tp_private.enterprise_member()) with check (tp_private.enterprise_member());`);
}
await dbSql(readFileSync(new URL("../backend/enterprise-project-collaboration.sql",import.meta.url),"utf8"));
const who=(u,mfa="yes")=>dbSql(`set role authenticated;set app.uid='${u}';set app.mfa='${mfa}';`);
const current=()=>run("select tp_project_share_members($1) as list",[P]);
const change=(next,old)=>run("select tp_project_share_members($1,$2,$3) as list",[P,next,old]);
const amounts=async()=>Object.values((await run("select (select count(*) from tp_projects) projects,(select count(*) from tp_entries) tasks,(select count(*) from tp_attachments) files,(select count(*) from tp_documents) docs,(select count(*) from storage.objects) blobs"))[0]).map(Number);
await who(B);assert.deepEqual(await amounts(),[0,0,0,0,0]);await assert.rejects(current(),/Nur der Projektersteller/);
await who(A);assert.deepEqual(await current(),[{list:[]}]);await assert.rejects(change([D],[]),/aktive Mitarbeiter/);assert.deepEqual(await change([B],[]),[{list:[B]}]);await assert.rejects(change([C],[]),/zwischenzeitlich/);
await who(C);assert.deepEqual(await amounts(),[0,0,0,0,1]);
await who(B,"no");assert.deepEqual(await amounts(),[0,0,0,0,0]);
await who(B);assert.deepEqual(await amounts(),[1,1,2,1,3]);await assert.rejects(current(),/Nur der Projektersteller/);
const stamp=(await run("select updated_at::text from tp_entries where id=$1",[T]))[0].updated_at;
await run("select tp_project_edit_task($1,$2,'Team edit','Neue Beschreibung','high','done','IT',null)",[T,stamp]);
await assert.rejects(run("select tp_project_edit_task($1,$2,'old','old','high','done','IT',null)",[T,stamp]),/inzwischen/);
await run("insert into tp_entries(id,company_id,project_id,title) values($1,$2,$3,'Neue Teamaufgabe')",[Q,F,P]);
await run("insert into tp_attachments(id,project_id,storage_path) values($1,$2,$3)",[Q,P,B+"/files/next.pdf"]);
await who(A);assert.deepEqual(await amounts(),[1,3,3,1,4]);assert.deepEqual(await run("select owner_id,status from tp_entries where id=$1",[T]),[{owner_id:A,status:"done"}]);
await change([], [B]);await who(B);assert.deepEqual(await amounts(),[0,0,0,0,0]);
await assert.rejects(run("select tp_project_edit_task($1,$2,'Text','Beschreibung','high','open','IT',null)",[T,stamp]),/Kein Projektzugriff/);
await db.close();console.log("Owner, participant, unrelated user & MFA: shares, existing project/task files and DOCX, atomic task edit, new task/file, revocation and no private note/objects.");
