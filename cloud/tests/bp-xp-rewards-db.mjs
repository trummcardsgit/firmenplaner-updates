import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";
const db=new PGlite(),q=async(sql,args)=>(await db.query(sql,args)).rows;
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222",C="33333333-3333-4333-8333-333333333333",D="44444444-4444-4444-8444-444444444444",I="12345678-1000-4000-8000-000000000001",J="12345678-1000-4000-8000-000000000002";
const who=(id,mfa=true)=>db.exec(`set role authenticated;set app.uid='${id}';set app.mfa='${mfa}';`);
const clear=()=>db.exec("reset role");
const read=async()=> (await q("select tp_sync_battlepass() payload"))[0].payload;
const pending=()=>q("select * from tp_pending_bp_xp_rewards_v2()");
const ack=id=>q("select tp_ack_bp_xp_reward($1)",[id]);
const claim=()=>q("select * from tp_claim_bp_xp_reward_push(10)");
const icon="data:image/png;base64,iVBORw0KGgoAAAABC";
const grant=(id=I,to=B,amount=1700,src=icon,season=1)=>q("select tp_admin_grant_bp_xp_v2($1,$2,$3,$4,'Hallo <b>Team</b>',$5) xp",[id,to,season,amount,src]);
await db.exec(`
create role authenticated;create role anon;create role service_role;
create schema tp_private;create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;
create table public.tp_members(user_id uuid primary key,active boolean not null);
insert into public.tp_members values ('${A}',true),('${B}',true),('${C}',true),('${D}',false);
create function tp_private.enterprise_member() returns boolean language sql stable security definer as $$
 select current_setting('app.mfa',true)='true' and exists(select from public.tp_members where user_id=auth.uid() and active);
$$;
create function tp_private.enterprise_admin() returns boolean language sql stable security definer as $$
 select tp_private.enterprise_member() and auth.uid()='${A}'::uuid;
$$;
create table tp_private.bp_seasons(id integer primary key,name text,starts date,ends date,published boolean,enabled boolean,
 level_count int default 30,xp_per_level int default 1000,daily_bonus int default 200,weekly_bonus int default 750);
insert into tp_private.bp_seasons(id,name,starts,ends,published,enabled) values
 (1,'Vice City',(now() at time zone 'Europe/Vienna')::date-2,(now() at time zone 'Europe/Vienna')::date+5,true,true),
 (2,'Winter Royale',(now() at time zone 'Europe/Vienna')::date+5,(now() at time zone 'Europe/Vienna')::date+40,true,true);
create table tp_private.bp_missions(season_id integer,period_kind text,code text,label text,goal integer,xp integer,metric text);
create table tp_private.bp_claims(season_id integer,owner_id uuid,period_kind text,period_start date,code text,xp int check(xp>0),primary key(season_id,owner_id,period_kind,period_start,code));
create table tp_private.bp_rewards(season_id int,art text,level int,name text,kind text,rarity text,glyph text);
insert into tp_private.bp_rewards values (1,null,1,'Abzeichen','Trophäe','common','★');
insert into tp_private.bp_claims values(1,'${B}','daily',(now() at time zone 'Europe/Vienna')::date-1,'bonus',200);
create function tp_private.bp_challenges(uuid,integer,timestamptz)
returns table(period_kind text,period_start date,period_end date,code text,label text,goal integer,xp integer,progress integer)
language sql stable as $$ select null::text,null::date,null::date,null::text,null::text,null::integer,null::integer,null::integer where false $$;
`);
const runtime=readFileSync(new URL("../backend/bp-runtime-editor-production.sql",import.meta.url),"utf8");
const i=runtime.indexOf("CREATE OR REPLACE FUNCTION public.tp_sync_battlepass()");
assert.ok(i>=0);
await db.exec(runtime.slice(i,runtime.indexOf("end $function$;",i)+"end $function$;".length));
await db.exec("revoke execute on function public.tp_sync_battlepass() from public,anon;grant execute on function public.tp_sync_battlepass() to authenticated;");
const beforeSrc=(await q("select prosrc from pg_proc where oid='public.tp_sync_battlepass()'::regprocedure"))[0].prosrc;
await db.exec(readFileSync(new URL("../backend/enterprise-bp-xp-rewards.sql",import.meta.url),"utf8"));
const afterSrc=(await q("select prosrc from pg_proc where oid='public.tp_sync_battlepass()'::regprocedure"))[0].prosrc;
assert.equal(afterSrc,beforeSrc.replace("points integer; result jsonb;","points bigint; result jsonb;").replace("coalesce(sum(c.xp),0)::integer into points","coalesce(sum(c.xp),0) into points"));
await who(B);assert.equal((await read()).xp,200);await assert.rejects(grant(),/Kein Admin-Zugriff/);
await who(A,false);await assert.rejects(grant(),/Kein Admin-Zugriff/);
await who(A);await assert.rejects(grant(I,D),/nicht aktiv/);
await assert.rejects(grant(I,B,0),/gültige XP/);
await assert.rejects(grant(I,B,1,"data:image/svg+xml;base64,abc"),/Ungültiges Reward-Icon/);
await assert.rejects(grant(I,B,1,icon,2),/aktive Battle Pass/);
assert.equal((await grant())[0].xp,1700);assert.equal((await grant())[0].xp,1700);
await assert.rejects(grant(I,B,1700,null),/Vergabe-ID/);
assert.deepEqual(await pending(),[]);await assert.rejects(claim(),/permission denied/);
await who(C);assert.deepEqual(await pending(),[]);await ack(I);
await who(B,false);await assert.rejects(pending(),/Kein Zugriff/);
await who(B);assert.equal((await read()).xp,1900);
assert.equal((await read()).rewards[0].unlocked,true);
assert.deepEqual(await pending(),[{id:I,xp:1700,message:"Hallo <b>Team</b>",season_name:"Vice City",icon}]);
await clear();await db.exec("set role service_role");
assert.deepEqual(await claim(),[{id:I,recipient_id:B}]);assert.deepEqual(await claim(),[]);
await who(B);await ack(I);await ack(I);assert.deepEqual(await pending(),[]);
await who(A);await grant(J,B,2147483647,null);
await who(B);assert.equal((await read()).xp,2147485547);
await clear();await db.exec("update tp_private.bp_seasons set enabled=false where id=1");
await who(B);const future=await read();assert.equal(future.pending,true);assert.equal(future.name,"Winter Royale");
assert.equal((await pending())[0].season_name,"Vice City");
await clear();await db.exec("set role anon");
await assert.rejects(pending(),/permission denied/);await assert.rejects(claim(),/permission denied/);
await db.close();
console.log("Production Battle Pass: exact existing runtime preserved, active season, countdown, XP/level, icon, private delivery, MFA, retry and service-only claim verified.");
