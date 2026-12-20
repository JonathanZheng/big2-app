-- Serialize the deal, score and round transition on the room row. Keep
-- save_room_game as the versioned game + private hand writer.
create function public.commit_room_turn(
  p_room uuid, p_expected int, p_index int, p_next boolean, p_game jsonb, p_hands jsonb
) returns boolean language plpgsql set search_path = '' as $$
declare
  r public.rooms;
  previous public.room_games;
  winner int := (p_game->>'winner')::int;
  final boolean;
  leader int;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found or r.status <> 'playing' or r.game_index is distinct from p_index
     or p_index >= r.games or p_next is null then
    return false;
  end if;

  select * into previous from public.room_games where room_id = p_room for update;
  if previous.version is distinct from p_expected
     or p_next <> (previous.winner is not null)
     or (p_next and p_index + 1 >= r.games) then
    return false;
  end if;

  if not public.save_room_game(p_room, p_expected, p_game, p_hands) then
    return false;
  end if;

  if p_next then
    r.game_index := r.game_index + 1;
  end if;
  if winner is not null then
    r.wins[winner + 1] := r.wins[winner + 1] + 1;
    final := r.game_index + 1 = r.games;
    if final then
      r.status := 'finished';
    end if;
    select max(w) into leader from unnest(r.wins) w;

    -- Acquire shared players in a consistent order across concurrent rooms.
    insert into public.player_stats as t (user_id, games, wins, matches, match_wins)
    select user_id, 1, (seat = winner)::int, (final and r.games > 1)::int,
           (final and r.games > 1 and r.wins[seat + 1] = leader)::int
    from public.room_seats where room_id = p_room and user_id is not null
    order by user_id
    on conflict (user_id) do update set
      games = t.games + excluded.games, wins = t.wins + excluded.wins,
      matches = t.matches + excluded.matches, match_wins = t.match_wins + excluded.match_wins;
  end if;
  if p_next or winner is not null then
    update public.rooms set game_index = r.game_index, wins = r.wins, status = r.status where id = p_room;
  end if;
  return true;
end $$;

revoke execute on function public.commit_room_turn(uuid,int,int,boolean,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.commit_room_turn(uuid,int,int,boolean,jsonb,jsonb) to service_role;
