import { describe, expect, it } from "vitest";
import fixtures from "./__fixtures__/positions.json";
import { parseCards } from "./cards";
import { applyMove, type Fixture, type GameState, stateFromFixture } from "./game";
import { canonicalOrder, legalMoves } from "./legal";

const positions = fixtures as Fixture[];

function handState(hand: string, last: string | null): GameState {
  const cards = parseCards(hand).sort((a, b) => a - b);
  return {
    hands: [cards, [], [], []],
    current: 0,
    firstMove: last === null && cards.includes(0),
    lastPlay: last === null ? null : { player: 1, cards: parseCards(last) },
    passes: 0,
    history: [],
    winner: null,
  };
}

const sorted = (text: string) => parseCards(text).sort((a, b) => a - b);

describe("legalMoves", () => {
  it("offers no moves or passes to any seat after a win under every rule combination", () => {
    for (const opening of ["three", "any"] as const) {
      for (const flush of ["rank", "suit"] as const) {
        for (const pass of ["rejoin", "out"] as const) {
          const state = handState("3d", null);
          state.hands = ["3d", "4c", "5h", "6s"].map(parseCards);
          state.rules = { opening, flush, pass };
          const final = applyMove(state, parseCards("3d"));
          expect(final.winner).toBe(0);
          for (const seat of [0, 1, 2, 3]) expect(legalMoves(final, seat)).toEqual([]);
        }
      }
    }
  });

  it("matches the Python engine on every fixture position", () => {
    for (const f of positions) {
      expect(canonicalOrder(legalMoves(stateFromFixture(f), f.current))).toEqual(f.legal);
    }
  });

  it("lets wrap-around straights open the game, and every opening move holds the 3♦", () => {
    const legal = legalMoves(handState("3d Ac 2h 4s 5d 6c 9h", null), 0);
    expect(legal).toContainEqual(sorted("Ac 2h 3d 4s 5d"));
    expect(legal).toContainEqual(sorted("2h 3d 4s 5d 6c"));
    expect(legal.every((m) => m.includes(0))).toBe(true);
  });

  it("offers wrap-around straights when leading, with no pass", () => {
    const legal = legalMoves(handState("Ac 2h 3c 4s 5h Jd Qd Kc", null), 0);
    expect(legal).toContainEqual(sorted("Ac 2h 3c 4s 5h"));
    expect(legal).toContainEqual(sorted("Jd Qd Kc Ac 2h"));
    expect(legal).not.toContainEqual([]);
  });

  it("only offers moves that beat the table, plus pass", () => {
    expect(legalMoves(handState("Jd Qc Kh As 2h 9c", "2d 3c 4h 5s 6d"), 0)).toEqual([[]]);
    const legal = legalMoves(handState("Ad 2d 3d 4d 5d 9c", "10s Js Qs Ks As"), 0);
    expect(legal).toContainEqual(sorted("Ad 2d 3d 4d 5d"));
  });
});

describe("canonicalOrder with repeats", () => {
  it("keeps identical moves next to each other", () => {
    expect(canonicalOrder([[5], [], [5]])).toEqual([[], [5], [5]]);
  });
});
