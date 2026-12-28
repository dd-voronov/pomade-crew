/**
 * The two amounts of the cost limit (`costLine`): a team lead's, for itself
 * and everything under it, and beneath it each crewmate's own. Each case
 * drives a real CrewSupervisor over a real usage ledger.
 */
import { type CostLimit, DEFAULT_COST_LIMIT } from "@shared/costLimit";
import { expect, it } from "vitest";
import {
  type FakeCrewmate,
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  setup,
  tick,
} from "../../../tests/helpers/crewHarness";
import { CostLimitStore } from "../storage/costLimitStore";
import { UsageStore } from "../storage/usageStore";
import { seedTask } from "../tasks/seedTask";
import { costCardId } from "./costLimits";

fakeCrewTimersEachTest();

const PRICED = { model: { provider: "anthropic", id: "claude-opus-5-5" } } as const;

/** A lead with two crewmates at work, and an ordinary crewmate's task beside them. */
async function crewed(task: CostLimit = DEFAULT_COST_LIMIT, lead: CostLimit = DEFAULT_COST_LIMIT) {
  const amounts = { task, lead };
  const sessions = [1, 2, 3, 4].map(() => fakeCrewmate(PRICED)) as [
    FakeCrewmate,
    FakeCrewmate,
    FakeCrewmate,
    FakeCrewmate,
  ];
  let usage: UsageStore | undefined;
  let store: CostLimitStore | undefined;
  const h = setup(sessions[0], {
    crewmates: sessions.slice(1),
    costLimits: (db) => {
      usage = new UsageStore(db);
      store = new CostLimitStore(db);
      return { store, appLimit: (owner = "task") => amounts[owner] };
    },
    recordUsage: (input) => usage?.record({ ...input, at: Date.now() }),
  });
  const file = async (title: string, more: object = {}): Promise<string> => {
    const { taskId } = await h.supervisor.intake.commission({ title, intent: intentOf(title), ...more });
    await tick();
    return taskId;
  };
  const leadId = await file("Move the fees", { shape: { role: "lead" } });
  const fees = await file("Read the fees", { parent: leadId, shape: { kind: "research" } });
  const taxes = await file("Read the taxes", { parent: leadId, shape: { kind: "research" } });
  const alone = await file("Fix the header");
  const ids = [leadId, fees, taxes, alone];
  const spend = async (id: string, cost: number): Promise<void> => {
    sessions[ids.indexOf(id)]?.emit({
      type: "tool_end",
      taskId: id,
      callId: `call-${id}-${cost}`,
      toolName: "bash",
      usage: { input: 9_000, output: 300, cost },
    } as Parameters<FakeCrewmate["emit"]>[0]);
    await tick();
  };
  const endTurn = async (id: string): Promise<void> => {
    const session = sessions[ids.indexOf(id)];
    session?.emit({ type: "turn_end", taskId: id });
    session?.finishPrompt();
    await tick();
  };
  const { costLimits } = h.supervisor;
  return {
    ...h,
    store: store as CostLimitStore,
    amounts,
    leadId,
    fees,
    taxes,
    alone,
    spend,
    endTurn,
    held: (id: string) => costLimits.heldBy(id)?.taskId,
    card: (id: string) => h.supervisor.cards.snapshot().find((each) => each.id === costCardId(id)),
    press: async (id: string, action: string) => {
      h.supervisor.cardActions.act(costCardId(id), action);
      await tick();
    },
    limit: (id: string) => {
      const record = h.tasks.get(id);
      return record && costLimits.limitFor(record);
    },
  };
}

it("a lead and its crew share the lead's amount: past it all of them stop, on one card that says so", async () => {
  const h = await crewed();
  await h.spend(h.leadId, 20);
  await h.spend(h.fees, 20);
  expect(h.held(h.fees)).toBeUndefined();
  await h.spend(h.taxes, 15);
  for (const id of [h.leadId, h.fees, h.taxes]) expect(h.held(id)).toBe(h.leadId);
  expect(h.held(h.alone)).toBeUndefined();
  expect([h.card(h.fees), h.card(h.taxes)]).toEqual([undefined, undefined]);
  const card = h.card(h.leadId);
  expect(card?.title).toBe("Move the fees: the team lead and its crew passed their $50 limit");
  expect(card?.body).toContain("This team lead and its crew have spent about $55 together, past the app's own limit for a team lead, $50.");
  expect(card?.body).toContain("covers the lead and all the work under it: its crewmates, their reviews, and programs with their parts");
  expect(card?.body).toContain("Allow $50 more lets them all go on until $100.");
  expect(card?.body).not.toContain("ends their programs");
  await h.press(h.leadId, "allow-more");
  expect(h.limit(h.leadId)).toMatchObject({ limit: { usd: 100 }, source: "task" });
  for (const id of [h.leadId, h.fees, h.taxes]) expect(h.held(id)).toBeUndefined();
  await h.supervisor.disposeAll();
});

it("a crewmate over its own amount stops alone, and no answer for the lead is one for it", async () => {
  const h = await crewed({ usd: 10 }, { usd: 100 });
  h.supervisor.costLimits.setTaskLimit(h.leadId, { none: true });
  expect(h.limit(h.fees)).toEqual({ limit: { usd: 10 }, source: "app" });
  await h.spend(h.leadId, 30);
  await h.spend(h.fees, 11);
  expect([h.leadId, h.fees, h.taxes].map(h.held)).toEqual([undefined, h.fees, undefined]);
  const card = h.card(h.fees);
  expect(card?.title).toBe("Read the fees passed its $10 limit");
  expect(card?.body).toContain("This task has spent about $11, past the app's own limit, $10.");
  expect(card?.body).toContain('this crewmate\'s own: it covers this task and the work under it. Its team lead, "Move the fees", and the rest of the crew go on.');
  await h.press(h.fees, "allow-more");
  expect(h.limit(h.fees)).toMatchObject({ limit: { usd: 20 }, source: "task" });
  expect(h.held(h.fees)).toBeUndefined();
  await h.supervisor.disposeAll();
});

