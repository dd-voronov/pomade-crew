import { afterEach, expect, it, vi } from "vitest";

import { memoryLine, memoryLog } from "./memoryLog.ts";

afterEach(() => void vi.useRealTimers());

it("says what the Mac holds for the process, and says so where it can't be known", async () => {
  expect(await memoryLine(async () => "351 MB")).toMatch(/^memory: 351 MB in all, \d+ MB not in swap; JavaScript \d+ of \d+ MB, beside it \d+ MB; up [\d.]+ h$/);
  expect(await memoryLine(async () => undefined)).toMatch(/^memory: unknown in all/);
});

it.runIf(process.platform === "darwin")("reads the footprint from macOS", async () => {
  expect(await memoryLine()).toMatch(/^memory: [\d.]+ [KMG]B in all/);
}, 30_000);

it("writes a line soon after the start and one each hour", async () => {
  vi.useFakeTimers();
  const said: string[] = [];
  memoryLog((words) => said.push(words));
  const lines = (count: number) => vi.waitFor(() => expect(said).toHaveLength(count), { timeout: 20_000 });
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  await lines(1);
  await vi.advanceTimersByTimeAsync(60 * 60_000);
  await lines(2);
}, 60_000);
