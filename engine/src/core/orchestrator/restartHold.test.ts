/**
 * What a restart holds until the captain goes on with it
 * (`HostCapabilities.restartHold`, src/core/restartHold.ts): each case leaves
 * work behind in one crew, starts the next over the same records, and reads
 * what its crewmates were served.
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
import { approved, REPAIRED, repair } from "../../../tests/helpers/crewHarnessGit";
import { idleLadderHarness, minutes, settle } from "../../../tests/helpers/idleLadderHarness";
import { heldSteerText } from "../pi/crewTools";
import {
  attachRestartHold,
  type CaptainHeld,
  type RestartHold,
  type WaitingLane,
} from "../restartHold";
import type { CardStore } from "../storage/cardStore";
import { FIRSTMATE_RECIPIENT, InboxStore } from "../storage/inboxStore";
import { TaskService } from "../tasks/taskService";
import { createChangeDelivery } from "./changeDelivery";
import { SettleService } from "./settleService";

vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);

fakeCrewTimersEachTest();
const { clock, hostClock, clockedSetup } = idleLadderHarness();

/** A host that holds what it is told to, and goes on as the captain's Continue does. */
function hostHold(keeps: "all" | "none") {
  const held = new Set<string>();
  const halted = new Map<string, CaptainHeld>();
  let core: Parameters<RestartHold["attach"]>[0] | undefined;
  const hold: RestartHold = {
    begin: (lanes) => {
      if (keeps === "all") for (const lane of lanes) held.add(lane);
    },
    holds: (lane) => held.has(lane),
    heldAs: (lane) => (held.has(lane) ? halted.get(lane) : undefined),
    release: (lane) => void held.delete(lane),
    attach: (given) => {
      core = given;
    },
  };
  return {
    hold,
    held,
    waiting: (): WaitingLane[] => core?.waiting() ?? [],
    halt: (as: CaptainHeld, lane: string) => {
      held.add(lane);
      halted.set(lane, as);
      core?.halt([lane], as);
    },
    goOn: (lane?: string) => {
      if (lane === undefined) held.clear();
      else held.delete(lane);
      core?.goOn(lane);
    },
  };
}

/** Two crewmates cut under their first turn, and the app started again over their records. */
async function restarted(options: {
  keeps: "all" | "none" | "no host's word";
  crashes?: number;
  before?: (tasks: TaskService, cards: CardStore) => void;
  /** Nothing passes after the start: the cut turns' rows are still in the grace of their last attempt. */
  soon?: true;
}) {
  const first = clockedSetup(fakeCrewmate(), { crewmates: [fakeCrewmate(), fakeCrewmate()] });
  const ids: string[] = [];
  for (const title of ["Publish", "Measure"]) {
    const { taskId } = await first.supervisor.intake.commission({
      title,
      intent: intentOf(`Start ${title}`),
    });
    ids.push(taskId);
    await settle();
  }
  options.before?.(first.tasks, first.cardStore);
  let running = first.supervisor;
  let mates: FakeCrewmate[] = [];
  let host = hostHold("none");
  let inbox = first.inbox;
  const pokeInbox = vi.fn();
  const notifyOp = vi.fn();
  for (let launch = 0; launch < (options.crashes ?? 1); launch += 1) {
    void running.disposeAll();
    mates = [];
    host = hostHold(options.keeps === "all" ? "all" : "none");
    inbox = new InboxStore(first.db, { now: hostClock });
    const tasks = new TaskService({ db: first.db, strict: true, now: hostClock });
    inbox.resetInFlight([], { unexpected: options.crashes !== undefined });
    host.hold.begin([FIRSTMATE_RECIPIENT, ...tasks.listLive().map((record) => record.id)]);
    running = reboot(
      { paths: first.paths, db: first.db, workspace: first.workspace },
      vi.fn(async (): Promise<ModelSession> => {
        const mate = fakeCrewmate();
        const { abort } = mate;
        mate.abort = async (failure) => {
          await abort(failure);
          mate.finishPrompt();
        };
        mates.push(mate);
        return mate;
      }),
      {
        now: hostClock,
        cardStore: first.cardStore,
        inbox,
        tasks,
        ...(options.keeps === "no host's word" ? {} : { restartHold: host.hold }),
      },
    );
    running.setFirstmateHooks({ notifyOp, retryConverse: vi.fn(), pokeInbox });
    attachRestartHold(host.hold, {
      supervisor: running,
      firstmate: { pokeInbox },
      inbox,
      tasks,
      now: hostClock,
    });
    running.watch.announceCarryOn();
    running.turns.tellCrashHolds();
    if (!options.soon) await pass(running);
  }
  const [publish, measure] = ids as [string, string];
  return {
    supervisor: running,
    host,
    inbox,
    db: first.db,
    tasks: first.tasks,
    pokeInbox,
    notifyOp,
    publish,
    measure,
    served: () => mates.flatMap((mate) => mate.promptCalls).join("\n---\n"),
    opened: () => mates.length,
  };
}

