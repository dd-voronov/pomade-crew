/** One log reader for every core of the process. */

import { expect, it } from "vitest";
import type { PrivacyLogRun } from "./appDataWatch";
import { sharedPrivacyLog } from "./sharedPrivacyLog";

function reader() {
  const runs: { heard: Parameters<PrivacyLogRun>[0]; stopped: boolean }[] = [];
  const run: PrivacyLogRun = (heard) => {
    const mine = { heard, stopped: false };
    runs.push(mine);
    return { stop: () => void (mine.stopped = true) };
  };
  return { runs, run };
}
const ear = () => {
  const lines: string[] = [];
  return { lines, line: (text: string) => void lines.push(text), ended: () => void lines.push("ended") };
};

it("runs one program for all, from the first that listens to the last", () => {
  const { runs, run } = reader();
  const [a, b] = [ear(), ear()];
  const first = sharedPrivacyLog("log-a", run)(a);
  const second = sharedPrivacyLog("log-a", run)(b);
  expect(runs).toHaveLength(1);
  runs[0]?.heard.line("one");
  first.stop();
  first.stop();
  expect(runs[0]?.stopped).toBe(false);
  runs[0]?.heard.line("two");
  second.stop();
  expect(runs[0]?.stopped).toBe(true);
  expect([a.lines, b.lines]).toEqual([["one"], ["one", "two"]]);
  sharedPrivacyLog("log-a", run)(a).stop();
  expect(runs).toHaveLength(2);
});

it("tells each when the program ends, and starts another for the next", () => {
  const { runs, run } = reader();
  const [a, b, c] = [ear(), ear(), ear()];
  sharedPrivacyLog("log-b", run)(a);
  sharedPrivacyLog("log-b", run)(b);
  runs[0]?.heard.ended();
  expect([a.lines, b.lines]).toEqual([["ended"], ["ended"]]);
  sharedPrivacyLog("log-b", run)(c).stop();
  expect(runs.map(({ stopped }) => stopped)).toEqual([false, true]);
});
