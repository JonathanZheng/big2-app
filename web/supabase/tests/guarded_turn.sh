#!/usr/bin/env bash
# From web/ with local Supabase running. Use a fresh database for each run.
set -euo pipefail
db="tope_test_$$_$RANDOM"
sql() { docker exec -i supabase_db_web psql -XqAt -v ON_ERROR_STOP=1 -U postgres -d "$db" "$@"; }
docker exec supabase_db_web createdb -U postgres "$db"
trap 'docker exec supabase_db_web dropdb -U postgres "$db"' EXIT
echo 'create schema auth; create table auth.users(id uuid primary key);' | sql
sed '/-- Membership check/,$d' supabase/migrations/*online_play.sql | sql
for f in supabase/migrations/*save_room* supabase/migrations/*start_room* supabase/migrations/*commit_room* supabase/migrations/*guarded_turn.sql; do
  sql <"$f"
done
sql <<'SQL'
insert into auth.users select n::text::uuid from (select lpad(i::text,32,'0') n from generate_series(1,4)i)t;
insert into rooms(id,host,code,status,games) values ('00000000000000000000000000000001','00000000000000000000000000000001','TEST','playing',3);
insert into room_seats(room_id,seat,user_id,last_seen) select rooms.id,row_number() over(order by u.id)-1,u.id,case when u.id=host then now()-interval '2 minutes' else now() end from rooms,auth.users u;
SQL
sql <<'SQL'
insert into room_games(room_id,current,first_move,counts,turn_deadline)
select id,1,false,'{1,1,1,1}','2020-01-01' from rooms;
create function attempt() returns boolean language sql as $$
  select guarded_room_turn(id,0,0,false,
    '{"current":1,"first_move":false,"passes":0,"history":[],"counts":[0,1,1,1],"winner":0}',
    (select jsonb_agg(jsonb_build_object('seat',seat,'user_id',user_id,'cards',array[1])) from room_seats),
    array[false,false,false,false],0,host) from rooms
$$;
SQL
results=$( { sql -c 'select attempt()' & sql -c 'select attempt()' & wait; } | sort )
test "$results" = "$(printf 'f\nt')"
test "$(sql -c "select version=1 and turn_deadline='2020-01-01' and winner is null from room_games")" = t
sql <<'SQL'
update room_games set version=0,current=0;
update room_seats set bot=false,last_seen=now() where seat=0;
SQL
test "$(sql -c 'select attempt()')" = f
sql <<'SQL'
update room_seats set last_seen=now()-interval '2 minutes' where seat=0;
create function fail_write() returns trigger language plpgsql as $$
begin raise exception 'injected'; end $$;
create trigger fail before update on room_seats for each row execute function fail_write();
SQL
failure=$(sql -c "select attempt()" 2>&1 || true)
[[ "$failure" == *injected* ]]
test "$(sql -c 'select version=0 and winner is null from room_games')" = t
test "$(sql -c 'select not bot from room_seats where seat=0')" = t
test "$(sql -c 'select count(*) from player_stats')" = 0
sql -c 'drop trigger fail on room_seats'
test "$(sql -c 'select attempt()')" = t
test "$(sql -c 'select wins[1]=1 from rooms')" = t
test "$(sql -c 'select bot from room_seats where seat=0')" = t