/** The ticker's passes, an hour on: past every grace and every idle rung. */
async function pass(supervisor: ReturnType<typeof reboot>): Promise<void> {
  clock.now += minutes(60);
  await supervisor.watch.sweepInbox(clock.now);
  supervisor.watch.reconcileIdle(clock.now);
  await supervisor.watch.sweepGates(clock.now);
  await settle();
  await settle();
}

it("moves nothing after a restart that holds: no turn, no wake, however long it waits", async () => {
  const at = await restarted({ keeps: "all" });
  for (let hour = 0; hour < 5; hour += 1) await pass(at.supervisor);
  expect(at.opened()).toBe(0);
  expect(at.notifyOp).not.toHaveBeenCalled();
  expect(at.inbox.allFor(at.publish)).toHaveLength(1);
  expect(at.host.waiting()).toEqual(
    expect.arrayContaining([
      { lane: at.publish, title: "Publish", crashed: false },
      { lane: at.measure, title: "Measure", crashed: false },
    ]),
  );
  await at.supervisor.disposeAll();
});

it("starts no work that became ready, until the captain goes on", async () => {
  let ready = "";
  const at = await restarted({
    keeps: "all",
    before: (tasks) => {
      ready = tasks.create({
        id: "later",
        repoId: null,
        title: "Later",
        kind: "work",
        prompt: "Start Later",
      }).id;
    },
  });
  expect(at.tasks.get(ready)?.status).toBe("open");
  expect(at.host.waiting().map(({ lane }) => lane)).toContain(ready);
  // The first mate's start is not the captain's word.
  expect(await at.supervisor.starts.startQueuedNow(ready)).toContain("until the captain");
  await settle();
  expect(at.opened()).toBe(0);
  at.host.goOn(ready);
  await vi.waitFor(() => expect(at.served()).toContain("Start Later"));
  expect(at.served()).not.toContain("Start Publish");
  await at.supervisor.disposeAll();
});

it("goes on with one crewmate alone, then with all", async () => {
  const at = await restarted({ keeps: "all" });
  at.host.goOn(at.publish);
  await vi.waitFor(() => expect(at.served()).toContain("Start Publish"));
  await pass(at.supervisor);
  expect(at.served()).not.toContain("Start Measure");
  expect(at.pokeInbox).not.toHaveBeenCalled();
  at.host.goOn();
  await vi.waitFor(() => expect(at.served()).toContain("Start Measure"));
  expect(at.pokeInbox).toHaveBeenCalled();
  expect(at.host.waiting()).toEqual([]);
  await at.supervisor.disposeAll();
});

it("goes on at once, also right after the restart", async () => {
  const at = await restarted({ keeps: "all", soon: true });
  at.host.goOn(at.publish);
  await settle();
  expect(at.served()).toContain("Start Publish");
  expect(at.served()).not.toContain("Start Measure");
  at.host.goOn();
  await settle();
  expect(at.served()).toContain("Start Measure");
  await at.supervisor.disposeAll();
});

it("goes on by itself after a restart that holds nothing", async () => {
  const at = await restarted({ keeps: "none" });
  expect(at.served()).toContain("Start Publish");
  expect(at.served()).toContain("Start Measure");
  await at.supervisor.disposeAll();
});

it("says that the closing app cut the turn and nobody else, and of the captain's own Stop that it was theirs", async () => {
  const at = await restarted({ keeps: "none" });
  const nobody = "Nobody refused or interrupted you";
  expect(at.served().split(nobody)).toHaveLength(3);
  at.host.halt("stopped", at.publish);
  await settle();
  await pass(at.supervisor);
  at.host.goOn(at.publish);
  await vi.waitFor(() =>
    expect(at.served()).toContain("The captain stopped your last turn part way"),
  );
  expect(at.served().split(nobody)).toHaveLength(3);
  await at.supervisor.disposeAll();
});

