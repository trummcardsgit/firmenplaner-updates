-- RHTFLOW 2.2.39: shared company editing and private telephone passwords.
begin;
set local lock_timeout='4s';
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

notify pgrst,'reload schema';
commit;
