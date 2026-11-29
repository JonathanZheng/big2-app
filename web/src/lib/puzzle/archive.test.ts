import { describe, expect, it } from "vitest";
import { answerToSave, archiveMonths, archiveStatus, choosePuzzle, monthGrid } from "./archive";
import { PUZZLE_LAUNCH, type PuzzleResult, archiveDays } from "./puzzle";

const best: PuzzleResult = { cards: [1], label: "Best" };
const today = new Date(2026, 10, 5); // 5 Nov 2026; the archive is 31 Oct to 4 Nov

describe("archiveStatus", () => {
  it("marks a day open, solved, solved late or missed", () => {
    expect(archiveStatus(undefined)).toBe("open");
    expect(archiveStatus(best)).toBe("solved");
    expect(archiveStatus({ ...best, late: true })).toBe("late");
    expect(archiveStatus({ cards: [1], label: "Good" })).toBe("missed");
    expect(archiveStatus({ cards: [1], label: "Blunder", late: true })).toBe("missed");
  });
});

describe("choosePuzzle", () => {
  it("shows today's puzzle when no day is asked for", () => {
    expect(choosePuzzle(null, today, {})).toEqual({ day: "2026-11-05", archive: false, outsideArchive: false, nextUnplayed: "2026-11-04" });
  });

  it("shows a past day from the archive", () => {
    const choice = choosePuzzle("2026-11-02", today, {});
    expect(choice).toMatchObject({ day: "2026-11-02", archive: true, outsideArchive: false });
  });

  it("falls back to today, with a notice, for a day outside the archive", () => {
    for (const asked of ["2026-11-06", "2026-10-30", "2026-02-30", "yesterday", ""]) {
      expect(choosePuzzle(asked, today, {})).toMatchObject({ day: "2026-11-05", archive: false, outsideArchive: true });
    }
  });

  it("asking for today by date is not treated as outside the archive", () => {
    expect(choosePuzzle("2026-11-05", today, {})).toMatchObject({ day: "2026-11-05", archive: false, outsideArchive: false });
  });

  it("offers the newest unplayed archive day other than the one shown", () => {
    expect(choosePuzzle("2026-11-04", today, {}).nextUnplayed).toBe("2026-11-03");
    const played = { "2026-11-04": best, "2026-11-03": { cards: [1], label: "Mistake" } as PuzzleResult };
    expect(choosePuzzle(null, today, played).nextUnplayed).toBe("2026-11-02");
    const all = Object.fromEntries(archiveDays(today).map((d) => [d, best]));
    expect(choosePuzzle(null, today, all).nextUnplayed).toBeNull();
    expect(choosePuzzle(null, new Date(2026, 9, 31), {}).nextUnplayed).toBeNull(); // launch day
  });
});

describe("answerToSave", () => {
  it("marks an archive answer late and leaves today's as it is", () => {
    expect(answerToSave(best, true)).toEqual({ ...best, late: true });
    expect(answerToSave(best, false)).toBe(best);
  });
});

describe("archiveMonths", () => {
  it("groups days by month, newest first", () => {
    const days = archiveDays(new Date(2026, 11, 2)); // 1 Dec back to launch
    expect(archiveMonths(days).map(([m, ds]) => [m, ds.length, ds[0]])).toEqual([
      ["2026-12", 1, "2026-12-01"],
      ["2026-11", 30, "2026-11-30"],
      ["2026-10", 1, PUZZLE_LAUNCH],
    ]);
    expect(archiveMonths([])).toEqual([]);
  });
});

describe("monthGrid", () => {
  it("starts on Monday with blanks before the 1st", () => {
    // 1 Nov 2026 is a Sunday: six blanks, then 30 days over six weeks.
    const days = Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, "0")}`);
    const grid = monthGrid("2026-11", days);
    expect(grid.slice(0, 7)).toEqual([null, null, null, null, null, null, "2026-11-01"]);
    expect(grid).toHaveLength(36);
    expect(grid.at(-1)).toBe("2026-11-30");
  });

  it("has no blanks when the 1st is a Monday", () => {
    // 1 Feb 2027 is a Monday and February has 28 days: exactly four weeks.
    const days = Array.from({ length: 28 }, (_, i) => `2027-02-${String(i + 1).padStart(2, "0")}`);
    const grid = monthGrid("2027-02", days);
    expect(grid[0]).toBe("2027-02-01");
    expect(grid).toHaveLength(28);
    expect(grid).not.toContain(null);
  });

  it("keeps only the weeks with an archive day", () => {
    // Launch month: only the week of 26 to 31 Oct holds a puzzle.
    expect(monthGrid("2026-10", [PUZZLE_LAUNCH])).toEqual(
      ["2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31"],
    );
    // Current month: weeks after yesterday are dropped, the rest of its week stays.
    const grid = monthGrid("2026-11", ["2026-11-04", "2026-11-03", "2026-11-02", "2026-11-01"]);
    expect(grid).toHaveLength(14);
    expect(grid.at(-1)).toBe("2026-11-08");
    expect(monthGrid("2026-11", [])).toEqual([]);
  });
});