it.each(["stopped", "paused"] as const)(
  "a crewmate %s in the wait after a restart stays still until the captain goes on with it",
  async (as) => {
    const at = await restarted({ keeps: "none", soon: true });
    expect(at.opened()).toBe(0);
    at.host.halt(as, at.publish);
    for (let hour = 0; hour < 3; hour += 1) await pass(at.supervisor);
    expect(at.served()).not.toContain("Start Publish");
    expect(at.served()).toContain("Start Measure");
    expect(at.host.waiting()).toEqual([
      { lane: at.publish, title: "Publish", crashed: false, held: as },
    ]);
    at.host.goOn(at.publish);
    await vi.waitFor(() => expect(at.served()).toContain("Start Publish"));
    await at.supervisor.disposeAll();
  },
);

it("the captain's own message goes on with that crewmate alone", async () => {
  const at = await restarted({ keeps: "all" });
  await at.supervisor.steer.steerCrewmate(at.publish, "use the new key", "captain");
  await vi.waitFor(() => expect(at.served()).toContain("use the new key"));
  await pass(at.supervisor);
  expect(at.served()).not.toContain("Start Measure");
  expect(at.host.held).toEqual(new Set([FIRSTMATE_RECIPIENT, at.measure]));
  await at.supervisor.disposeAll();
});

it("keeps the first mate's message for a held crewmate, says so, and moves nothing", async () => {
  const at = await restarted({ keeps: "all" });
  const answer = await at.supervisor.steer.steerCrewmate(at.publish, "carry on please");
  expect(answer).toBe("recorded-held");
  const hold = at.supervisor.facts.laneHold(at.publish);
  expect(hold).toEqual({ kind: "owner", crashed: false });
  expect(heldSteerText(at.publish, hold)).toContain("until the captain continues it");
  expect((await at.supervisor.moves.requestMove(at.publish, { by: "firstmate" })).ok).toBe(false);
  await pass(at.supervisor);
  expect(at.opened()).toBe(0);
  at.host.goOn(at.publish);
  await vi.waitFor(() => expect(at.served()).toContain("carry on please"));
  await at.supervisor.disposeAll();
});

it("after two crashes in a row only the captain sets a crewmate going, and all's Continue leaves it", async () => {
  const at = await restarted({ keeps: "none", crashes: 2 });
  expect(at.opened()).toBe(0);
  expect(at.inbox.stuck(at.publish)).toMatchObject({ crashes: 2 });
  // The first mate is not woken for what it cannot answer, and its message is kept.
  expect(at.notifyOp).not.toHaveBeenCalled();
  await at.supervisor.steer.steerCrewmate(at.publish, "carry on please");
  at.host.goOn();
  await pass(at.supervisor);
  expect(at.opened()).toBe(0);
  expect(at.host.waiting()).toContainEqual({ lane: at.publish, title: "Publish", crashed: true });
  // Its own Continue is the captain's look at it; so is a message.
  at.host.goOn(at.publish);
  await pass(at.supervisor);
  expect(at.served()).toContain("Start Publish");
  expect(at.served()).not.toContain("Start Measure");
  await at.supervisor.steer.steerCrewmate(at.measure, "look at the disk first", "captain");
  await pass(at.supervisor);
  expect(at.served()).toContain("look at the disk first");
  await at.supervisor.disposeAll();
});

it("under a host that gives no word, the first mate's message ends the hold after two crashes", async () => {
  const at = await restarted({ keeps: "no host's word", crashes: 2 });
  expect(at.opened()).toBe(0);
  expect(at.notifyOp).toHaveBeenCalled();
  await at.supervisor.steer.steerCrewmate(at.publish, "carry on please");
  await pass(at.supervisor);
  expect(at.served()).toContain("carry on please");
  await at.supervisor.disposeAll();
});

it("takes up a landing the quit cut off only once the captain goes on with its task", async () => {
  const asked = vi
    .spyOn(SettleService.prototype, "reportCardSettle")
    .mockResolvedValue({ ok: true, text: "Merged." });
  const landing = (tasks: TaskService) => {
    for (const { id } of tasks.listLive())
      tasks.delivery.setPendingSettle(id, {
        mode: "land",
        actor: "captain",
        requestedAt: clock.now,
        proceedWithOpen: false,
      });
  };
  try {
    const at = await restarted({ keeps: "all", before: landing });
    expect(asked).not.toHaveBeenCalled();
    at.host.goOn(at.publish);
    expect(asked.mock.calls.map(([taskId, mode]) => [taskId, mode])).toEqual([[at.publish, "land"]]);
    await at.supervisor.steer.steerCrewmate(at.measure, "go on", "captain");
    expect(asked.mock.calls.map(([taskId]) => taskId)).toEqual([at.publish, at.measure]);
    await at.supervisor.disposeAll();
    asked.mockClear();
    const free = await restarted({ keeps: "none", before: landing });
    expect(asked).toHaveBeenCalledTimes(2);
    await free.supervisor.disposeAll();
  } finally {
    asked.mockRestore();
  }
});

