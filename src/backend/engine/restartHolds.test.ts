import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LaneHeld, WaitingLane } from "../../engine/contract.ts";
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
    expect(JSON.parse(readFileSync(file(), "utf8"))).toEqual({ pomadeRun: "run-1", waiting: { "t-1": {}, "t-2": {} } });
  });

  it("is let go before the engine is told to go on", () => {
    const hold = start("run-1");
    const goOn = vi.fn(() => expect(held(hold)).toEqual(["firstmate", "t-2"]));
    hold.attach({ goOn, waiting: () => [{ lane: "t-2", crashed: false }], lanes: () => LANES, under: () => [], ofCrew: () => false, halt: () => {} });
    hold.goOn("t-1");
    expect(goOn).toHaveBeenCalledWith("t-1");
    expect(hold.waiting()).toEqual([{ lane: "t-2", crashed: false }]);
  });
});

describe("what the Owner paused or stopped", () => {
  type Halted = [readonly string[], LaneHeld];
  /** A group at work, all let go; `lanes` may grow. */
  const atWork = (lanes = [...LANES], pomadeRun = "run-1", under: Record<string, string[]> = {}): { hold: GroupHold; halted: Halted[]; lanes: string[] } => {
    const hold = start(pomadeRun, lanes);
    const halted: Halted[] = [];
    hold.attach({ goOn: () => {}, waiting: () => [], lanes: () => lanes, under: (lane) => under[lane] ?? [], ofCrew: () => false, halt: (which, as) => void halted.push([which, as]) });
    hold.goOn();
    return { hold, halted, lanes };
  };
  const as = (hold: GroupHold): (LaneHeld | undefined)[] => LANES.map((lane) => hold.heldAs?.(lane));

  it("is one or the whole group, and the engine ends the turns of those just held", () => {
    const { hold, halted } = atWork();
    expect(hold.halt("paused", "t-1")).toBe(true);
    expect(held(hold)).toEqual(["t-1"]);
    expect(hold.halt("paused")).toBe(true);
    expect(as(hold)).toEqual(["paused", "paused", "paused"]);
    expect(halted).toEqual([[["t-1"], "paused"], [["firstmate", "t-2"], "paused"]]);
  });

  it("refuses work there is not", () => {
    const { hold, halted } = atWork();
    expect(hold.halt("paused", "t-9")).toBe(false);
    expect(halted).toEqual([]);
  });

  it("becomes stopped after a pause, and no pause after a stop", () => {
    const { hold, halted } = atWork();
    hold.halt("paused", "t-1");
    hold.halt("stopped");
    hold.halt("paused");
    expect(as(hold)).toEqual(["stopped", "stopped", "stopped"]);
    expect(halted.map(([which]) => which)).toEqual([["t-1"], LANES, []]);
  });

  it("goes on with the group, but one paused by itself needs its own Continue", () => {
    const { hold } = atWork();
    hold.halt("paused", "t-1");
    hold.halt("paused");
    hold.goOn();
    expect(held(hold)).toEqual(["t-1"]);
    hold.goOn("t-1");
    expect(held(hold)).toEqual([]);
  });

  it("ends for the one the Owner wrote to, and for no other", () => {
    const { hold } = atWork();
    hold.halt("stopped");
    hold.release("t-2");
    expect(as(hold)).toEqual(["stopped", "stopped", undefined]);
  });

  it("takes in what the Group Leader files in its last turn, until the Group Leader goes on", () => {
    const { hold } = atWork(["firstmate", "t-1"]);
    hold.halt("paused");
    expect(hold.heldAs?.("t-2")).toBe("paused");
    hold.release("firstmate");
    expect(hold.holds("t-3")).toBe(false);
    expect(hold.holds("t-2")).toBe(true);
  });

  it("does not take in new work when one alone is held", () => {
    const { hold } = atWork(["firstmate", "t-1"]);
    hold.halt("paused", "firstmate");
    expect(hold.holds("t-2")).toBe(false);
  });

  describe("with a program's parts under it", () => {
    const withParts = (): ReturnType<typeof atWork> => atWork(["firstmate", "t-1", "t-2", "p-1", "p-2"], "run-1", { "t-1": ["p-1", "p-2"] });

    it("holds them with the one that started the program, and Continue for all leaves them all", () => {
      const { hold, halted } = withParts();
      hold.halt("stopped", "t-1");
      expect(halted).toEqual([[["t-1", "p-1", "p-2"], "stopped"]]);
      hold.goOn();
      expect(["t-1", "p-1", "p-2", "t-2"].map((lane) => hold.holds(lane))).toEqual([true, true, true, false]);
    });

    it("lets them go with it, whether the Owner pressed Continue or wrote to it", () => {
      for (const letGo of ["goOn", "release"] as const) {
        const { hold } = withParts();
        hold.halt("paused", "t-1");
        hold[letGo]("t-1");
        expect(["t-1", "p-1", "p-2"].some((lane) => hold.holds(lane))).toBe(false);
      }
    });

    it("keeps a crewmate that the Owner paused by itself, with what is under it, when its team lead goes on", () => {
      const under: Record<string, string[] | undefined> = { lead: ["c-1", "c-2", "p-1"], "c-1": ["p-1"] };
      const lanes = ["firstmate", "lead", "c-1", "c-2", "p-1"];
      const hold = start("run-1", lanes);
      const waiting = (): WaitingLane[] => ["lead", "c-1", "c-2"].map((lane) => ({ lane, crashed: false, held: "stopped" }));
      hold.attach({ goOn: () => {}, waiting, lanes: () => lanes, under: (lane) => under[lane] ?? [], ofCrew: (lane) => lane.startsWith("c-"), halt: () => {} });
      hold.goOn();
      const kept = (which = hold): boolean[] => ["lead", "c-1", "p-1", "c-2"].map((lane) => which.holds(lane));
      hold.halt("paused", "c-1");
      hold.halt("stopped", "lead");
      expect(kept()).toEqual([true, true, true, true]);
      expect(hold.waiting().filter(({ own }) => own).map(({ lane }) => lane)).toEqual(["c-1"]);
      // Also after a restart of Crew.
      const next = start("run-1", lanes);
      next.attach({ goOn: () => {}, waiting: () => [], lanes: () => lanes, under: (lane) => under[lane] ?? [], ofCrew: (lane) => lane.startsWith("c-"), halt: () => {} });
      next.goOn("lead");
      expect(kept(next)).toEqual([false, true, true, false]);
      next.goOn("c-1");
      expect(kept(next)).toEqual([false, false, false, false]);
    });

    it("lets one part go by itself", () => {
      const { hold } = withParts();
      hold.halt("paused", "t-1");
      hold.goOn("p-1");
      expect(["t-1", "p-1", "p-2"].map((lane) => hold.holds(lane))).toEqual([true, false, true]);
    });
  });

  it("outlives a restart of Crew and of Pomade", () => {
    const { hold } = atWork();
    hold.halt("stopped", "t-1");
    hold.halt("paused", "t-2");
    expect(as(start("run-1"))).toEqual([undefined, "stopped", "paused"]);
    const next = start("run-2");
    expect(held(next)).toEqual(LANES);
    expect(as(next)).toEqual([undefined, "stopped", "paused"]);
    next.goOn();
    expect(held(next)).toEqual(["t-1", "t-2"]);
  });
});
