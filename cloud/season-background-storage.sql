-- RHTFLOW season artwork: large files are private Storage objects, not base64 rows.
-- Existing inline WebP assets and existing season rows remain valid.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('tp-season-backgrounds','tp-season-backgrounds',false,5000000,array['image/webp'])
on conflict (id) do update set public=false,file_size_limit=5000000,allowed_mime_types=array['image/webp'];

-- Only the currently active design is public, consistent with tp_season_branding.
create or replace function tp_private.season_background_read(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select case when auth.uid() is not null and tp_private.enterprise_admin() then true
 else storage.allow_any_operation(array['object.get_authenticated_info','object.get_authenticated']::text[])
 and exists (
  select 1 from (select assets from tp_private.season_designs
    where published and starts<=(now() at time zone 'Europe/Vienna')::date and ends>(now() at time zone 'Europe/Vienna')::date
    order by starts desc,updated_at desc,id desc limit 1) r
  where r.assets->>'background'='storage:'||p_name or r.assets->>'battlepass'='storage:'||p_name
 ) end
$$;
revoke all on function tp_private.season_background_read(text) from public,anon,authenticated;
grant execute on function tp_private.season_background_read(text) to anon,authenticated;

-- Serialize removal against the existing season save lock. Never remove referenced objects.
create or replace function tp_private.season_background_removable(p_name text) returns boolean
language plpgsql volatile security definer set search_path='' as $$
begin
 if auth.uid() is null or not tp_private.enterprise_admin() then return false;end if;
 perform pg_advisory_xact_lock(hashtextextended('tp_season_design',0));
 return not exists(select 1 from tp_private.season_designs r where r.assets->>'background'='storage:'||p_name or r.assets->>'battlepass'='storage:'||p_name);
end $$;
revoke all on function tp_private.season_background_removable(text) from public,anon,authenticated;
grant execute on function tp_private.season_background_removable(text) to authenticated;

drop policy if exists tp_season_background_read on storage.objects;
drop policy if exists tp_season_background_insert on storage.objects;
drop policy if exists tp_season_background_delete on storage.objects;
create policy tp_season_background_read on storage.objects for select to anon,authenticated
using(bucket_id='tp-season-backgrounds' and tp_private.season_background_read(name));
create policy tp_season_background_insert on storage.objects for insert to authenticated
with check(bucket_id='tp-season-backgrounds' and tp_private.enterprise_admin() and owner_id=(select auth.uid())::text
 and name ~ '^(background|battlepass)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]webp$');
create policy tp_season_background_delete on storage.objects for delete to authenticated
using(bucket_id='tp-season-backgrounds' and tp_private.season_background_removable(name));
-- No UPDATE permission for this bucket: each upload receives a new immutable UUID.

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
 if p_action='background_cleanup' then
 -- Only abandoned uploads older than a day are swept. Storage API performs the real removal.
 return coalesce((select jsonb_agg(name) from (
  select o.name from storage.objects o where o.bucket_id='tp-season-backgrounds'
   and o.created_at<now()-interval '1 day'
   and not exists(select 1 from tp_private.season_designs s where s.assets->>'background'='storage:'||o.name or s.assets->>'battlepass'='storage:'||o.name)
  order by o.created_at limit 100) q),'[]'::jsonb);
 end if;
 if p_action='get' then
 select * into r from tp_private.season_designs where id=p_id;
 if not found then raise exception 'Design nicht gefunden';end if;return to_jsonb(r);
 end if;
 perform pg_advisory_xact_lock(hashtextextended('tp_season_design',0));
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
  if v !~ ('^storage:'||k||'/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]webp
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
end $function$
) then raise exception 'Ungültiger Hintergrund-Dateipfad';end if;
  if not exists(select 1 from storage.objects o where o.bucket_id='tp-season-backgrounds'
   and o.name=substring(v from 9) and o.metadata->>'mimetype'='image/webp'
   and case when o.metadata->>'size' ~ '^[0-9]{1,10}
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
end $function$
 then (o.metadata->>'size')::bigint between 24 and 5000000 else false end)
   then raise exception 'Hintergrunddatei fehlt oder überschreitet das Limit von 5 MB';end if;
  continue;
 end if;
 if length(v)>260000 or v !~ '^data:image/webp;base64,[A-Za-z0-9+/]+={0,2}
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
end $function$
 then raise exception 'Ungültige Grafik';end if;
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
