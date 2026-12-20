import { afterEach, expect, it, vi } from "vitest";
import { watchTurn } from "./turn-reporter";

afterEach(() => { vi.useRealTimers(); });

it("retries an early report and a dropped request until the turn changes", async () => {
  vi.useFakeTimers();
  const report = vi.fn().mockRejectedValueOnce(new Error("early"))
    .mockRejectedValueOnce(new TypeError("offline")).mockResolvedValue(undefined);
  const reload = vi.fn();
  const stop = watchTurn(Date.now() - 5000, 15, report, reload);
  await vi.advanceTimersByTimeAsync(4000);
  expect(report).toHaveBeenCalledTimes(3);
  expect(reload).toHaveBeenCalled();
  stop();
  await vi.advanceTimersByTimeAsync(10000);
  expect(report).toHaveBeenCalledTimes(3);
});

it("bounds the wait on a slow client clock and never overlaps requests", async () => {
  vi.useFakeTimers();
  const report = vi.fn(() => new Promise<void>(() => {}));
  const stop = watchTurn(Date.now() + 90000, 15, report, vi.fn());
  await vi.advanceTimersByTimeAsync(15000);
  expect(report).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(5000);
  expect(report).toHaveBeenCalledTimes(1);
  stop();
});
