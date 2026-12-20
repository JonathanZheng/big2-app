-- Serialize competing starts and freeze the seat snapshot used by the bots.
create function public.start_room_game(p_room uuid, p_game jsonb, p_hands jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare
  s public.room_seats;
  bot_number int := 0;
begin
  perform 1 from public.rooms where id = p_room and status = 'lobby' for update;
  if not found then
    return false;
  end if;

  perform 1 from public.room_seats where room_id = p_room order by seat for update;
  if (select count(*) from public.room_seats r
      join jsonb_to_recordset(p_hands) h(seat int, user_id uuid)
        on h.seat = r.seat and h.user_id is not distinct from r.user_id
      where r.room_id = p_room) <> 4 then
    return false;
  end if;

  for s in select * from public.room_seats where room_id = p_room and user_id is null order by seat loop
    bot_number := bot_number + 1;
    update public.room_seats set bot = true, display_name = 'Bot ' || bot_number
      where room_id = p_room and seat = s.seat;
  end loop;
  if not public.save_room_game(p_room, null, p_game, p_hands) then
    raise exception 'Initial deal failed';
  end if;
  update public.rooms set status = 'playing' where id = p_room;
  return true;
end $$;

revoke execute on function public.start_room_game(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.start_room_game(uuid, jsonb, jsonb) to service_role;
