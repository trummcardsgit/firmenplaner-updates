-- Production version: no synthetic employee.
create or replace function public.tp_profile_card_directory() returns jsonb
language plpgsql stable security definer set search_path='' as $function$
declare u uuid:=auth.uid(); result jsonb;
begin
 if u is null or not tp_private.enterprise_member() then raise exception 'Access denied';end if;
 select coalesce(jsonb_agg(jsonb_build_object(
 'user_id',m.user_id,'display_name',m.display_name,'rank',jsonb_build_object('stage',coalesce(g.stage,'normal'),'prestige',coalesce(g.prestige,0),'level',coalesce(g.level,1)),
 'cosmetics',coalesce((select jsonb_agg(jsonb_build_object('owner_id',e.owner_id,'slot',e.slot,'season_id',r.season_id,'level',r.level,'art',r.art,'name',r.name,'glyph',r.glyph,'rarity',r.rarity,'kind',r.kind,'equipped',true) order by e.slot)
 from tp_private.bp_equipped e join tp_private.bp_rewards r on r.season_id=e.season_id and r.level=e.level
 join tp_private.bp_seasons s on s.id=r.season_id and s.published
 where e.owner_id=m.user_id and e.slot in ('banner','title','frame','showcase') and e.slot=tp_private.bp_slot(r.kind)
 and coalesce((select sum(c.xp) from tp_private.bp_claims c where c.owner_id=e.owner_id and c.season_id=e.season_id),0)>=r.level*s.xp_per_level),'[]'::jsonb)
 ) order by m.display_name,m.user_id),'[]'::jsonb) into result
 from public.tp_members m left join public.tp_game_profiles g on g.owner_id=m.user_id where m.active;
 return result;
end $function$;
revoke all on function public.tp_profile_card_directory() from public,anon,authenticated;
grant execute on function public.tp_profile_card_directory() to authenticated;
