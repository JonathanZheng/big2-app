#!/usr/bin/env bash
# From web/ with local Supabase running. Use a fresh database for each run.
set -euo pipefail
db="tope_test_$$_$RANDOM"
sql() { docker exec -i supabase_db_web psql -XqAt -v ON_ERROR_STOP=1 -U postgres -d "$db" "$@"; }
docker exec supabase_db_web createdb -U postgres "$db"
trap 'docker exec supabase_db_web dropdb -U postgres "$db"' EXIT
echo 'create schema auth; create table auth.users(id uuid primary key);' | sql
sed '/-- Membership check/,$d' supabase/migrations/*online_play.sql | sql
for f in supabase/migrations/*save_room* supabase/migrations/*start_room* supabase/migrations/*commit_room* supabase/migrations/*claim_host.sql; do
  sql <"$f"
done
sql <<'SQL'
insert into auth.users select n::text::uuid from (select lpad(i::text,32,'0') n from generate_series(1,4)i)t;
insert into rooms(id,host,code,status,games) values ('00000000000000000000000000000001','00000000000000000000000000000001','TEST','playing',3);
insert into room_seats(room_id,seat,user_id,last_seen) select rooms.id,row_number() over(order by u.id)-1,u.id,case when u.id=host then now()-interval '2 minutes' else now() end from rooms,auth.users u;
SQL
claim() {
  sql -c "select claim_room_host(id, '0000000000000000000000000000000$1', '00000000000000000000000000000001') from rooms"
}
results=$( { claim 2 & claim 3 & wait; } | sort )
test "$results" = "$(printf 'f\nt')"
sql -c "update room_seats set last_seen=now() where seat=0"
test "$(claim 4)" = f
test "$(sql -c "select host <> '00000000000000000000000000000001' from rooms")" = t
sql -c "update rooms set host='00000000000000000000000000000001'"
test "$(claim 2)" = f
