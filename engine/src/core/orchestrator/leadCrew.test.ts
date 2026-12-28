/**
 * A team lead and its crew (`leadCrew.ts`, `crewRouting.ts`): a task filed
 * with the role starts crewmates of its own, writes to them, stops and closes
 * them, and hears what they report in place of the first mate. Each case
 * drives a real CrewSupervisor through the crew harness.
 */
import { expect, it, vi } from "vitest";
import {
  type FakeCrewmate,
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  reboot,
  setup,
  tick,
} from "../../../tests/helpers/crewHarness";
import { LEAD_INSTRUCTIONS } from "../prompts/leadInstructions";
import { FIRSTMATE_RECIPIENT, InboxStore } from "../storage/inboxStore";
import { TaskService } from "../tasks/taskService";
import { nameHostDocuments } from "./briefDocuments";
import { FIRSTMATE_CARD_PREFIX } from "./cardIds";
import { isLead } from "./chain";

fakeCrewTimersEachTest();

const LEAD = { title: "Move the fees", intent: intentOf("move the fees"), shape: { role: "lead" as const } };

async function led(extras: Parameters<typeof setup>[1] = {}) {
  const sessions = [fakeCrewmate(), fakeCrewmate(), fakeCrewmate(), fakeCrewmate()];
  const [own] = sessions as [FakeCrewmate, ...FakeCrewmate[]];
  const h = setup(own, { crewmates: sessions.slice(1), ...extras });
  const { taskId: leadId } = await h.supervisor.intake.commission(LEAD);
  await tick();
  const tools = h.specs[0]?.lead;
  if (!tools) throw new Error("the lead has none of its tools");
  /** Starts a crewmate and gives its task. */
  const start = async (title: string, more: Partial<Parameters<typeof tools.start>[0]> = {}) => {
    const answer = await tools.start({ title, intent: `${title}, each with its place.`, documents: [], ...more });
    await tick();
    const task = h.tasks.list().find((row) => row.title === title);
    if (!task) throw new Error(answer);
    return { answer, task, id: task.id };
  };
  const end = async (session: FakeCrewmate | undefined, taskId: string, text: string) => {
    session?.emit({ type: "assistant_delta", taskId, text });
    session?.emit({ type: "turn_end", taskId });
    session?.finishPrompt();
    await tick();
  };
  /** All that the lead was told since its brief. */
  const heard = (): string =>
    [...own.promptCalls.slice(1), ...own.steer.mock.calls.map((call) => String(call[0]))].join("\n");
  return { ...h, sessions, own, leadId, tools, start, end, heard };
}

it("a report of its crew wakes the lead and not the first mate", async () => {
  const h = await led();
  const one = await h.start("Read the fees");
  const two = await h.start("Read the taxes");
  expect(one.answer).toMatch(/of your crew now.*End your turn/);
  expect(one.task).toMatchObject({ parentId: h.leadId, status: "active", shape: { deliverable: "answer", autonomy_ask: false } });
  expect(one.task.intent?.userWords).toBe("");
  await h.end(h.own, h.leadId, "Two crewmates are at work.");
  const before = h.ops.length;
  await h.end(h.sessions[1], one.id, "Two fees, both in fees.ts.");
  expect(h.heard()).toContain(`About ${one.task.key} "Read the fees" of your crew:`);
  expect(h.heard()).toContain("Two fees, both in fees.ts.");
  // The lead is in its next turn now, and is told in it.
  await h.end(h.sessions[2], two.id, "One tax, in taxes.ts.");
  expect(h.heard()).toContain("One tax, in taxes.ts.");
  expect(h.ops.slice(before).join("\n")).not.toMatch(/Read the fees|Read the taxes/);
  await h.end(h.own, h.leadId, "The fees are moved.");
  expect(h.ops.join("\n")).toContain("The fees are moved.");
});

it("its tools reach its own crew alone", async () => {
  const h = await led();
  const { taskId: firstMates } = await h.supervisor.intake.commission({ title: "Fix the header", intent: intentOf("fix it") });
  const { taskId: otherLead } = await h.supervisor.intake.commission({ ...LEAD, title: "Move the taxes" });
  await tick();
  const other = h.specs[2]?.lead;
  await other?.start({ title: "Read the taxes", intent: "Each tax.", documents: [] });
  await tick();
  const theirs = h.tasks.list().find((row) => row.title === "Read the taxes")?.id ?? "";
  expect(h.tasks.get(theirs)?.parentId).toBe(otherLead);
  for (const task of [firstMates, otherLead, theirs, h.leadId, "nothing"]) {
    await expect(h.tools.write({ task, text: "Go on" })).rejects.toThrow("is no task of your crew");
    await expect(h.tools.stop({ task })).rejects.toThrow("is no task of your crew");
    await expect(h.tools.close({ task, reason: "done" })).rejects.toThrow("is no task of your crew");
    await expect(h.tools.start({ title: "Read on", intent: "All of it.", documents: [], after: [task] })).rejects.toThrow("is no task of your crew");
  }
  expect(h.tasks.list().some((row) => row.title === "Read on")).toBe(false);
  expect(await h.tools.crew()).toBe("You have no crew yet; start_crewmate starts a crewmate.");
});

