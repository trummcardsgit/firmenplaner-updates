do $verify$
declare u uuid:=gen_random_uuid(); sess uuid:=gen_random_uuid(); inviter uuid; r jsonb; orig jsonb; rev bigint; img text:='data:image/webp;base64,UklGRsQAAABXRUJQVlA4WAoAAAACAAAAAwAAAwAAQU5JTQYAAAAAAAAAAABBTk1GSgAAAAAAAAAAAAMAAAMAAJYAAAJWUDggMgAAADABAJ0BKgQABAABQCYloAADcAD+8ut///mwP/bz/wR6Af//0uD//pcH//S4P/SkAAAAQU5NRkYAAAAAAAAAAAADAAADAACWAAAAVlA4IC4AAAA0AQCdASoEAAQAAAAmJaAAA3AA/vtV4///S4P/+lwf/9Lg/9Lg//rV5Vesq6AA';
begin
 begin
 select user_id into strict inviter from public.tp_members where active limit 1;
 insert into public.tp_invites(email,invited_by,status) values(u::text||'@example.invalid',inviter,'pending');
 insert into auth.users(id,email) values(u,u::text||'@example.invalid');
 insert into public.tp_members(user_id,display_name,active) values(u,'CI prestige icons',true) on conflict(user_id) do update set active=true;
 insert into auth.sessions(id,user_id,aal) values(sess,u,'aal2');
 insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at) values(gen_random_uuid(),u,'totp','verified',now(),now());
 perform set_config('request.jwt.claim.sub',u::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'aal','aal2','session_id',sess,'amr',jsonb_build_array(jsonb_build_object('method','totp','timestamp',extract(epoch from now())::bigint)))::text,true);
 if not tp_private.enterprise_member() then raise exception 'Fixture MFA failed';end if;
 orig:=public.tp_prestige_icons_get();rev:=(orig->>'revision')::bigint;
 begin perform public.tp_admin_prestige_icons(rev,'{}');raise exception 'Nonadmin write allowed';exception when raise_exception then if sqlerrm<>'Access denied' then raise;end if;end;
 insert into public.tp_app_admins(user_id) values(u);
 r:=public.tp_admin_prestige_icons(rev,jsonb_build_object('recruit',img,'10',img,'master',img));
 if r->'icons'->>'recruit' is distinct from img or (r->>'revision')::bigint<>rev+1 then raise exception 'Save failed';end if;
 if public.tp_prestige_icons_get(rev+1)->>'unchanged' is distinct from 'true' then raise exception 'Revision check failed';end if;
 begin perform public.tp_admin_prestige_icons(rev,'{}');raise exception 'Stale write allowed';exception when raise_exception then if sqlerrm<>'Symbole wurden geändert. Bitte neu laden.' then raise;end if;end;
 begin perform public.tp_admin_prestige_icons(rev+1,jsonb_build_object('evil','https://example.invalid/x'));raise exception 'Unexpected key allowed';exception when raise_exception then if sqlerrm<>'Ungültiges Rangsymbol' then raise;end if;end;
 begin perform public.tp_admin_prestige_icons(rev+1,jsonb_build_object('1','data:image/svg+xml;base64,AAAA'));raise exception 'Unexpected format allowed';exception when raise_exception then if sqlerrm<>'Ungültiges WebP-Bild' then raise;end if;end;
 r:=public.tp_admin_prestige_icons(rev+1,'{}');
 if r->'icons'<>'{}'::jsonb then raise exception 'Reset failed';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'aal','aal1')::text,true);
 begin perform public.tp_prestige_icons_get();raise exception 'MFA bypass';exception when raise_exception then if sqlerrm<>'Access denied' then raise;end if;end;
 raise sqlstate 'PT901' using message='rollback test records';
 exception when sqlstate 'PT901' then null;
 end;
end $verify$;
