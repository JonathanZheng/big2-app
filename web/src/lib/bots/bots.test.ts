import { describe, expect, it } from "vitest";
import fixtures from "@/lib/engine/__fixtures__/positions.json";
import type { Card } from "@/lib/engine/cards";
import { type Fixture, type GameState, applyMove, deal, mulberry32, stateFromFixture } from "@/lib/engine/game";
import { legalMoves } from "@/lib/engine/legal";
import type { ModelClient } from "@/lib/model/client";
import { botMove, modelMove } from "./bots";
import { greedyMove } from "./greedy";
import { smartMove } from "./smart";

const positions = fixtures as Fixture[];
const key = (cards: Card[]) => [...cards].sort((a, b) => a - b).join(",");

function agreement(bot: (s: GameState, p: number) => Card[], expected: (f: Fixture) => Card[]) {
  let same = 0;
  for (const f of positions) {
    const state = stateFromFixture(f);
    const move = bot(state, f.current);
    expect(legalMoves(state, f.current).map(key)).toContain(key(move));
    if (key(move) === key(expected(f))) same++;
  }
  console.info(`agreement ${same}/${positions.length}`);
  return same / positions.length;
}

function playOut(bot: (s: GameState, p: number) => Card[], seed: number): number {
  let state = deal(mulberry32(seed));
  while (state.winner === null) state = applyMove(state, bot(state, state.current));
  return state.winner;
}

describe("greedyMove", () => {
  it("plays legal moves and agrees with the Python greedy bot on at least 95% of positions", () => {
    expect(agreement(greedyMove, (f) => f.greedy)).toBeGreaterThanOrEqual(0.95);
  });

  it("finishes 50 games between four greedy bots", () => {
    for (let seed = 0; seed < 50; seed++) expect(playOut(greedyMove, seed)).toBeGreaterThanOrEqual(0);
  });
});

describe("smartMove", () => {
  it("plays legal moves and agrees with the Python Smart bot on at least 95% of positions", () => {
    expect(agreement(smartMove, (f) => f.smart)).toBeGreaterThanOrEqual(0.95);
  });

  it("finishes 50 games between four Smart bots", () => {
    for (let seed = 0; seed < 50; seed++) expect(playOut(smartMove, seed)).toBeGreaterThanOrEqual(0);
  });
});

/** Seat 0 to answer seat 3's play, mid game. */
const answering = (hands: Card[][], last: Card[]): GameState => ({
  hands, current: 0, firstMove: false, lastPlay: { player: 3, cards: last }, passes: 0, history: [{ player: 3, cards: last }], winner: null,
});

describe("bot choices in set positions", () => {
  it("greedy goes out with its whole hand rather than pass a low play when an opponent is close to out", () => {
    // Seat 0 holds three 5s against three 4s; seat 1 has two cards left.
    const state = answering([[8, 9, 10], [44, 45], [30, 31, 32, 33, 34], [40, 41]], [4, 5, 6]);
    expect(greedyMove(state, 0)).toEqual([8, 9, 10]);
  });

  it("smart keeps its straight flush rather than answer a four of a kind", () => {
    // Four 3s with a 4 on the table; seat 0 could beat it with 5 to 9 of spades.
    const flush = [11, 15, 19, 23, 27];
    const state = answering([[...flush, 48], [44, 45, 46], [30, 31, 32], [40, 41]], [0, 1, 2, 3, 4]);
    expect(legalMoves(state, 0).map(key)).toContain(key(flush));
    expect(smartMove(state, 0)).toEqual([]);
  });
});

describe("botMove", () => {
  it("refuses hard difficulty without the model", async () => {
    const state = deal(mulberry32(3));
    await expect(botMove("hard", state, state.current, null)).rejects.toThrow("model unavailable");
  });

  it("uses the easy and medium bots without the model", async () => {
    const state = deal(mulberry32(3));
    expect(await botMove("easy", state, state.current, null)).toEqual(greedyMove(state, state.current));
    expect(await botMove("medium", state, state.current, null)).toEqual(smartMove(state, state.current));
  });
});

describe("modelMove and the hard bot", () => {
  const state = deal(mulberry32(11));
  const client = (scores: number[]) =>
    ({ score: async () => ({ moves: [[1], [2], [3]], scores: Float32Array.from(scores) }) }) as unknown as ModelClient;

  it("plays the model's highest-scoring move, the first on a tie", async () => {
    await expect(modelMove(client([0.1, 0.9, 0.5]), state, 0)).resolves.toEqual([2]);
    await expect(modelMove(client([0.9, 0.1, 0.9]), state, 0)).resolves.toEqual([1]);
  });

  it("needs the model for hard bots", async () => {
    await expect(botMove("hard", state, 0, null)).rejects.toThrow("model unavailable");
    await expect(botMove("hard", state, 0, client([0, 0, 1]))).resolves.toEqual([3]);
  });
});

for (const opening of ["three", "any"] as const) {
  for (const flush of ["rank", "suit"] as const) {
    for (const pass of ["rejoin", "out"] as const) {
      describe(`winning plays under ${opening}/${flush}/${pass}`, () => {
        const lead = (hand: Card[]): GameState => ({
          ...answering([hand, [7], [30, 31], [40, 41]], []),
          lastPlay: null, history: [], rules: { opening, flush, pass },
        });

        it("greedy leads the winning full house", () => {
          const house = lead([4, 5, 6, 44, 45]);
          expect(applyMove(house, greedyMove(house, 0)).winner).toBe(0);
        });

        it("smart plays a winning straight flush over quads", () => {
          const reply = answering([[11, 15, 19, 23, 27], [7], [30, 31], [40, 41]], [0, 1, 2, 3, 4]);
          reply.rules = { opening, flush, pass };
          expect(applyMove(reply, smartMove(reply, 0)).winner).toBe(0);
        });

        for (const bot of [greedyMove, smartMove]) {
          it(`${bot.name} forces the last lead with the highest single`, () => {
            let state = lead([4, 51]);
            expect(bot(state, 0)).toEqual([51]);
            state = applyMove(state, [51]);
            for (let i = 0; i < 3; i++) {
              expect(legalMoves(state, state.current)).toEqual([[]]);
              state = applyMove(state, []);
            }
            expect(applyMove(state, bot(state, 0)).winner).toBe(0);
          });

          it(`${bot.name} prefers a winning pair and respects legal openings`, () => {
            expect(bot(lead([48, 51]), 0)).toEqual([48, 51]);
            expect(bot(lead([4, 50]), 0)).toEqual([4]);
            expect(bot({ ...lead([0, 51]), firstMove: true }, 0)).toEqual([opening === "three" ? 0 : 51]);
          });
        }
      });
    }
  }
}
