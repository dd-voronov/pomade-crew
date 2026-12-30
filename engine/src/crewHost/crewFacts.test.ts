/** What the screens are told of leads and costs, held against the engine's own rules for each. */
import { STARTED_BY_LEAD } from "@shared/leadStart";
import { crewOf, leadOf } from "@core/orchestrator/chain";
import { CardStore } from "@core/storage/cardStore";
import { CostLimitStore } from "@core/storage/costLimitStore";
import { UsageStore } from "@core/storage/usageStore";
import { seedTask } from "@core/tasks/seedTask";
import { TaskService } from "@core/tasks/taskService";
import type { PlanItem } from "@shared/taskPlan";
import type { WorkShape } from "@shared/routingPolicy";
import { expect, it, vi } from "vitest";
import { freshDatabase } from "../../tests/helpers/database";
import { crewFacts } from "./crewFacts";

const SHAPE: WorkShape = { kind: "research", kind_source: "none" };
const REVIEW: WorkShape = { kind: "review", kind_source: "host:review" };
const LEAD: WorkShape = { ...SHAPE, role: "lead" };
const PROGRAM: WorkShape = { ...SHAPE, program: { script: "return 1;", bound: 6 } };
const PART: WorkShape = { ...SHAPE, program_part: { call: 0, hash: "h", label: "one" } };
const LAWYER: WorkShape = { ...SHAPE, specialist: "lawyer" };
const LIMITS = { task: { usd: 50 }, lead: { usd: 200 } };

/**
 * A lead with two crewmates, one of them with a program of three parts and a
 * review; a review of the lead's own; and a task beside them.
 */
function world() {
  const db = freshDatabase();
  const tasks = new TaskService({ db, strict: true });
  const usage = new UsageStore(db);
  const costs = new CostLimitStore(db);
  let at = Date.now();
  const add = (
    id: string,
    shape: WorkShape = SHAPE,
    parentId?: string,
    status: "running" | "queued" = "running",
  ) =>
    seedTask(tasks, { id, title: `Do ${id}`, status, shape, ...(parentId ? { parentId } : {}) });
  add("lead", LEAD);
  add("fees", SHAPE, "lead");
  add("taxes", SHAPE, "lead");
  add("program", PROGRAM, undefined, "queued");
  tasks.graph.link("program", "fees", "discovered-from", "crewmate");
  for (const id of ["part-1", "part-2", "part-3"]) add(id, PART, "program");
  add("read-fees", REVIEW, "fees");
  add("read-lead", REVIEW, "lead");
  add("alone");
  const spend = (taskId: string, cost: number) =>
    usage.record({
      taskId,
      model: { provider: "anthropic", id: "claude-opus-5-5" },
      usage: { input: 10, output: 1, cost },
      at: (at += 1),
    });
  const plan = (taskId: string, ...states: PlanItem["state"][]) =>
    tasks.noteProgress(
      taskId,
      "Going on",
      "crewmate",
      states.map((state, i) => ({ label: `Step ${i}`, short: `S${i}`, state })),
    );
  const said = vi.fn((record: { id: string }) => ({ at: 1, text: `I am ${record.id}.` }));
  const settings = { getTaskCostLimit: (of: "lead" | "task" = "task") => LIMITS[of] };
  let time = Date.now();
  const services = { recordDatabase: db, tasks, settings, taskProtocol: { saidOf: said } };
  const read = crewFacts(services as never, () => time);
  const close = (id: string) =>
    tasks.close(id, { status: "done", reason: "answered", actor: "host" });
  const later = (ms: number) => {
    time += ms;
  };
  return { db, tasks, costs, spend, plan, said, read, close, later };
}

it("says who leads whom, and what only helps with another's work", () => {
  const { tasks, read, close } = world();
  close("taxes");
  const facts = read();
  expect(facts.get("lead")).toMatchObject({ crew: ["fees", "taxes"], title: "Do lead" });
  expect(facts.get("lead")).not.toHaveProperty("lead");
  expect(facts.get("taxes")).toMatchObject({ status: "done", lead: "lead" });
  expect(facts.get("program")?.helps).toEqual({ task: "fees", as: "program" });
  expect(facts.get("part-2")?.helps).toEqual({ task: "fees", as: "part" });
  expect(facts.get("read-fees")?.helps).toEqual({ task: "fees", as: "review" });
  expect(facts.get("read-lead")?.helps).toEqual({ task: "lead", as: "review" });
  for (const field of ["helps", "lead", "crew"])
    expect(facts.get("alone")).not.toHaveProperty(field);
  for (const [id, { lead }] of facts) expect([id, lead]).toEqual([id, leadOf(tasks, id)?.id]);
  const crew = crewOf(tasks, "lead").map(({ id }) => id);
  expect(crew).toEqual(expect.arrayContaining(facts.get("lead")?.crew ?? []));
});

