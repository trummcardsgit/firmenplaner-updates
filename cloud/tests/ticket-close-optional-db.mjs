import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const db=new PGlite(),run=async(q,args)=>(await db.query(q,args)).rows;
const u="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002";
await db.exec(`
create schema auth;
create schema tp_private;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.actor',true),'')::uuid $$;
create function tp_private.enterprise_member() returns boolean language sql stable as $$ select auth.uid() is not null $$;
create function tp_private.enterprise_admin() returns boolean language sql stable as $$ select false $$;
create table public.tp_tickets(id bigint primary key,status text,creator_id uuid,assignee_id uuid,resolution text,updated_at timestamptz);
create table public.tp_ticket_events(id bigint generated always as identity,ticket_id bigint,actor_id uuid,kind text);
create table public.tp_ticket_notifications(ticket_id bigint,recipient_id uuid,event_id bigint,message text);
create table public.tp_solutions(ticket_id bigint,body text);
insert into public.tp_tickets(id,status,creator_id,assignee_id) select t,'accepted','${u}',case when t=5 then '${other}'::uuid else '${u}'::uuid end from generate_series(1,6) t;
create function public.tp_publish_ticket_solution(p_ticket bigint,p_solution text) returns jsonb language plpgsql as $$
begin
 if p_ticket=4 then raise exception 'Fixture publication failed';end if;
 if not exists(select 1 from public.tp_tickets where id=p_ticket and status='closed') then raise exception 'Expected closed';end if;
 insert into public.tp_solutions values(p_ticket,p_solution);
 return jsonb_build_object('created',true);
end $$;
set app.actor='${u}';
`);
await db.exec(readFileSync(process.env.RHTFLOW_OPTIONAL_CLOSE_MIGRATION||new URL("../backend/enterprise-ticket-close-optional-resolution.sql",import.meta.url),"utf8"));
const close=(id,body,save)=>run("select tp_close_ticket($1::bigint,$2::text,$3::boolean) result",[id,body,save]);
assert.equal((await close(1,null,false))[0].result.solution_saved,false);
assert.equal((await close(2,"  Interne Info  ",false))[0].result.solution_saved,false);
await assert.rejects(close(3," \n\t ",true),/Lösungsbeschreibung/);
assert.equal((await run("select status from tp_tickets where id=3"))[0].status,"accepted");
assert.equal((await close(3,"   Beschreibung  ",true))[0].result.solution_saved,true);
await assert.rejects(close(4,"Gültige Beschreibung",true),/Fixture publication failed/);
await assert.rejects(close(5,null,false),/Not allowed/);
await assert.rejects(close(6,"x".repeat(20001),false),/20.000/);
await db.exec("set app.actor=''");
await assert.rejects(close(6,null,false),/Access denied/);
assert.deepEqual(await run("select id::int,status,resolution from tp_tickets order by id"),[
 {id:1,status:"closed",resolution:null},{id:2,status:"closed",resolution:"Interne Info"},{id:3,status:"closed",resolution:"Beschreibung"},
 {id:4,status:"accepted",resolution:null},{id:5,status:"accepted",resolution:null},{id:6,status:"accepted",resolution:null}
]);
assert.deepEqual(await run("select ticket_id::int,body from tp_solutions"),[{ticket_id:3,body:"Beschreibung"}]);
assert.equal((await run("select count(*)::int n from tp_ticket_events"))[0].n,3);
assert.equal((await run("select count(*)::int n from tp_ticket_notifications"))[0].n,3);
await db.close();
console.log("Optional close, publication validation, internal notes, transaction rollback, unchanged authorization and events tested.");
