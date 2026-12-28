/** Who leads whom (`chain.ts`): one step up and down for reports, tools, stops and costs alike. */
import type { WorkShape } from "@shared/routingPolicy";
import { describe, expect, it } from "vitest";
import { CostLimitStore } from "../storage/costLimitStore";
import { openInMemoryDatabase } from "../storage/db";
import { FIRSTMATE_RECIPIENT } from "../storage/inboxStore";
import { seedTask } from "../tasks/seedTask";
import { TaskService } from "../tasks/taskService";
import { crewOf, leadOf, superiorOf } from "./chain";
import { lanesUnder } from "./programRules";

const SHAPE: WorkShape = { kind: "research", kind_source: "none" };
const LEAD: WorkShape = { ...SHAPE, role: "lead" };
const PROGRAM: WorkShape = { ...SHAPE, program: { script: "return 1;", bound: 3 } };

function world() {
  const db = openInMemoryDatabase();
  const tasks = new TaskService({ db });
  const add = (id: string, shape: WorkShape = SHAPE, parentId?: string) =>
    seedTask(tasks, {
      id,
      title: id,
      status: "running",
      shape,
      ...(parentId ? { parentId } : {}),
    });
  const program = (id: string, starter: string) => {
    seedTask(tasks, { id, title: id, status: "queued", shape: PROGRAM });
    tasks.graph.link(id, starter, "discovered-from", "crewmate");
  };
  return { tasks, add, program, costs: new CostLimitStore(db) };
}
const ids = (records: readonly { id: string }[]) => records.map(({ id }) => id).sort();

/** A lead with a crewmate, that one's program of one part, and a plan it stands in itself. */
function crewed() {
  const w = world();
  w.add("plan");
  w.add("lead", LEAD, "plan");
  w.add("mate", SHAPE, "lead");
  w.add("other");
  w.program("program", "mate");
  w.add("part", { ...SHAPE, program_part: { call: 0, hash: "h", label: "one" } }, "program");
  return w;
}

describe("the chain above a task", () => {
  it("finds the lead over a crewmate, its program and the program's part, and over nobody else", () => {
    const { tasks } = crewed();
    for (const id of ["mate", "program", "part"]) {
      expect(leadOf(tasks, id)?.id).toBe("lead");
      expect(superiorOf(tasks, id)).toBe("lead");
    }
    for (const id of ["lead", "plan", "other", "nobody"]) {
      expect(leadOf(tasks, id)).toBeUndefined();
      expect(superiorOf(tasks, id)).toBe(FIRSTMATE_RECIPIENT);
    }
    expect(ids(crewOf(tasks, "lead"))).toEqual(["mate", "part", "program"]);
  });

  it("ends with the lead: what a closed one leaves is the first mate's", () => {
    const { tasks } = crewed();
    tasks.close("lead", { status: "dropped", reason: "cancelled", actor: "host" });
    for (const id of ["mate", "program", "part"])
      expect(superiorOf(tasks, id)).toBe(FIRSTMATE_RECIPIENT);
  });

  it("leaves a follow-up a crewmate filed with nobody, and a review with the work it reads", () => {
    const { tasks, add } = crewed();
    add("found");
    tasks.graph.link("found", "mate", "discovered-from", "crewmate");
    const review: WorkShape = { kind: "review", kind_source: "host:review" };
    add("read-mate", review, "mate");
    add("read-lead", review, "lead");
    expect(leadOf(tasks, "found")).toBeUndefined();
    expect(leadOf(tasks, "read-mate")?.id).toBe("lead");
    expect(leadOf(tasks, "read-lead")).toBeUndefined();
    expect(ids(crewOf(tasks, "lead"))).toEqual(["mate", "part", "program", "read-mate"]);
  });

  it("ends on a chain that leads back to itself", () => {
    const { tasks, add } = world();
    seedTask(tasks, { id: "program", title: "program", status: "queued", shape: PROGRAM });
    add("under", SHAPE, "program");
    tasks.graph.link("program", "under", "discovered-from", "crewmate");
    expect(leadOf(tasks, "under")).toBeUndefined();
    expect(ids(crewOf(tasks, "program"))).toEqual(["under"]);
  });

  it("is the chain costs and stops take", () => {
    const { tasks, costs } = crewed();
    for (const id of ["mate", "program", "part"]) {
      const up: string[] = [];
      for (let at = costs.above(id); at && !up.includes(at); at = costs.above(at)) up.push(at);
      expect(up).toContain(leadOf(tasks, id)?.id);
    }
    const spends = (id: string): string[] => costs.below(id).flatMap((each) => [each, ...spends(each)]);
    expect(spends("lead").sort()).toEqual(ids(crewOf(tasks, "lead")));
    expect(lanesUnder(tasks, "lead").sort()).toEqual(ids(crewOf(tasks, "lead")));
    expect(lanesUnder(tasks, "mate").sort()).toEqual(["part", "program"]);
    expect(lanesUnder(tasks, "plan")).toEqual([]);
  });
});
