/**
 * The captain's Pause, Stop and Continue on a team lead, and "Stop here" on
 * its cost card: they hold and release the lead with its whole crew
 * (`captainHalts.ts`, `src/core/restartHold.ts`, `costLimits.ts`).
 */
import { DEFAULT_COST_LIMIT } from "@shared/costLimit";
import { expect, it, vi } from "vitest";
import {
  type FakeCrewmate,
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  setup,
  tick,
} from "../../../tests/helpers/crewHarness";
import { attachRestartHold, type CaptainHeld, type RestartHold } from "../restartHold";
import { CostLimitStore } from "../storage/costLimitStore";
import { UsageStore } from "../storage/usageStore";

fakeCrewTimersEachTest();

/** A crewmate whose steps end when the test says so, and whose turn ends with its abort. */
function stoppable() {
  const crewmate = fakeCrewmate();
  const stops: (() => void)[] = [];
  crewmate.stopSafely = () =>
    new Promise((resolve) => {
      stops.push(() => {
        resolve("stopped");
        crewmate.finishPrompt();
      });
    });
  const { abort } = crewmate;
  crewmate.abort = async (failure) => {
    await abort(failure);
    crewmate.finishPrompt();
  };
  return Object.assign(crewmate, { stops });
}

/** A lead and two of its crew, all in the middle of their first turn, under a host that keeps what it holds. */
async function atWork() {
  const mates = Array.from({ length: 6 }, stoppable);
  const [own, one, two] = mates as [ReturnType<typeof stoppable>, ReturnType<typeof stoppable>, ReturnType<typeof stoppable>];
  const held = new Map<string, { as: CaptainHeld; own: boolean }>();
  let core: Parameters<RestartHold["attach"]>[0] | undefined;
  const release = (lane: string) => {
    for (const each of [lane, ...(core?.under(lane) ?? [])])
      if (each === lane || !held.get(each)?.own) held.delete(each);
  };
  const restartHold: RestartHold = {
    begin: () => {},
    holds: (lane) => held.has(lane),
    heldAs: (lane) => held.get(lane)?.as,
    release,
    attach: (given) => {
      core = given;
    },
  };
  const h = setup(own, {
    crewmates: mates.slice(1),
    restartHold,
    costLimits: (db) => {
      new UsageStore(db);
      return { store: new CostLimitStore(db), appLimit: () => DEFAULT_COST_LIMIT };
    },
  });
  attachRestartHold(restartHold, {
    supervisor: h.supervisor,
    firstmate: { pokeInbox: vi.fn() },
    inbox: h.inbox,
    tasks: h.tasks,
    now: Date.now,
  });
  const { taskId: leadId } = await h.supervisor.intake.commission({
    title: "Move the fees",
    intent: intentOf("move the fees"),
    shape: { role: "lead" },
  });
  await tick();
  const tools = h.specs[0]?.lead;
  if (!tools) throw new Error("the lead has none of its tools");
  const ids: string[] = [];
  for (const title of ["Read the fees", "Read the taxes"]) {
    await tools.start({ title, intent: `${title}.`, documents: [] });
    await tick();
    ids.push(h.tasks.list().find((row) => row.title === title)?.id ?? "none");
  }
  const [fees, taxes] = ids as [string, string];
  const halt = (as: CaptainHeld, lane: string) => {
    const chosen = [lane, ...(core?.under(lane) ?? [])];
    for (const each of chosen)
      held.set(each, { as, own: held.get(each)?.own || (each === lane && core?.ofCrew(lane) === true) });
    core?.halt(chosen, as);
  };
  const goOn = (lane: string) => {
    release(lane);
    core?.goOn(lane);
  };
  const busy = () => [leadId, fees, taxes].map((id) => h.supervisor.facts.turnStartedAt(id) !== null);
  const words = (mate: FakeCrewmate) =>
    [...mate.promptCalls, ...mate.steer.mock.calls.map((call) => String(call[0]))].join("\n");
  const all = () => mates.map(words).join("\n");
  const settled = async () => {
    for (let each = 0; each < 4; each += 1) await tick();
  };
  return { ...h, own, one, two, leadId, fees, taxes, tools, halt, goOn, busy, words, all, held, settled };
}

