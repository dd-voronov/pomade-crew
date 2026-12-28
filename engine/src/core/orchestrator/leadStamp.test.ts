/**
 * Which tasks become a team lead by themselves (`leadStamp.ts`): the rule as a
 * table, then through a real CrewSupervisor, whose sessions show who got a
 * lead's tools.
 */
import type { WorkShape } from "@shared/routingPolicy";
import { describe, expect, it } from "vitest";
import {
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  setup,
  tick,
} from "../../../tests/helpers/crewHarness";
import { gitRepo } from "../../../tests/helpers/crewHarnessGit";
import { openInMemoryDatabase } from "../storage/db";
import { seedTask, type TaskSeed } from "../tasks/seedTask";
import { TaskService } from "../tasks/taskService";
import { leadNote, needsLead, stampLead } from "./leadStamp";

fakeCrewTimersEachTest();

const CHANGE: WorkShape = { kind: "implement", kind_source: "firstmate:declared", deliverable: "change" };
const HARD: WorkShape = { ...CHANGE, intelligence: "high" };

function world() {
  const tasks = new TaskService({ db: openInMemoryDatabase() });
  const file = (shape: WorkShape, more: Partial<TaskSeed> = {}) =>
    seedTask(tasks, { id: "task", title: "Move the fees", status: "queued", repoId: "shop", shape, ...more });
  return { tasks, file };
}

describe("the rule", () => {
  it.each<[string, WorkShape, boolean]>([
    ["a change rated high", HARD, true],
    ["a change rated premium", { ...CHANGE, intelligence: "premium" }, true],
    ["one the captain asked premium for", { ...CHANGE, premium_ask: true }, true],
    ["one switched to high", { ...CHANGE, intelligence: "low", level_ask: "high" }, true],
    ["one switched down from high", { ...HARD, level_ask: "medium" }, false],
    ["a change nobody rated", CHANGE, false],
    ["a change rated medium", { ...CHANGE, intelligence: "medium" }, false],
    ["a change on a named model", { ...CHANGE, override_model_id: "some-model" }, false],
    ["research, hard by its kind alone", { ...CHANGE, kind: "research", deliverable: "answer" }, false],
    ["research that was rated high", { ...HARD, kind: "research", deliverable: "answer" }, false],
    ["an operation rated high", { ...HARD, deliverable: "operation" }, false],
    ["one that was filed to run alone", { ...HARD, role: "alone" }, false],
    ["one that is a lead already", { ...HARD, role: "lead" }, false],
    ["a review", { ...HARD, kind: "review" }, false],
    ["work in a shared folder", { ...HARD, in_place: { folder: true } }, false],
    ["a program", { ...HARD, program: { script: "return 1;", bound: 3 } }, false],
    ["a program's part", { ...HARD, program_part: { call: 0, hash: "h", label: "one" } }, false],
    ["a reader of strangers' words", { ...HARD, unsafe_data_reader: true }, false],
    ["the first mate's own step", { ...HARD, doer: "firstmate" }, false],
    ["the next attempt at a task that had no lead", { ...HARD, escalation: { from: "before", attempt: 1, floor: "high" } }, false],
  ])("%s", (_what, shape, expected) => {
    const { tasks, file } = world();
    expect(needsLead(tasks, file(shape))).toBe(expected);
  });

  it("holds for no task without a project, in the personal one, or that has started", () => {
    expect(((w) => needsLead(w.tasks, w.file(HARD, { repoId: null })))(world())).toBe(false);
    expect(((w) => needsLead(w.tasks, w.file(HARD), true))(world())).toBe(false);
    expect(((w) => needsLead(w.tasks, w.file(HARD, { status: "running" })))(world())).toBe(false);
  });

  it("holds for no crewmate of a lead, and for a task under a plan", () => {
    const { tasks, file } = world();
    file({ ...CHANGE, role: "lead" }, { id: "lead", status: "running" });
    file(CHANGE, { id: "plan" });
    expect(needsLead(tasks, file(HARD, { id: "mate", parentId: "lead" }))).toBe(false);
    expect(needsLead(tasks, file(HARD, { id: "step", parentId: "plan" }))).toBe(true);
  });

  it("writes the role and nothing else, and gives any other record back as it is", () => {
    const { tasks, file } = world();
    const hard = file(HARD);
    expect(stampLead(tasks, hard, false).shape).toEqual({ ...HARD, role: "lead" });
    const plain = file(CHANGE, { id: "plain" });
    expect(stampLead(tasks, plain, false)).toBe(plain);
    expect(tasks.get("plain")).toEqual(plain);
  });
});

describe("what the first mate is told as it files work", () => {
  it("is nothing for an ordinary task", () => {
    const { tasks, file } = world();
    expect(leadNote(tasks, file(CHANGE), false)).toBe("");
  });

  it("is that a hard change runs as a lead, or why it doesn't", () => {
    const { tasks, file } = world();
    expect(leadNote(tasks, file(HARD), false)).toBe(" Rated hard, so it runs as a team lead.");
    expect(leadNote(tasks, file({ ...HARD, kind_source: "none" }, { id: "unread" }), false)).toMatch(/once it proves to be a change/);
    expect(leadNote(tasks, file({ ...HARD, in_place: { folder: true } }, { id: "folder" }), false)).toMatch(/runs with no team lead/);
  });

  it("names the leads that still live at the project, and says whose work is merged", () => {
    const { tasks, file } = world();
    file({ ...CHANGE, role: "lead", lead_end: { merged: 1 } }, { id: "fees", title: "Move the fees", status: "running" });
    file({ ...CHANGE, role: "lead" }, { id: "elsewhere", title: "Draw the map", status: "running", repoId: "atlas" });
    const note = leadNote(tasks, file(CHANGE, { id: "next" }), false);
    expect(note).toMatch(/still at this project: .*"Move the fees", whose work is merged\./);
    expect(note).not.toContain("Draw the map");
    expect(leadNote(tasks, file(CHANGE, { id: "mate", parentId: "fees" }), false)).toBe("");
  });
});

it("a hard change starts with a lead's tools, and neither an ordinary one nor one that is to run alone does", async () => {
  const sessions = [fakeCrewmate(), fakeCrewmate(), fakeCrewmate()] as const;
  const h = setup(sessions[0], { crewmates: sessions.slice(1), realWorkspace: true });
  const { repo } = await h.repos.setup({ kind: "adopt", path: gitRepo("quizlab").dir, name: "quizlab" });
  const file = async (title: string, shape: object) => {
    const { taskId, started } = await h.supervisor.intake.commission({ title, intent: intentOf(title), repoId: repo.id, shape: { kind: "implement", ...shape } });
    await started;
    await tick();
    return { shape: h.tasks.get(taskId)?.shape, tools: h.specs.find((spec) => spec.taskId === taskId)?.lead };
  };
  const hard = await file("Move the fees", { intelligence: "high" });
  expect(hard.shape?.role).toBe("lead");
  expect(hard.tools).toBeDefined();
  const plain = await file("Fix the title", {});
  expect(plain.shape).not.toHaveProperty("role");
  expect(plain.tools).toBeUndefined();
  const alone = await file("Move the taxes", { intelligence: "high", role: "alone" });
  expect(alone.shape?.role).toBe("alone");
  expect(alone.tools).toBeUndefined();
}, 60_000);
