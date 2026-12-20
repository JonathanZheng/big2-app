-- Run against a migrated test database.
begin;
do $$
declare
  uid uuid := gen_random_uuid();
  rid uuid := gen_random_uuid();
  game jsonb := '{"current":0,"first_move":true,"passes":0,"history":[],"counts":[1,1,1,1]}';
  hands jsonb;
begin
  insert into auth.users(id) values (uid);
  insert into public.rooms(id, code, host) values (rid, rid::text, uid);
  insert into public.room_seats(room_id, seat, user_id)
    select rid, n, case when n = 0 then uid end from generate_series(0,3) n;
  select jsonb_agg(jsonb_build_object('seat', seat, 'user_id', user_id, 'cards', array[seat]) order by seat)
    into hands from public.room_seats where room_id = rid;

  begin
    perform public.start_room_game(rid, game, hands #- '{3,cards}');
    raise exception 'Missing cards should fail';
  exception when not_null_violation then
    null;
  end;
  assert (select status = 'lobby' from public.rooms where id = rid);
  assert not exists (select from public.room_seats where room_id = rid and bot);
  assert not exists (select from public.room_games where room_id = rid);
  assert not public.start_room_game(rid, game, hands #- '{0,user_id}');
  assert public.start_room_game(rid, game, hands);
  assert not public.start_room_game(rid, game || '{"current":2}', hands);
  assert (select current = 0 from public.room_games where room_id = rid);
  assert (select status = 'playing' from public.rooms where id = rid);
  assert (select count(*) = 4 from public.room_hands where room_id = rid);
  assert (select count(*) = 3 from public.room_seats where room_id = rid and bot and display_name = 'Bot ' || seat);
end $$;
rollback;
