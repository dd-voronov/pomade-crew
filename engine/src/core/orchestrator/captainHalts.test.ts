/**
 * The captain's Pause and Stop (`CaptainHalts`): the host holds a lane that
 * is at work, and each case reads what became of its turn and its client.
 */

import type { ModelSession } from "@core/session/session";
import { expect, it, vi } from "vitest";
import {
  type FakeCrewmate,
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  reboot,
} from "../../../tests/helpers/crewHarness";
import { deferred } from "../../../tests/helpers/deferred";
import { idleLadderHarness, minutes, settle } from "../../../tests/helpers/idleLadderHarness";
import { heldSteerText } from "../pi/crewTools";
import { attachRestartHold, type CaptainHeld, type RestartHold } from "../restartHold";
import { InboxStore } from "../storage/inboxStore";
import { TaskService } from "../tasks/taskService";

vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);

fakeCrewTimersEachTest();
const { clock, hostClock, clockedSetup } = idleLadderHarness();

type SafeStop = { stop: () => void; signal: AbortSignal | undefined };

/** A crewmate whose safe stop ends when the test says its step is over, or when it is taken back. */
function mate(): FakeCrewmate & { stops: SafeStop[] } {
  const crewmate = fakeCrewmate();
  const stops: SafeStop[] = [];
  crewmate.stopSafely = (options) =>
    new Promise((resolve) => {
      const signal = options?.signal;
      signal?.addEventListener("abort", () => resolve("withdrawn"));
      const stop = () => {
        resolve("stopped");
        crewmate.finishPrompt();
      };
      stops.push({ stop, signal });
    });
  const { abort } = crewmate;
  crewmate.abort = async (failure) => {
    await abort(failure);
    crewmate.finishPrompt();
  };
  return Object.assign(crewmate, { stops });
}

/**
 * Two crewmates in the middle of their first turn, under a host that holds
 * what it is told to; still preparing it while `install` is not done.
 */
async function atWork(install?: Promise<{ outcome: "skipped" }>) {
  const over = clockedSetup(fakeCrewmate());
  if (install) vi.mocked(over.workspace.installDependencies).mockReturnValue(install);
  const inbox = new InboxStore(over.db, { now: hostClock });
  const tasks = new TaskService({ db: over.db, strict: true, now: hostClock });
  const held = new Map<string, CaptainHeld>();
  let core: Parameters<RestartHold["attach"]>[0] | undefined;
  const restartHold: RestartHold = {
    begin: () => {},
    holds: (lane) => held.has(lane),
    heldAs: (lane) => held.get(lane),
    release: (lane) => void held.delete(lane),
    attach: (given) => {
      core = given;
    },
  };
  const mates: ReturnType<typeof mate>[] = [];
  const killJobs = vi.fn();
  const notifyOp = vi.fn();
  const said: { type: string }[] = [];
  const supervisor = reboot(
    { paths: over.paths, db: over.db, workspace: over.workspace },
    vi.fn(async (): Promise<ModelSession> => {
      const made = mate();
      mates.push(made);
      return made;
    }),
    {
      now: hostClock,
      cardStore: over.cardStore,
      inbox,
      tasks,
      restartHold,
      killJobs,
      broadcastEvent: (event) => void said.push(event),
    },
  );
  supervisor.setFirstmateHooks({ notifyOp, retryConverse: vi.fn(), pokeInbox: vi.fn() });
  attachRestartHold(restartHold, {
    supervisor,
    firstmate: { pokeInbox: vi.fn() },
    inbox,
    tasks,
    now: hostClock,
  });
  const ids: string[] = [];
  for (const title of ["Publish", "Measure"]) {
    const { taskId } = await supervisor.intake.commission({
      title,
      intent: intentOf(`Start ${title}`),
    });
    ids.push(taskId);
    await settle();
  }
  const [publish, measure] = ids as [string, string];
  const [first, second] = mates as [ReturnType<typeof mate>, ReturnType<typeof mate>];
  const halt = (as: CaptainHeld, ...lanes: string[]) => {
    for (const lane of lanes) held.set(lane, as);
    core?.halt(lanes, as);
  };
  const goOn = (lane?: string) => {
    if (lane === undefined) held.clear();
    else held.delete(lane);
    core?.goOn(lane);
  };
  /** The ticker's passes, an hour on: past every grace and every idle rung. */
  const hour = async () => {
    clock.now += minutes(60);
    await supervisor.watch.sweepInbox(clock.now);
    supervisor.watch.reconcileIdle(clock.now);
    supervisor.watch.sendQuietLooks();
    await supervisor.watch.sweepGates(clock.now);
    await settle();
    await settle();
  };
  const busy = (taskId: string) => supervisor.facts.turnStartedAt(taskId) !== null;
  const resumed = (taskId: string) =>
    inbox
      .allFor(taskId)
      .flatMap(({ facts }) => (facts?.kind === "turn-resumed" ? [facts.stopped] : []));
  return {
    supervisor,
    tasks,
    inbox,
    held,
    publish,
    measure,
    first,
    second,
    mates,
    killJobs,
    notifyOp,
    said,
    halt,
    goOn,
    hour,
    busy,
    resumed,
    lanes: () => core?.lanes() ?? [],
    waiting: () => core?.waiting() ?? [],
  };
}

