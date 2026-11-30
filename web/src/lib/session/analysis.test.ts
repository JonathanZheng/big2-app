import { describe, expect, it } from "vitest";
import type { Card } from "@/lib/engine/cards";
import { type GameState, applyMove, deal, mulberry32 } from "@/lib/engine/game";
import { legalMoves } from "@/lib/engine/legal";
import { type GameAnalysis, analyseGame, summariseAnalyses } from "./analysis";

/** Play a whole game where every seat plays its first legal non-pass move (or passes). */
function finishedGame(seed: number): GameState {
  let state = deal(mulberry32(seed));
  while (state.winner === null) {
    const legal = legalMoves(state, state.current);
    state = applyMove(state, legal.find((m) => m.length > 0) ?? []);
  }
  return state;
}

describe("analyseGame", () => {
  it("labels every decision of the seat and sorts slips by kind", async () => {
    const game = finishedGame(4);
    // A scorer that always prefers passing, then fewer cards.
    const score = async (state: GameState, player: number) => {
      const moves = legalMoves(state, player);
      return { moves, scores: Float32Array.from(moves.map((m: Card[]) => (m.length === 0 ? 1 : -0.2 * m.length))) };
    };
    const a = await analyseGame(game, 0, score);
    const decisions = game.history.filter((p) => p.player === 0).length;
    expect(a.moves).toBe(decisions);
    expect(a.best + a.good + a.inaccuracies + a.mistakes + a.blunders).toBe(decisions);
    // Every first-legal play when a pass was available counts as playing instead of passing.
    expect(a.playedInstead).toBeGreaterThan(0);
    expect(a.passedInstead).toBe(0);
  });
});

describe("summariseAnalyses", () => {
  const a = (over: Partial<GameAnalysis>): GameAnalysis => ({
    moves: 10, best: 6, good: 2, inaccuracies: 1, mistakes: 1, blunders: 0,
    passedInstead: 0, playedInstead: 1, otherPlay: 1, ...over,
  });

  it("returns nothing when no game has been analysed", () => {
    expect(summariseAnalyses([])).toBeNull();
  });

  it("averages slips per game, counts top-choice moves and finds the commonest slip", () => {
    const s = summariseAnalyses([a({}), a({ blunders: 2, mistakes: 0, passedInstead: 3, playedInstead: 0, otherPlay: 0 })])!;
    expect(s).toMatchObject({ games: 2, moves: 20, best: 12, perGame: { inaccuracies: 1, mistakes: 0.5, blunders: 1 } });
    expect(s.commonestSlip).toBe("passedInstead");
    expect(s.recentSlips).toEqual([2, 3]);
  });
});

describe("analyseGame slips", () => {
  it("counts passes and smaller plays when the bot wanted the biggest play", async () => {
    const game = finishedGame(4);
    // A scorer that prefers more cards and likes passing least.
    const score = async (state: GameState, player: number) => {
      const moves = legalMoves(state, player);
      return { moves, scores: Float32Array.from(moves.map((m: Card[]) => (m.length === 0 ? -3 : m.length))) };
    };
    const a = await analyseGame(game, 0, score);
    expect(a.playedInstead).toBe(0);
    expect(a.passedInstead + a.otherPlay).toBe(a.inaccuracies + a.mistakes + a.blunders);
  });

  it("counts a different play when the bot wanted another play", async () => {
    // A scorer that always wants the last play it lists and never a pass.
    const score = async (state: GameState, player: number) => {
      const moves = legalMoves(state, player);
      return { moves, scores: Float32Array.from(moves.map((m: Card[], i) => (m.length === 0 ? -50 : i))) };
    };
    const a = await analyseGame(finishedGame(4), 0, score);
    expect(a.otherPlay).toBeGreaterThan(0);
  });

  it("skips moves the scorer does not list", async () => {
    const a = await analyseGame(finishedGame(4), 0, async () => ({ moves: [], scores: new Float32Array() }));
    expect(a.moves).toBe(0);
  });
});

describe("analyseGame tallies", () => {
  it("counts each label and each kind of slip exactly", async () => {
    // Seat 0 passes on every other decision where it may, so it has passes and plays to judge.
    let state = deal(mulberry32(4));
    let turns = 0;
    while (state.winner === null) {
      const legal = legalMoves(state, state.current);
      const pass = state.current === 0 && legal.some((m) => m.length === 0) && turns++ % 2 === 0;
      state = applyMove(state, pass ? [] : legal.find((m) => m.length > 0) ?? []);
    }
    const final = state;

    // Scores that give the played move this label against a best move scored 0.8.
    const LABELS = ["Best", "Good", "Inaccuracy", "Mistake", "Blunder"] as const;
    const SCORE = { Best: 0.8, Good: 0.78, Inaccuracy: 0.72, Mistake: 0.6, Blunder: -1 };
    const expected: GameAnalysis = {
      moves: 0, best: 0, good: 0, inaccuracies: 0, mistakes: 0, blunders: 0, passedInstead: 0, playedInstead: 0, otherPlay: 0,
    };
    const field = { Best: "best", Good: "good", Inaccuracy: "inaccuracies", Mistake: "mistakes", Blunder: "blunders" } as const;
    const key = (cards: Card[]) => [...cards].sort((a, b) => a - b).join(",");

    const score = async (s: GameState, player: number) => {
      const moves = legalMoves(s, player);
      const played = final.history[s.history.length].cards;
      const chosen = moves.findIndex((m) => key(m) === key(played));
      // The bot's choice alternates between a pass and another play, when there is one.
      const others = moves.filter((_, i) => i !== chosen);
      const wantPass = expected.moves % 2 === 0;
      const alt = others.find((m) => (m.length === 0) === wantPass) ?? others[0];
      const label = alt ? LABELS[expected.moves % LABELS.length] : "Best";
      expected.moves += 1;
      expected[field[label]] += 1;
      if (label !== "Best" && label !== "Good") {
        if (played.length === 0) expected.passedInstead += 1;
        else if (alt.length === 0) expected.playedInstead += 1;
        else expected.otherPlay += 1;
      }
      const scores = moves.map((m): number => (m === alt ? (label === "Best" ? -1 : 0.8) : -1));
      scores[chosen] = SCORE[label];
      return { moves, scores: Float32Array.from(scores) };
    };

    expect(await analyseGame(final, 0, score)).toEqual(expected);
    // The game reaches every counter, so none of them passes by being zero on both sides.
    for (const [name, n] of Object.entries(expected)) expect(n, name).toBeGreaterThan(0);
  });
});

describe("analyseGame under pass and stay out", () => {
  it("does not score passes made for a seat that was out of the trick", async () => {
    let state = deal(mulberry32(9), { opening: "three", flush: "rank", pass: "out" });
    while (state.winner === null) {
      const legal = legalMoves(state, state.current);
      // Seat 0 passes whenever it may, so it is often out.
      state = applyMove(state, state.current === 0 && legal[0].length === 0 ? [] : legal.find((m) => m.length > 0) ?? []);
    }
    const scored: number[] = [];
    const score = async (s: GameState, player: number) => {
      scored.push(s.history.length);
      const moves = legalMoves(s, player);
      return { moves, scores: Float32Array.from(moves.map(() => 0)) };
    };
    const a = await analyseGame(state, 0, score);
    const mine = state.history.filter((p) => p.player === 0).length;
    expect(a.moves).toBe(scored.length);
    expect(a.moves).toBeLessThan(mine);
  });
});