it("Pause holds the lead and its crew after their steps; Continue sends all on, and the lead reads what happened", async () => {
  const at = await atWork();
  expect(at.busy()).toEqual([true, true, true]);
  at.halt("paused", at.leadId);
  expect(at.busy()).toEqual([true, true, true]);
  // Its last step may start one more, which waits with it.
  await at.tools.start({ title: "Read more", intent: "Read.", documents: [] });
  const more = () => at.tasks.list().find((row) => row.title === "Read more")?.status;
  for (const mate of [at.own, at.one, at.two]) mate.stops[0]?.();
  await at.settled();
  expect(at.busy()).toEqual([false, false, false]);
  at.supervisor.watch.reconcileIdle(Date.now() + 3 * 3_600_000);
  await at.settled();
  expect(at.busy()).toEqual([false, false, false]);
  expect(more()).toBe("open");
  at.goOn(at.leadId);
  await at.settled();
  expect(at.busy()).toEqual([true, true, true]);
  expect(more()).toBe("active");
  expect(at.words(at.own)).toContain("The captain paused you and your whole crew");
  expect(at.words(at.one)).not.toContain("your whole crew");
  await at.supervisor.disposeAll();
});

it("the captain's words to the lead send it on with its crew, but for one they paused by itself", async () => {
  const at = await atWork();
  at.halt("paused", at.taxes);
  at.two.stops[0]?.();
  await at.settled();
  expect(at.words(at.own)).toContain("The captain paused");
  at.halt("paused", at.leadId);
  at.own.stops[0]?.();
  at.one.stops[0]?.();
  await at.settled();
  await at.supervisor.steer.steerFromCrewmateTab(at.leadId, "Leave the taxes out.");
  await at.settled();
  expect(at.busy()).toEqual([true, true, false]);
  expect(at.words(at.own)).toContain("Leave the taxes out.");
  at.goOn(at.taxes);
  await at.settled();
  expect(at.busy()).toEqual([true, true, true]);
  await at.supervisor.disposeAll();
});

it("Stop cuts the turns of the lead and of its crew at once", async () => {
  const at = await atWork();
  at.halt("stopped", at.leadId);
  await at.settled();
  expect(at.busy()).toEqual([false, false, false]);
  for (const mate of [at.own, at.one, at.two]) expect(mate.stops).toEqual([]);
  // The lead stops too, so it is told of its own stop alone.
  expect(at.inbox.allFor(at.leadId).map((row) => row.facts?.kind)).not.toContain("owner-stopped");
  at.goOn(at.leadId);
  await at.settled();
  expect(at.busy()).toEqual([true, true, true]);
  expect(at.all()).toContain("The captain stopped you and your whole crew");
  await at.supervisor.disposeAll();
});

it.each(["Continue", "a message"] as const)(
  "after Stop here on its cost card, %s brings the lead back with the crew that stopped with it",
  async (how) => {
    const at = await atWork();
    // One stands in the backlog for a reason of its own, and stays there.
    at.supervisor.hostOps.moveToBacklog(at.taxes, { actor: "captain", via: "shell", decision: null });
    await at.settled();
    at.supervisor.costLimits.answer(at.leadId, "stop");
    for (const mate of [at.own, at.one, at.two]) mate.stops.forEach((stop) => stop());
    await at.settled();
    const inBacklog = () => [at.leadId, at.fees, at.taxes].map((id) => at.tasks.get(id)?.backlogSince != null);
    expect(inBacklog()).toEqual([true, true, true]);
    if (how === "Continue") at.goOn(at.leadId);
    else await at.supervisor.steer.steerFromCrewmateTab(at.leadId, "Go on, and keep it small.");
    await at.settled();
    expect(inBacklog()).toEqual([false, false, true]);
    expect(at.busy()).toEqual([true, true, false]);
    await at.supervisor.disposeAll();
  },
);
