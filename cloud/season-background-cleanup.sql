-- Persist retirement requests for retry after a failed Storage API deletion.
begin;
create table if not exists tp_private.season_background_retired(name text primary key, retired_at timestamptz not null default now());
alter table tp_private.season_background_retired enable row level security;
revoke all on tp_private.season_background_retired from public,anon,authenticated;
create or replace function tp_private.queue_retired_season_backgrounds() returns trigger
language plpgsql security definer set search_path='' as $$
declare k text; v text;
begin
 foreach k in array array['background','battlepass'] loop
  v:=old.assets->>k;
  if v ~ ('^storage:'||k||'/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]webp$')
   and (tg_op='DELETE' or v is distinct from new.assets->>k) then
   insert into tp_private.season_background_retired(name) values(substring(v from 9)) on conflict(name) do update set retired_at=now();
  end if;
 end loop;
 return null;
end $$;
revoke all on function tp_private.queue_retired_season_backgrounds() from public,anon,authenticated;
drop trigger if exists tp_season_background_retired on tp_private.season_designs;
create trigger tp_season_background_retired after update of assets or delete on tp_private.season_designs
for each row execute function tp_private.queue_retired_season_backgrounds();

CREATE OR REPLACE FUNCTION public.tp_admin_season_design(p_action text, p_id bigint DEFAULT NULL::bigint, p_revision bigint DEFAULT NULL::bigint, p_payload jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r tp_private.season_designs%rowtype; k text; v text; raw bytea; n text; a jsonb; p jsonb; s date; e date; pub boolean; d date:=(now() at time zone 'Europe/Vienna')::date;
begin
 if auth.uid() is null or not tp_private.enterprise_admin() then raise exception 'Access denied';end if;
 if p_action='list' then
 return coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'starts',starts,'ends',ends,'published',published,'revision',revision) order by starts desc,id desc) from tp_private.season_designs),'[]'::jsonb);
 end if;
 if p_action='background_usage' then
 return (select jsonb_build_object('files',count(*),'bytes',coalesce(sum(case when o.metadata->>'size' ~ '^[0-9]{1,10}$' then (o.metadata->>'size')::bigint else 0 end),0),'reclaimable',count(*) filter(where (o.created_at<now()-interval '1 day' or exists(select 1 from tp_private.season_background_retired t where t.name=o.name)) and not exists(select 1 from tp_private.season_designs s where s.assets->>'background'='storage:'||o.name or s.assets->>'battlepass'='storage:'||o.name))) from storage.objects o where o.bucket_id='tp-season-backgrounds');
 end if;
 if p_action='background_cleanup' then
 delete from tp_private.season_background_retired t where not exists(select 1 from storage.objects o where o.bucket_id='tp-season-backgrounds' and o.name=t.name);
 return coalesce((select jsonb_agg(name) from (
 select o.name from storage.objects o where o.bucket_id='tp-season-backgrounds'
 and (o.created_at<now()-interval '1 day' or exists(select 1 from tp_private.season_background_retired t where t.name=o.name))
 and not exists(select 1 from tp_private.season_designs s where s.assets->>'background'='storage:'||o.name or s.assets->>'battlepass'='storage:'||o.name)
 order by o.created_at limit 100) q),'[]'::jsonb);
 end if;
 if p_action='get' then
 select * into r from tp_private.season_designs where id=p_id;
 if not found then raise exception 'Design nicht gefunden';end if;return to_jsonb(r);
 end if;
 perform pg_advisory_xact_lock(hashtextextended('tp_season_design',0));
 if p_action='background_remove' then
 k:=p_payload->>'key';
 if k is null or k not in ('background','battlepass','both') then raise exception 'Ungültiger Hintergrundtyp';end if;
 -- Only the requested background keys change. Preserve unrelated draft fields and rewards.
 update tp_private.season_designs set assets=case when k='both' then assets-array['background','battlepass']::text[] else assets-k end,
 revision=revision+1,updated_at=now() where id=p_id and revision=p_revision returning * into r;
 if not found then raise exception 'Design wurde geändert. Bitte neu laden.';end if;
 return to_jsonb(r);
 end if;
 if p_action='disable' then
 update tp_private.season_designs set published=false,revision=revision+1,updated_at=now() where id=p_id and revision=p_revision returning * into r;
 if not found then raise exception 'Design wurde geändert. Bitte neu laden.';end if;return to_jsonb(r);
 end if;
 if p_action<>'save' or jsonb_typeof(p_payload) is distinct from 'object' then raise exception 'Ungültige Aktion';end if;
 if octet_length(p_payload::text)>4000000 then raise exception 'Designpaket zu groß';end if;
 n:=trim(p_payload->>'name');s:=(p_payload->>'starts')::date;e:=(p_payload->>'ends')::date;pub:=(p_payload->>'published')::boolean;
 a:=p_payload->'assets';p:=p_payload->'palette';
 if n is null or length(n) not between 1 and 80 or s is null or e is null or e<=s or pub is null or jsonb_typeof(a) is distinct from 'object' or jsonb_typeof(p) is distinct from 'object' then raise exception 'Ungültiges Design';end if;
 if (select count(*) from jsonb_object_keys(a))>19 then raise exception 'Zu viele Grafiken';end if;
 for k,v in select key,value from jsonb_each_text(p) loop
 if k not in ('accent','secondary','background','surface','raised','navigation','input','border','text','muted','buttonText','success','warning','danger','info','common','rare','epic','legendary','progress','shadow') or v is null or v !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'Ungültige Farbe';end if;
 end loop;
 for k,v in select key,value from jsonb_each_text(a) loop
 if k not in ('logo','appIcon','background','battlepass','space','careercenter','dashboard','career','tickets','statistics','inventory','tasks','notes','solutions','projects','documents','companies','admin','settings') or v is null then raise exception 'Ungültige Grafik';end if;
 if k in ('background','battlepass') and v like 'storage:%' then
  if v !~ ('^storage:'||k||'/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]webp$') then raise exception 'Ungültiger Hintergrund-Dateipfad';end if;
  if not exists(select 1 from storage.objects o where o.bucket_id='tp-season-backgrounds'
   and o.name=substring(v from 9) and o.metadata->>'mimetype'='image/webp'
   and case when o.metadata->>'size' ~ '^[0-9]{1,10}$' then (o.metadata->>'size')::bigint between 24 and 5000000 else false end)
   then raise exception 'Hintergrunddatei fehlt oder überschreitet das Limit von 5 MB';end if;
  continue;
 end if;
 if length(v)>260000 or v !~ '^data:image/webp;base64,[A-Za-z0-9+/]+={0,2}$' then raise exception 'Ungültige Grafik';end if;
 raw:=decode(split_part(v,',',2),'base64');
 if octet_length(raw)<24 or substring(raw from 1 for 4)<>convert_to('RIFF','UTF8') or substring(raw from 9 for 4)<>convert_to('WEBP','UTF8') then raise exception 'Ungültiges WebP-Bild';end if;
 end loop;
 if p_id is null then
 if (select count(*) from tp_private.season_designs)>=24 then raise exception 'Maximal 24 gespeicherte Designs';end if;
 insert into tp_private.season_designs(name,starts,ends,published,palette,assets) values(n,s,e,pub,p,a) returning * into r;
 else
 update tp_private.season_designs set name=n,starts=s,ends=e,published=pub,palette=p,assets=a,revision=revision+1,updated_at=now() where id=p_id and revision=p_revision returning * into r;
 if not found then raise exception 'Design wurde geändert. Bitte neu laden.';end if;
 end if;
 return to_jsonb(r);
end $function$;
revoke all on function public.tp_admin_season_design(text,bigint,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.tp_admin_season_design(text,bigint,bigint,jsonb) to authenticated;

notify pgrst,'reload schema';
commit;