it("writes to a crewmate, stops it and closes it, its words never the captain's", async () => {
  const h = await led();
  const { task, id } = await h.start("Read the fees");
  expect(await h.tools.write({ task: task.key, text: "Leave out the tax" })).toContain(`Sent to ${task.key}`);
  await tick();
  const [row] = h.inbox.allFor(id);
  const told = [...(h.sessions[1]?.steer.mock.calls ?? [])].map((call) => String(call[0])).join("\n");
  expect(told).toContain("Leave out the tax");
  expect(row?.origin).not.toBe("captain");
  const runtime = h.supervisor.steer as unknown as { carriesCaptainWords: (task: unknown) => boolean };
  expect(runtime.carriesCaptainWords({ id, turn: { rows: [row?.id] } })).toBe(false);
  expect(JSON.parse(await h.tools.crew())).toMatchObject([{ task: task.key, title: "Read the fees" }]);
  // At work: only told twice.
  expect(await h.tools.close({ task: task.key, reason: "not wanted" })).toContain("is at work. Pass confirm true");
  expect(await h.tools.stop({ task: task.key })).toContain(`Stopped ${task.key}`);
  await tick();
  expect(await h.tools.close({ task: task.key, reason: "not wanted", confirm: true })).toContain(`Closed ${task.key}`);
  expect(h.tasks.get(id)).toMatchObject({ status: "dropped" });
  expect(await h.tools.write({ task: task.key, text: "More" })).toContain("has closed");
});

it("starts what answers read-only, a change only where it has a way to go, and none without its documents named", async () => {
  nameHostDocuments({ check: (named) => ({ documents: [...named], notYet: [] }), brief: () => "" });
  try {
    const h = await led();
    expect(await h.tools.start({ title: "Read the fees", intent: "x", documents: [], kind: "research", changes: true })).toContain("answers and changes no files");
    vi.mocked(h.workspace.hasUncommitted).mockResolvedValueOnce(true);
    expect(await h.tools.start({ title: "Change the fees", intent: "x", documents: [], changes: true })).toContain("Commit them first");
    expect(await h.tools.start({ title: "Read the fees", intent: "x" })).toContain("Name in documents");
    expect(h.tasks.graph.children(h.leadId)).toEqual([]);
    const reads = await h.start("Read the fees", { kind: "research" });
    expect(reads.task.intent?.constraints).toEqual([{ kind: "read-only" }]);
    const changes = await h.start("Change the fees", { kind: "implement" });
    expect(changes.task).toMatchObject({ intent: { constraints: [] }, shape: { deliverable: "change", into: h.tasks.get(h.leadId)?.branch } });
    // A lead whose own task answers has a branch that goes nowhere.
    h.tasks.placement.recordShape(h.leadId, { deliverable: "answer" }, h.tasks.get(h.leadId)?.difficulty ?? null);
    expect(await h.tools.start({ title: "Change the taxes", intent: "x", documents: [], changes: true })).toContain("your branch goes nowhere");
  } finally {
    nameHostDocuments(undefined);
  }
});

it("tells the first mate, in words that are the lead's own", async () => {
  const h = await led();
  await h.tools.tellFirstmate({ text: "The tax is another task's." });
  expect(h.ops.at(-1)).toContain('the team lead of');
  expect(h.ops.at(-1)).toContain("The tax is another task's.");
  expect(h.ops.at(-1)).toContain("its own words, not the captain's");
});

it("a lead that closes takes its crew with it, their work saved", async () => {
  const h = await led();
  const { id } = await h.start("Read the fees");
  await h.start("Read the taxes", { after: [id] });
  const refused = await h.supervisor.settling.settle.settleTaskDetailed(h.leadId, "discard", true);
  expect(refused.ok).toBe(false);
  expect(refused.text).toContain("Its crew closes with it");
  expect(h.tasks.get(id)?.status).toBe("active");
  const done = await h.supervisor.settling.settle.settleTaskDetailed(h.leadId, "discard", true, true);
  expect(done.ok).toBe(true);
  await vi.waitFor(() => {
    expect(h.tasks.graph.children(h.leadId).map(({ status }) => status)).toEqual(["dropped", "dropped"]);
  });
  await tick();
  // Saved and removed, as at every close: once for the lead and once for the one that had started.
  expect(h.workspace.retireTaskWorktree).toHaveBeenCalledTimes(2);
});

it("isn't nudged while its crew works, and is once all of it has stopped", async () => {
  const h = await led();
  const { id } = await h.start("Read the fees");
  await h.end(h.own, h.leadId, "I wait for the fees.");
  const underway = () => h.supervisor.waits.witnesses(h.leadId, Date.now()).waitsOnUnderway;
  expect(underway()).toBe(true);
  await h.tools.stop({ task: id });
  h.sessions[1]?.emit({ type: "turn_end", taskId: id });
  h.sessions[1]?.finishPrompt();
  await tick();
  expect(underway()).toBe(false);
});

