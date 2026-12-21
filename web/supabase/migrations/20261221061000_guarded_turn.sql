-- Check bot ownership under the same locks as the turn, including when a
-- heartbeat reclaimed a seat during bot simulation without changing version.
create function public.guarded_room_turn(
  p_room uuid, p_expected int, p_index int, p_next boolean, p_game jsonb, p_hands jsonb,
  p_bots boolean[], p_takeover int, p_host uuid
) returns boolean language plpgsql set search_path = '' as $$
declare
  r public.rooms;
  g public.room_games;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found or r.status <> 'playing' or r.game_index is distinct from p_index
     or r.host is distinct from p_host then return false; end if;
  perform 1 from public.room_seats where room_id = p_room order by seat for update;
  if (select array_agg(bot order by seat) from public.room_seats where room_id = p_room)
     is distinct from p_bots then return false; end if;
  select * into g from public.room_games where room_id = p_room for update;
  if not found or g.version is distinct from p_expected then return false; end if;

  if p_takeover is not null then
    if p_next or not exists (select 1 from public.room_seats where room_id = p_room
      and seat = p_takeover and user_id is not null and not bot
      and (last_seen is null or last_seen < clock_timestamp() - interval '1 minute'))
    then return false; end if;
    if g.winner is not null or g.current <> p_takeover then
      -- Invalidate racing simulations without touching a deadline or scoring twice.
      update public.room_games set version = version + 1 where room_id = p_room;
    elsif not public.commit_room_turn(p_room,p_expected,p_index,false,p_game,p_hands) then
      return false;
    end if;
    update public.room_seats set bot = true where room_id = p_room and seat = p_takeover;
    return true;
  end if;
  return public.commit_room_turn(p_room,p_expected,p_index,p_next,p_game,p_hands);
end $$;

revoke execute on function public.guarded_room_turn(uuid,int,int,boolean,jsonb,jsonb,boolean[],int,uuid) from public, anon, authenticated;
grant execute on function public.guarded_room_turn(uuid,int,int,boolean,jsonb,jsonb,boolean[],int,uuid) to service_role;
