/** Choosing which day's puzzle to show, and laying out the archive calendar. */
import { type PuzzleResult, archiveDays, dayKey, isArchiveDay } from "./puzzle";

/** How a day in the archive went: not played yet, solved on the day, solved late, or answered wrong. */
export type ArchiveStatus = "open" | "solved" | "late" | "missed";

export function archiveStatus(result: PuzzleResult | undefined): ArchiveStatus {
  if (!result) return "open";
  if (result.label !== "Best") return "missed";
  return result.late ? "late" : "solved";
}

export interface PuzzleChoice {
  /** The day whose puzzle to show. */
  day: string;
  /** Whether that day is a past one from the archive. */
  archive: boolean;
  /** A day was asked for but it is not in the archive, so today's puzzle is shown instead. */
  outsideArchive: boolean;
  /** The newest archive day not played yet, other than the one shown. */
  nextUnplayed: string | null;
}

/** The puzzle for `?day=` when it is a past day in the archive, otherwise today's. */
export function choosePuzzle(requested: string | null, today: Date, results: Record<string, PuzzleResult>): PuzzleChoice {
  const todayKey = dayKey(today);
  const archive = requested !== null && isArchiveDay(requested, today);
  const day = archive ? requested : todayKey;
  return {
    day,
    archive,
    outsideArchive: requested !== null && !archive && requested !== todayKey,
    nextUnplayed: archiveDays(today).find((d) => !results[d] && d !== day) ?? null,
  };
}

/** An answer as it is saved: one from the archive is marked late. */
export function answerToSave(result: PuzzleResult, archive: boolean): PuzzleResult {
  return archive ? { ...result, late: true } : result;
}

/** Archive days grouped by month (YYYY-MM), keeping their order. */
export function archiveMonths(days: string[]): [string, string[]][] {
  const byMonth = new Map<string, string[]>();
  for (const d of days) byMonth.set(d.slice(0, 7), [...(byMonth.get(d.slice(0, 7)) ?? []), d]);
  return [...byMonth.entries()];
}

/**
 * Calendar cells for a month (YYYY-MM), Monday first, with null for the blanks
 * before the 1st. Only weeks holding an archive day are kept, so the launch
 * month is not a page of greyed-out days.
 */
export function monthGrid(month: string, days: string[]): (string | null)[] {
  const [y, m] = month.split("-").map(Number);
  const inArchive = new Set(days);
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const length = new Date(y, m, 0).getDate();
  const all = [...Array<null>(lead).fill(null), ...Array.from({ length }, (_, i) => dayKey(new Date(y, m - 1, i + 1)))];
  return Array.from({ length: Math.ceil(all.length / 7) }, (_, w) => all.slice(w * 7, w * 7 + 7))
    .filter((week) => week.some((d) => d !== null && inArchive.has(d)))
    .flat();
}
