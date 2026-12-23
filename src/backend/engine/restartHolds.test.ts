import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type GroupHold, groupHold } from "./restartHolds.ts";

const LANES = ["firstmate", "t-1", "t-2"];
let folder = "";
beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), "crew-hold-test-"))));
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const file = (): string => join(folder, "group", "crew-restart.json");
const start = (pomadeRun: string, lanes = LANES): GroupHold => {
  const hold = groupHold({ file: file(), pomadeRun, say: () => {} });
  hold.begin(lanes);
  return hold;
};
const held = (hold: GroupHold): string[] => LANES.filter((lane) => hold.holds(lane));

describe("what waits after a restart", () => {
  it("is all when Pomade was closed, and nothing when only Crew restarted", () => {
    start("run-1").goOn();
    expect(held(start("run-1"))).toEqual([]);
    expect(held(start("run-2"))).toEqual(LANES);
  });

  it("still waits when Crew restarts before the Owner went on", () => {
    start("run-1").goOn("t-1");
    expect(held(start("run-1"))).toEqual(["firstmate", "t-2"]);
  });

  it("does not hold work that is new in this run, and forgets work that is closed", () => {
    start("run-1", ["firstmate", "t-1"]);
    expect(held(start("run-1"))).toEqual(["firstmate", "t-1"]);
    expect(held(start("run-1", ["firstmate"]))).toEqual(["firstmate"]);
  });

  it("is all when the file cannot be read", () => {
    start("run-1").goOn();
    writeFileSync(file(), "{");
    expect(held(start("run-1"))).toEqual(LANES);
  });

  it("ends for the one the Owner acted on, at once and in the file", () => {
    start("run-1").release("firstmate");
    expect(JSON.parse(readFileSync(file(), "utf8"))).toEqual({ pomadeRun: "run-1", waiting: ["t-1", "t-2"] });
  });

  it("is let go before the engine is told to go on", () => {
    const hold = start("run-1");
    const goOn = vi.fn(() => expect(held(hold)).toEqual(["firstmate", "t-2"]));
    hold.attach({ goOn, waiting: () => [{ lane: "t-2", crashed: false }] });
    hold.goOn("t-1");
    expect(goOn).toHaveBeenCalledWith("t-1");
    expect(hold.waiting()).toEqual([{ lane: "t-2", crashed: false }]);
  });
});