it("a report that finds the lead paused outlives a quit and is read when it goes on", async () => {
  const held = new Set<string>();
  const h = await led({
    restartHold: {
      holds: (lane) => held.has(lane),
      heldAs: (lane) => (held.has(lane) ? "paused" : undefined),
      release: (lane) => void held.delete(lane),
    },
  });
  const { task, id } = await h.start("Read the fees");
  await h.end(h.own, h.leadId, "I wait for the fees.");
  held.add(h.leadId);
  await h.end(h.sessions[1], id, "Two fees, both in fees.ts.");
  expect(h.heard()).not.toContain("Two fees");
  // What a held lead's crew would start waits with it.
  await h.tools.start({ title: "Read the taxes", intent: "Each.", documents: [] });
  await tick();
  expect(h.tasks.list().find((row) => row.title === "Read the taxes")?.status).toBe("open");
  await h.supervisor.disposeAll();
  const again = [fakeCrewmate(), fakeCrewmate()];
  let opened = 0;
  const tasks = new TaskService({ db: h.db, strict: true });
  const inbox = new InboxStore(h.db);
  expect(isLead(tasks.get(h.leadId))).toBe(true);
  expect(inbox.allFor(h.leadId).map((row) => row.ref)).toContain(id);
  const next = reboot({ paths: h.paths, db: h.db, workspace: h.workspace as never, repos: h.repos, tasks, inbox }, async () => again[opened++] ?? fakeCrewmate());
  const first: string[] = [];
  next.setFirstmateHooks({ notifyOp: (wake) => (first.push(wake.facts.kind), 1), retryConverse: () => undefined });
  await vi.advanceTimersByTimeAsync(180_000);
  await next.watch.sweepTaskLane(h.leadId, Date.now());
  await tick();
  expect(again.flatMap((each) => each.promptCalls).join("\n")).toContain("Two fees, both in fees.ts.");
  expect(again.flatMap((each) => each.promptCalls).join("\n")).toContain(task.key);
  expect(first).not.toContain("report");
  await next.disposeAll();
});

it("the crew of a lead that closed as the app quit closes at the next start", async () => {
  const h = await led();
  const { id } = await h.start("Read the fees");
  await h.supervisor.disposeAll();
  const tasks = new TaskService({ db: h.db, strict: true });
  tasks.close(h.leadId, { status: "dropped", reason: "cancelled", actor: "captain" });
  const inbox = new InboxStore(h.db);
  const next = reboot({ paths: h.paths, db: h.db, workspace: h.workspace as never, repos: h.repos, tasks, inbox }, async () => fakeCrewmate());
  next.setFirstmateHooks({ notifyOp: () => 1, retryConverse: () => undefined });
  await vi.advanceTimersByTimeAsync(180_000);
  await tick();
  expect(tasks.get(id)?.status).toBe("dropped");
  await next.disposeAll();
});

it("a choice on a crewmate's card, on the first mate's own, and a lane that takes nothing", async () => {
  const h = await led();
  const { id } = await h.start("Read the fees");
  const count = () => h.inbox.allFor(h.leadId).length + h.heard().length;
  const before = count();
  const choice = (cardId: string) =>
    ({ facts: { kind: "card-choice", to: "firstmate", card: { id: cardId, title: "Which?" }, choice: { id: "a", label: "The first" }, source: "chrome" } }) as never;
  h.supervisor.notifyOp(choice(`${FIRSTMATE_CARD_PREFIX}which`), "agent", id);
  expect(count()).toBe(before);
  h.supervisor.notifyOp(choice("card-9f2c-which"), "agent", id);
  await tick();
  expect(count()).toBeGreaterThan(before);
  expect(h.inbox.allFor(h.leadId).every((row) => row.origin === "agent")).toBe(true);
  const ops = h.ops.length;
  vi.spyOn(h.inbox, "enqueueWake").mockImplementationOnce(() => {
    throw new Error("full");
  });
  h.supervisor.notifyOp({ facts: { kind: "task-failed", task: { id, title: "Read the fees" }, error: "no" } }, "agent", id);
  expect(h.ops.length).toBe(ops + 1);
});

it("only an explicit role makes a lead, and only where one can lead", async () => {
  const h = await led();
  const file = (shape: object, more: object = {}) =>
    h.supervisor.intake.commission({ title: "Another", intent: intentOf("x"), shape: { role: "lead", ...shape }, ...more } as never);
  await expect(file({}, { parent: h.leadId })).rejects.toThrow("has no lead of its own");
  await expect(file({ in_folder: true })).rejects.toThrow();
  const plain = await h.supervisor.intake.commission({ title: "Plain and hard", intent: intentOf("x"), shape: { intelligence: "high" } });
  await tick();
  expect(h.tasks.get(plain.taskId)?.shape?.role).toBeUndefined();
  const spec = h.specs.find((each) => each.taskId === plain.taskId);
  expect(spec && "lead" in spec).toBe(false);
  expect(h.sessionSpecs?.map((each) => each.instructions.base.includes(LEAD_INSTRUCTIONS)) ?? [true, false]).toEqual([true, false]);
  expect(h.inbox.allFor(FIRSTMATE_RECIPIENT)).toEqual([]);
});
