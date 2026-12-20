/* eslint-disable @typescript-eslint/no-require-imports -- standalone CommonJS test uses NODE_PATH */
// Run with node and pg on NODE_PATH against a fresh, disposable PostgreSQL cluster.
// Set PGHOST, PGPORT and PGUSER. Creates the minimal Supabase roles and schema.
const { Pool } = require("pg");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const pool = new Pool();
const sql = async (query, params) => (await pool.query(query, params)).rows;
const migration = name => readFileSync(`${__dirname}/../migrations/${name}.sql`, "utf8");

async function run() {
  await sql(`create schema auth;
    create table auth.users (id uuid primary key);
    create role anon; create role authenticated; create role service_role;
    insert into auth.users values (gen_random_uuid());`);
  await sql(migration("20261031000000_online_play").split("-- Membership check")[0]);
  await sql(migration("20261112000000_save_room_game"));
  await sql(migration("20261221043100_start_room_game"));
  await sql(migration("20261221053100_commit_room_turn"));
  await sql(readFileSync(`${__dirname}/start_room_game.sql`, "utf8"));
  const [{id: host}] = await sql("select id from auth.users");
  async function create(code, games, openingWinner = null) {
    const [{ id }] = await sql(`insert into rooms (code,host,status,games)
      select $1,id,'lobby',$2 from auth.users returning id`, [code, games]);
    await sql("insert into room_seats(room_id,seat,user_id) select $1,n,case when n=0 then id end from auth.users, generate_series(0,3) n", [id]);
    assert.equal(await turn(id, null, 0, false, openingWinner), true);
    return id;
  }
  async function turn(id, version, index, next, winner) {
    const game = {current: 0, first_move: false, passes: 0, history: [], counts: [1,1,1,1], winner};
    const hands = [0,1,2,3].map(seat => ({seat, user_id: seat === 0 ? host : null, cards: [winner === null ? 1 : 2]}));
    if (version === null) {
      const [row] = await sql("select start_room_game($1,$2,$3) ok", [id, game, JSON.stringify(hands)]);
      return row.ok;
    }
    const [row] = await sql("select commit_room_turn($1,$2,$3,$4,$5,$6) ok",
      [id, version, index, next, game, JSON.stringify(hands)]);
    return row.ok;
  }
  const a = await create("A", 3);
  await sql("alter table player_stats add constraint interrupt check (games = 0)");
  await assert.rejects(turn(a, 0, 0, false, 0), {code: "23514"});
  assert.deepEqual(await sql(`select version,winner,wins,cards from rooms r
    join room_games g on g.room_id=r.id join room_hands h on h.room_id=r.id where h.seat=0`),
    [{version: 0, winner: null, wins: [0,0,0,0], cards: [1]}]);
  await sql("alter table player_stats drop constraint interrupt");
  const race = async fn => assert.deepEqual((await Promise.all([fn(), fn()])).sort(), [false,true]);
  await race(() => turn(a, 0, 0, false, 0));
  await race(() => turn(a, 1, 0, true, null));
  assert.equal(await turn(a, 1, 1, false, 0), false);
  assert.equal(await turn(a, 2, 0, false, 0), false);
  assert.equal(await turn(a, 2, 1, false, 1), true);
  // An all-bot NEXT can finish immediately, with three tied leaders.
  assert.equal(await turn(a, 3, 1, true, 2), true);
  assert.deepEqual(await sql("select game_index,status,wins from rooms"),
    [{game_index: 2,status: "finished",wins: [1,1,1,0]}]);
  await sql("update rooms set status='playing'");
  assert.equal(await turn(a, 4, 2, true, null), false);
  const b = await create("B", 1), c = await create("C", 1);
  assert.deepEqual(await Promise.all([b,c].map(id => turn(id, 0, 0, false, 0))), [true,true]);
  assert.deepEqual(await sql("select games,wins,matches,match_wins from player_stats"),
    [{games: 5,wins: 3,matches: 1,match_wins: 1}]);
  const d = await create("D", 1, 2);
  assert.deepEqual(await sql("select status,wins from rooms where id=$1", [d]),
    [{status: "finished", wins: [0,0,1,0]}]);
  assert.deepEqual(await sql("select games,wins from player_stats"), [{games: 6,wins: 3}]);
}
run().finally(() => pool.end());