it("Pause lets the step end, then nothing moves, however long, and nobody asks", async () => {
  const at = await atWork();
  at.halt("paused", at.publish);
  expect(at.first.aborts).toEqual([]);
  expect(at.waiting()).toEqual([
    { lane: at.publish, title: "Publish", crashed: false, held: "paused", ending: true },
  ]);
  at.first.stops[0]?.stop();
  await settle();
  expect(at.busy(at.publish)).toBe(false);
  expect(at.waiting()).toEqual([
    { lane: at.publish, title: "Publish", crashed: false, held: "paused" },
  ]);
  const prompts = at.first.promptCalls.length;
  for (let hours = 0; hours < 5; hours += 1) await at.hour();
  expect(at.first.promptCalls).toHaveLength(prompts);
  expect(at.notifyOp).not.toHaveBeenCalled();
  expect(at.killJobs).not.toHaveBeenCalled();
  // The other one works on.
  expect(at.busy(at.measure)).toBe(true);
  await at.supervisor.disposeAll();
});

it("Continue wakes it once, with the reason its turn stopped", async () => {
  const at = await atWork();
  at.halt("paused", at.publish);
  at.first.stops[0]?.stop();
  await settle();
  const prompts = at.first.promptCalls.length;
  at.goOn(at.publish);
  await vi.waitFor(() => expect(at.first.promptCalls).toHaveLength(prompts + 1));
  expect(at.first.promptCalls.at(-1)).toContain("because the captain paused you");
  expect(at.waiting()).toEqual([]);
  await at.supervisor.disposeAll();
});

it("a pause taken back before the step ended leaves the turn as it was", async () => {
  const at = await atWork();
  at.halt("paused", at.publish, at.measure);
  at.goOn(at.publish);
  await settle();
  expect(at.first.stops[0]?.signal?.aborted).toBe(true);
  expect(at.busy(at.publish)).toBe(true);
  expect(at.resumed(at.publish)).toEqual([]);
  expect(at.second.stops[0]?.signal?.aborted).toBe(false);
  // The captain's own words to the other end its pause as well.
  await at.supervisor.steer.steerCrewmate(at.measure, "use the new key", "captain");
  await settle();
  expect(at.second.stops[0]?.signal?.aborted).toBe(true);
  expect(at.busy(at.measure)).toBe(true);
  // Both can be paused again.
  at.halt("paused", at.publish);
  expect(at.first.stops).toHaveLength(2);
  await at.supervisor.disposeAll();
});

it("Stop cuts the turn at once and ends the client with what it left running", async () => {
  const at = await atWork();
  at.halt("stopped", at.publish);
  await settle();
  expect(at.first.aborts).toHaveLength(1);
  expect(at.first.stops).toEqual([]);
  expect(at.first.detaches).toBe(1);
  expect(at.killJobs).toHaveBeenCalledWith(at.publish);
  expect(at.busy(at.publish)).toBe(false);
  expect(at.resumed(at.publish)).toEqual(["captain-stopped"]);
  await at.hour();
  expect(at.busy(at.publish)).toBe(false);
  expect(at.notifyOp).not.toHaveBeenCalled();
  at.goOn();
  await vi.waitFor(() =>
    expect(at.mates.flatMap(({ promptCalls }) => promptCalls).join("\n")).toContain(
      "The captain stopped your last turn part way",
    ),
  );
  await at.supervisor.disposeAll();
});

it("Stop after Pause does not wait for the step, and leaves one reason", async () => {
  const at = await atWork();
  at.halt("paused", at.publish);
  at.halt("stopped", at.publish);
  await settle();
  expect(at.first.aborts).toHaveLength(1);
  expect(at.busy(at.publish)).toBe(false);
  expect(at.resumed(at.publish)).toEqual(["captain-stopped"]);
  expect(at.waiting()).toEqual([
    { lane: at.publish, title: "Publish", crashed: false, held: "stopped" },
  ]);
  await at.supervisor.disposeAll();
});

it("the first mate reads why it is still, and its own message waits", async () => {
  const at = await atWork();
  at.halt("paused", at.publish);
  at.first.stops[0]?.stop();
  await settle();
  expect(await at.supervisor.steer.steerCrewmate(at.publish, "carry on please")).toBe(
    "recorded-held",
  );
  expect(heldSteerText(at.publish, at.supervisor.facts.laneHold(at.publish))).toContain(
    "paused by the captain",
  );
  expect(at.supervisor.facts.crewStatus(at.publish)[0]?.hold).toBe(
    "paused by the captain, until the captain continues it or writes to its crewmate",
  );
  expect(at.supervisor.facts.crewStatus(at.measure)[0]?.hold).toBeUndefined();
  expect(at.tasks.timeline(at.publish).map(({ text }) => text)).toContain("paused by the captain");
  await at.supervisor.disposeAll();
});

it("a turn that begins by itself on a held lane is ended too", async () => {
  const at = await atWork();
  at.halt("paused", at.publish);
  at.first.stops[0]?.stop();
  await settle();
  at.first.emit({ type: "continuation_started" });
  expect(at.busy(at.publish)).toBe(true);
  expect(at.first.stops).toHaveLength(2);
  await at.supervisor.disposeAll();
});

it.each([
  "paused",
  "stopped",
] as const)("a turn still being prepared does not begin once %s, and goes whole on Continue", async (as) => {
  const install = deferred<{ outcome: "skipped" }>();
  const at = await atWork(install.promise);
  const prompts = () => at.mates.flatMap(({ promptCalls }) => promptCalls).join("\n");
  at.halt(as, at.publish);
  install.resolve({ outcome: "skipped" });
  await settle();
  await at.hour();
  expect(prompts()).toContain("Start Measure");
  expect(prompts()).not.toContain("Start Publish");
  at.goOn(at.publish);
  await vi.waitFor(() => expect(prompts()).toContain("Start Publish"));
  await at.supervisor.disposeAll();
});

it("names every lane there is", async () => {
  const at = await atWork();
  expect(new Set(at.lanes())).toEqual(new Set(["firstmate", at.publish, at.measure]));
  await at.supervisor.disposeAll();
});