it("a crewmate held at its own amount waits for the captain, so its lead is not nudged about it", async () => {
  const underway = (h: Awaited<ReturnType<typeof crewed>>) =>
    h.supervisor.waits.witnesses(h.leadId, Date.now()).waitsOnUnderway;
  const idle = await crewed();
  await idle.endTurn(idle.taxes);
  await idle.endTurn(idle.fees);
  expect(underway(idle)).toBe(false);
  await idle.supervisor.disposeAll();
  const h = await crewed({ usd: 10 }, { usd: 100 });
  await h.endTurn(h.taxes);
  await h.spend(h.fees, 11);
  await h.endTurn(h.fees);
  expect(h.tasks.get(h.fees)?.activity).toBe("idle");
  expect(h.held(h.fees)).toBe(h.fees);
  expect(underway(h)).toBe(true);
  await h.supervisor.disposeAll();
});

it("Stop here on the lead's card stops its crew too, and takes a crewmate's own question down", async () => {
  const h = await crewed({ usd: 10 }, { usd: 20 });
  await h.spend(h.fees, 11);
  expect(h.card(h.fees)).toBeDefined();
  await h.spend(h.taxes, 9);
  expect(h.held(h.leadId)).toBe(h.leadId);
  await h.press(h.leadId, "stop-here");
  for (const id of [h.leadId, h.fees, h.taxes]) {
    expect(h.tasks.get(id)?.backlogSince).toBeTypeOf("number");
    expect(h.held(id)).toBeUndefined();
    expect(h.card(id)).toBeUndefined();
  }
  expect(h.tasks.get(h.alone)?.backlogSince).toBeNull();
  await h.supervisor.disposeAll();
});

it("another amount counts at once for the work under way, each for those it is for", async () => {
  const h = await crewed({ usd: 40 }, { usd: 60 });
  await h.spend(h.fees, 30);
  await h.spend(h.taxes, 31);
  expect(h.held(h.taxes)).toBe(h.leadId);
  h.amounts.task = { usd: 200 };
  h.supervisor.costLimits.appLimitChanged();
  expect(h.held(h.taxes)).toBe(h.leadId);
  h.amounts.lead = { usd: 100 };
  h.supervisor.costLimits.appLimitChanged();
  expect(h.held(h.taxes)).toBeUndefined();
  expect(h.card(h.leadId)).toBeUndefined();
  h.amounts.lead = { usd: 62 };
  await h.spend(h.alone, 70);
  expect(h.held(h.alone)).toBeUndefined();
  await h.spend(h.fees, 1);
  expect(h.held(h.fees)).toBe(h.leadId);
  await h.supervisor.disposeAll();
});

it("what a lead starts for its own work has the lead's amount, and what its crewmate starts the crewmate's", async () => {
  const h = await crewed({ usd: 10 }, { usd: 100 });
  const program = (id: string, starter: string): void => {
    seedTask(h.tasks, { id, title: id, status: "queued", shape: { kind: "research", kind_source: "none", program: { script: "return 1;", bound: 2 } } });
    h.tasks.graph.link(id, starter, "discovered-from", "crewmate");
    seedTask(h.tasks, { id: `${id}-part`, title: id, status: "queued", parentId: id, shape: { kind: "research", kind_source: "none", program_part: { call: 0, hash: "h", label: "one" } } });
  };
  program("of-lead", h.leadId);
  program("of-crewmate", h.fees);
  seedTask(h.tasks, { id: "review", title: "review", status: "queued", parentId: h.leadId, shape: { kind: "review", kind_source: "host:review" } });
  for (const id of [h.leadId, "of-lead", "of-lead-part", "review"])
    expect(h.limit(id)).toEqual({ limit: { usd: 100 }, source: "app" });
  for (const id of [h.fees, "of-crewmate", "of-crewmate-part", h.alone])
    expect(h.limit(id)).toEqual({ limit: { usd: 10 }, source: "app" });
  h.store.setLimit("task", h.leadId, { usd: 300 }, 1);
  expect(h.limit("of-lead-part")).toMatchObject({ limit: { usd: 300 }, source: "task" });
  expect(h.limit("of-crewmate-part")).toMatchObject({ limit: { usd: 10 }, source: "app" });
  h.store.setLimit("task", h.fees, { usd: 25 }, 1);
  expect(h.limit("of-crewmate-part")).toMatchObject({ limit: { usd: 25 }, source: "task" });
  await h.supervisor.disposeAll();
});

it("a lead's amount holds through its test and its closing work, for all it cost from the start", async () => {
  const h = await crewed();
  await h.spend(h.leadId, 30);
  h.tasks.placement.setLeadEnd(h.leadId, { merged: 1 });
  h.tasks.placement.setLeadEnd(h.leadId, { tested: 2 });
  await h.spend(h.leadId, 19);
  expect(h.held(h.leadId)).toBeUndefined();
  await h.spend(h.leadId, 2);
  expect(h.held(h.leadId)).toBe(h.leadId);
  expect(h.card(h.leadId)?.body).toContain("have spent about $51 together");
  await h.supervisor.disposeAll();
});