it("sends no kept merge while its task waits, and sends it once the captain goes on", async () => {
  const host = hostHold("none");
  const h = await approved({ referenced: true });
  h.forge.readiness = "conflict";
  h.supervisor.cardActions.act(h.card.id, "merge");
  await vi.waitFor(() => expect(h.authorization()?.waiting?.on).toBe("conflict"));
  h.forge.readiness = "clean";
  h.forge.headSha = REPAIRED;
  h.forge.states = ["pending"];
  await h.declare(repair("none"));
  h.crewmate.finishPrompt();
  await vi.waitFor(() => expect(h.authorization()?.waiting?.on).toBe("checks"));
  await h.supervisor.disposeAll();
  h.forge.states = ["success"];
  host.held.add(h.taskId);
  const tasks = new TaskService({ db: h.db, strict: true });
  const delivery = createChangeDelivery({ tasks, repos: h.repos, forgeFor: () => h.forge });
  const supervisor = reboot(
    { paths: h.paths, db: h.db, workspace: h.workspace },
    vi.fn(async () => fakeCrewmate()),
    {
      repos: h.repos,
      tasks,
      restartHold: host.hold,
      mergeReview: (id, review, guard) => delivery.reviews.mergeReview(id, review, guard),
      readPull: (id, number) => delivery.merges.pullState(id, number),
    },
  );
  supervisor.setFirstmateHooks({ notifyOp: vi.fn(), retryConverse: vi.fn() });
  attachRestartHold(host.hold, {
    supervisor,
    firstmate: { pokeInbox: vi.fn() },
    inbox: new InboxStore(h.db),
    tasks,
    now: Date.now,
  });
  supervisor.settling.kept.reconcileMergeAuthorizations(Date.now() + minutes(600));
  await settle();
  expect(h.forge.merges).toEqual([]);
  host.goOn(h.taskId);
  await vi.waitFor(() => expect(h.forge.merges).toEqual([REPAIRED]));
  await supervisor.disposeAll();
});

/** The captain chose Review carefully on a merge card, and the app was cut before the review existed. */
function reviewChosen(tasks: TaskService, cards: CardStore): void {
  const publish = tasks.list().find(({ title }) => title === "Publish");
  if (!publish) throw new Error("Publish is not there");
  cards.upsert({
    id: "merge-publish",
    author: "crewmate",
    priority: 50,
    meta: "",
    status: "ready",
    title: "Publish",
    body: "<p>It is ready.</p>",
    taskId: publish.id,
    createdAt: clock.now,
    actions: [{ id: "review-carefully", label: "Review carefully", care: "reviewed" }],
  });
  cards.resolve("merge-publish", "review-carefully");
  tasks.updateFields(publish.id, { policies: { rigor: "reviewed" } }, "captain");
}

it("starts the review the captain chose and the app was cut in, once they go on", async () => {
  const at = await restarted({ keeps: "all", before: reviewChosen });
  const commissioned = vi.spyOn(at.supervisor.intake, "commissionReview");
  commissioned.mockImplementation(async (_brief, builder) => {
    const review = at.tasks.create({
      id: "review-1",
      repoId: null,
      title: "Review: Publish",
      kind: "work",
      parentId: builder,
      shape: { kind: "review" },
      prompt: "Review it",
    });
    return { taskId: review.id, review: { head: "a".repeat(40) } } as never;
  });
  at.host.goOn(at.measure);
  await settle();
  expect(commissioned).not.toHaveBeenCalled();
  at.host.goOn(at.publish);
  await settle();
  expect(commissioned.mock.calls.map(([, builder]) => builder)).toEqual([at.publish]);
  // It is there now: another Continue starts no second one.
  at.host.goOn();
  await settle();
  expect(commissioned).toHaveBeenCalledTimes(1);
  await at.supervisor.disposeAll();
});

it("starts a cut review by itself where nothing is held, and says what stops it", async () => {
  const at = await restarted({ keeps: "none", before: reviewChosen });
  // The work has no repository here, so the review can't be made, and the first mate hears it.
  expect(at.notifyOp.mock.calls.map(([wake]) => wake.facts)).toContainEqual(
    expect.objectContaining({ kind: "card-action-undone", undone: "start-review" }),
  );
  await at.supervisor.disposeAll();
});