it("names the specialist a task was given to", () => {
  const { tasks, read } = world();
  seedTask(tasks, { id: "law", title: "Do law", status: "running", shape: LAWYER, parentId: "lead" });
  const facts = read();
  expect(facts.get("law")).toMatchObject({ specialist: "lawyer", lead: "lead" });
  expect(facts.get("fees")).not.toHaveProperty("specialist");
});

it("sums what each costs with all under it, and names its limit, as the limit itself does", () => {
  const { tasks, costs, spend, read } = world();
  spend("lead", 1);
  spend("fees", 2);
  spend("part-1", 4);
  spend("read-fees", 8);
  spend("read-lead", 16);
  spend("alone", 32);
  costs.setLimit("task", "fees", { usd: 75 }, 1);
  costs.placeHold({ taskId: "fees", limitUsd: 10, spentUsd: 14, at: 1 });
  const facts = read();
  expect(facts.get("lead")?.cost).toEqual({ ownUsd: 1, totalUsd: 31, limitUsd: 200 });
  const held = { limitUsd: 75, heldBy: "fees" };
  expect(facts.get("fees")?.cost).toEqual({ ownUsd: 2, totalUsd: 14, ...held });
  expect(facts.get("part-1")?.cost).toEqual({ ownUsd: 4, totalUsd: 4, ...held });
  expect(facts.get("taxes")?.cost).toEqual({ ownUsd: 0, totalUsd: 0, limitUsd: 50 });
  for (const [id, { cost }] of facts) {
    expect([id, cost.totalUsd]).toEqual([id, costs.familySpend(id).usd]);
    const { limit } = costs.followed(id, { project: null, app: (owner) => LIMITS[owner] });
    expect([id, { usd: cost.limitUsd }]).toEqual([id, limit]);
  }
  costs.setLimit("task", "lead", { none: true }, 2);
  expect(tasks.get("lead")).toBeDefined();
  expect(read().get("lead")?.cost.limitUsd).toBeNull();
  expect(read().get("taxes")?.cost.limitUsd).toBe(50);
});

it("tells a running program by its name and its parts, and no more once it ended", () => {
  const { tasks, read, close } = world();
  close("part-1");
  tasks.close("part-2", { status: "dropped", reason: "cancelled", actor: "host" });
  expect(read().get("fees")?.programs).toEqual([
    { id: "program", name: "Do program", parts: 3, done: 1 },
  ]);
  expect(read().get("lead")).not.toHaveProperty("programs");
  close("part-3");
  close("program");
  expect(read().get("fees")).not.toHaveProperty("programs");
});

it("counts the steps of the newest plan without those that were skipped", () => {
  const { plan, read } = world();
  expect(read().get("lead")).not.toHaveProperty("plan");
  plan("lead", "current", "next");
  plan("lead", "done", "skipped", "current", "next");
  expect(read().get("lead")?.plan).toEqual({ done: 1, of: 3, now: "S2" });
});

it("gives a task that closed long ago when it is asked for", () => {
  const { read, close, tasks, later } = world();
  close("alone");
  expect(read().has("alone")).toBe(true);
  later(8 * 86_400_000);
  expect(read().has("alone")).toBe(false);
  expect(read("alone").get("alone")).toMatchObject({ status: "done" });
  expect(read("nobody").has("nobody")).toBe(false);
  for (const id of ["part-1", "part-2", "part-3", "program", "read-fees"]) close(id);
  for (const id of ["fees", "taxes", "read-lead"]) close(id);
  tasks.close("lead", { status: "done", reason: "answered", actor: "host" });
  later(8 * 86_400_000);
  expect(read().size).toBe(0);
  expect(read("lead").get("lead")?.crew).toEqual(["fees", "taxes"]);
});

