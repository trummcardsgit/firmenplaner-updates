-- Global rank artwork, independent of seasons and earned progression.
create table if not exists tp_private.prestige_icons (
 id integer primary key check (id=1),
 revision bigint not null default 1 check (revision>0),
 icons jsonb not null default '{}'::jsonb check (jsonb_typeof(icons)='object' and octet_length(icons::text)<=2401000)
);
alter table tp_private.prestige_icons enable row level security;
revoke all on table tp_private.prestige_icons from public,anon,authenticated;
insert into tp_private.prestige_icons(id) values(1) on conflict(id) do nothing;
create or replace function public.tp_prestige_icons_get(p_revision bigint default null) returns jsonb
language plpgsql stable security definer set search_path='' as $f$
declare s tp_private.prestige_icons%rowtype;
begin
 if auth.uid() is null or not tp_private.enterprise_member() then raise exception 'Access denied';end if;
 select * into strict s from tp_private.prestige_icons where id=1;
 if s.revision=p_revision then return jsonb_build_object('revision',s.revision,'unchanged',true);end if;
 return jsonb_build_object('revision',s.revision,'icons',s.icons);
end $f$;
create or replace function public.tp_admin_prestige_icons(p_revision bigint,p_icons jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare s tp_private.prestige_icons%rowtype; k text; v jsonb; img text; raw bytea; n int;
begin
 if auth.uid() is null or not tp_private.enterprise_admin() then raise exception 'Access denied';end if;
 if jsonb_typeof(p_icons) is distinct from 'object' or octet_length(p_icons::text)>2401000 then raise exception 'Ungültiges Grafikpaket';end if;
 for k,v in select key,value from jsonb_each(p_icons) loop
 if k not in ('recruit','1','2','3','4','5','6','7','8','9','10','master') or jsonb_typeof(v) is distinct from 'string' then raise exception 'Ungültiges Rangsymbol';end if;
 img:=v#>>'{}';
 if length(img)>200000 or img !~ '^data:image/webp;base64,[A-Za-z0-9+/]+={0,2}$' then raise exception 'Ungültiges WebP-Bild';end if;
 raw:=decode(split_part(img,',',2),'base64');n:=octet_length(raw);
 if n<24 or substring(raw from 1 for 4)<>convert_to('RIFF','UTF8') or substring(raw from 9 for 4)<>convert_to('WEBP','UTF8') or (get_byte(raw,4)::bigint+256*get_byte(raw,5)::bigint+65536*get_byte(raw,6)::bigint+16777216*get_byte(raw,7)::bigint)<>n-8 then raise exception 'Ungültiger WebP-Container';end if;
 end loop;
 update tp_private.prestige_icons set icons=p_icons,revision=revision+1 where id=1 and revision=p_revision returning * into s;
 if not found then raise exception 'Symbole wurden geändert. Bitte neu laden.';end if;
 return jsonb_build_object('revision',s.revision,'icons',s.icons);
end $f$;
revoke all on function public.tp_prestige_icons_get(bigint) from public,anon,authenticated;
revoke all on function public.tp_admin_prestige_icons(bigint,jsonb) from public,anon,authenticated;
grant execute on function public.tp_prestige_icons_get(bigint) to authenticated;
grant execute on function public.tp_admin_prestige_icons(bigint,jsonb) to authenticated;
