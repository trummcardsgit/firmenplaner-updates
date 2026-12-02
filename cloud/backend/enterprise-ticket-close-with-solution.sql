-- Close a ticket and optionally publish its solution in one transaction.
-- Existing two-argument clients remain compatible. All authorization checks remain
-- in the previously audited close and publication functions.
begin;
create or replace function public.tp_close_ticket(p_ticket bigint,p_resolution text,p_save_solution boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare body text:=trim(coalesce(p_resolution,'')); solution jsonb;
begin
 if auth.uid() is null or not tp_private.enterprise_member() then raise exception 'Access denied';end if;
 if p_save_solution is null then raise exception 'Bitte angeben, ob die Lösung übernommen werden soll.';end if;
 if p_save_solution and length(body) not between 3 and 20000 then
  raise exception 'Bitte eine Lösungsbeschreibung mit mindestens drei Zeichen eingeben.';
 end if;
 perform public.tp_close_ticket(p_ticket,body);
 if p_save_solution then
  solution:=public.tp_publish_ticket_solution(p_ticket,body);
  return jsonb_build_object('closed',true,'solution_saved',true,'solution',solution);
 end if;
 return jsonb_build_object('closed',true,'solution_saved',false);
end $$;
revoke all on function public.tp_close_ticket(bigint,text,boolean) from public,anon,authenticated;
grant execute on function public.tp_close_ticket(bigint,text,boolean) to authenticated,service_role;
notify pgrst,'reload schema';
commit;