it("reads all of it once for the many tasks of a screen, and anew after a change", () => {
  const { db, read, said, spend, later } = world();
  const prepare = vi.spyOn(db, "prepare");
  const first = read();
  const reads = prepare.mock.calls.length;
  for (const id of first.keys()) expect(read(id)).toBe(first);
  expect(prepare.mock.calls.length - reads).toBeLessThanOrEqual(1);
  // Only of a lead's crew at work, whose lines its popup has.
  expect(said.mock.calls.map(([{ id }]) => id).sort()).toEqual(["fees", "taxes"]);
  expect(first.get("fees")?.said).toBe("I am fees.");
  spend("alone", 3);
  const second = read();
  expect(second).not.toBe(first);
  expect(second.get("alone")?.cost.ownUsd).toBe(3);
  later(1000);
  expect(read()).not.toBe(second);
});

it("says of a lead whose test card is up that it waits for the captain's test, but not once they wrote there", () => {
  const { db, read, later } = world();
  const cards = new CardStore(db);
  const card = {
    id: "card-lead-tested",
    taskId: "lead",
    author: "crewmate" as const,
    priority: 2 as const,
    title: "Try the fees",
    meta: "Do lead",
    body: "<p>Open them.</p>",
    status: "ready" as const,
    createdAt: 1,
    actions: [{ id: "tested", label: "Tested", effect: { kind: "host" as const, op: "owner-tested" as const, arg: "lead" } }],
  };
  const waits = () => {
    later(60_000);
    return read().get("lead")?.waitsForTest;
  };
  expect(waits()).toBeUndefined();
  cards.upsert(card);
  expect(waits()).toBe(true);
  expect(read().get("fees")).not.toHaveProperty("waitsForTest");
  cards.upsert({ ...card, awaiting: "answer" });
  expect(waits()).toBeUndefined();
});

// The captain's ask: to see which agent started an agent, told from who filed its task.
it("says on whose word each agent started, and who else wrote its task down", () => {
  const { tasks, read } = world();
  const key = (id: string) => tasks.get(id)?.key ?? "";
  const about = (id: string) => ({ id, key: key(id), title: `Do ${id}` });
  type Start = { by?: "captain" | "firstmate"; go?: "captain" | "firstmate" };
  const file = (id: string, actor: "captain" | "firstmate" | "crewmate", start?: Start) => {
    tasks.create({ id, title: `Do ${id}`, prompt: "", repoId: null, actor });
    if (start?.go) tasks.starts.recordGo(id, start.go, { text: "asked for" }, false);
    if (start) tasks.starts.claimForDispatch(id, undefined, undefined, start.by ? { by: start.by } : {});
  };
  file("mate-own", "firstmate", { by: "firstmate" });
  file("mate-queued", "firstmate", {});
  file("mate-for-captain", "firstmate", { by: "captain" });
  file("captain-queued", "captain", { go: "captain" });
  file("open", "captain");
  file("followed-up", "crewmate", { by: "firstmate" });
  tasks.graph.link("followed-up", "fees", "discovered-from", "crewmate");
  file("by-itself", "crewmate", {});
  tasks.graph.link("by-itself", "fees", "discovered-from", "crewmate");
  file("of-lead", "firstmate", {});
  tasks.note("of-lead", `${STARTED_BY_LEAD}, ${key("lead")}`, { news: true, actor: "firstmate", data: { lead: "lead" } });
  const facts = read();
  const origin = (id: string) => {
    const { started, filed } = facts.get(id) ?? {};
    return { started, filed };
  };
  const mate = { is: "mate" };
  const captain = { is: "owner" };
  const crewmate = { is: "crewmate", task: about("fees") };
  expect(origin("mate-own")).toEqual({ started: mate });
  expect(origin("mate-queued")).toEqual({ started: mate });
  expect(origin("mate-for-captain")).toEqual({ started: captain, filed: mate });
  expect(origin("captain-queued")).toEqual({ started: captain });
  expect(origin("open")).toEqual({ filed: captain });
  expect(origin("followed-up")).toEqual({ started: mate, filed: crewmate });
  expect(origin("by-itself")).toEqual({ filed: crewmate });
  expect(origin("of-lead")).toEqual({ started: { is: "lead", task: about("lead") } });
  expect(origin("part-1")).toEqual({ started: { is: "program", task: about("program") } });
});

it("leaves out who started one whose timeline is from before that was written", () => {
  const { db, tasks, read } = world();
  tasks.create({ id: "old", title: "Do old", prompt: "", repoId: null, actor: "firstmate" });
  tasks.starts.claimForDispatch("old");
  db.prepare("UPDATE task_events SET data_json = NULL WHERE task_id = 'old' AND kind = 'status'").run();
  expect(read().get("old")).not.toHaveProperty("started");
  expect(read().get("old")).toMatchObject({ filed: { is: "mate" } });
});
