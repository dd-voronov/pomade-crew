import { AsyncResource } from "node:async_hooks";
import { leadOf } from "./orchestrator/chain";
import { isStandingNotice } from "./orchestrator/crewFacts";
import type { CrewSupervisor } from "./orchestrator/crewSupervisor";
import type { FirstmateAgent } from "./orchestrator/firstmateAgent";
import { standingAuthorization } from "./orchestrator/mergeAuthorization";
import { lanesUnder } from "./orchestrator/programRules";
import { FIRSTMATE_RECIPIENT, INBOX_GRACE_MS, type InboxStore } from "./storage/inboxStore";
import type { TaskService } from "./tasks/taskService";

/** A lane that waits for the captain, and what would go on with it. */
export type WaitingLane = {
  /** The task's id, or `firstmate`. */
  lane: string;
  title?: string;
  /** The app stopped unexpectedly under its turn twice in a row: going on with all leaves it out. */
  crashed: boolean;
  /** The captain paused or stopped it; absent, a restart holds it. */
  held?: CaptainHeld;
  /** Its turn has not ended yet. */
  ending?: true;
};

/** How the captain keeps a lane still: its turn ended at a safe point, or at once with its client. */
export type CaptainHeld = "paused" | "stopped";

/**
 * The host's word on what a restart holds until the captain goes on with it.
 * A lane is a task's id or `firstmate`. The host decides which lanes wait
 * and remembers it; the core asks before it starts anything on a lane
 * (`CrewFacts.ownerHold`), and tells the host of the captain's own acts,
 * each of which ends the wait of the lane it was for. Under a host that
 * gives none, everything goes on after a restart.
 */
export type RestartHold = {
  /** Once at the start, before anything can move: every lane there is. */
  begin(lanes: readonly string[]): void;
  holds(lane: string): boolean;
  /** For a lane it holds: the captain's own pause or stop; undefined, a restart's. */
  heldAs?(lane: string): CaptainHeld | undefined;
  /** The captain acted on this lane: it waits no more. */
  release(lane: string): void;
  /** The core's side of the captain's Continue, once the crew and the first mate exist. */
  attach(core: {
    /**
     * Sets going what the host has just released: one lane, or without one
     * all of them. One lane named also answers its crash hold.
     */
    goOn(lane?: string): void;
    /** Every lane there is now: `firstmate`, and each task that is not closed. */
    lanes(): string[];
    /** The lanes that are held and let go with one: the programs its task started, and their parts; a team lead's crew. */
    under(lane: string): string[];
    /** Whether a lane is of a team lead's crew: paused by itself, it stays so when its lead goes on. */
    ofCrew(lane: string): boolean;
    /** Ends the crewmates' turns on lanes the host has just begun to hold (`CaptainHalts`). */
    halt(lanes: readonly string[], as: CaptainHeld): void;
    /** The lanes that wait and have something to go on with. */
    waiting(): WaitingLane[];
  }): void;
};

export function attachRestartHold(
  hold: RestartHold,
  core: {
    supervisor: CrewSupervisor;
    firstmate: Pick<FirstmateAgent, "pokeInbox">;
    inbox: InboxStore;
    tasks: TaskService;
    now: () => number;
  },
): void {
  const { supervisor, firstmate, inbox, tasks, now } = core;
  // The captain's word does not wait out the grace a cut turn's rows have from their last attempt.
  const deliver = async (lanes: readonly string[]): Promise<void> => {
    for (const lane of lanes) await supervisor.watch.sweepTaskLane(lane, now() + INBOX_GRACE_MS);
  };
  const goOn = (lane?: string): void => {
    supervisor.halts.letGo();
    if (lane === undefined || lane === FIRSTMATE_RECIPIENT) firstmate.pokeInbox();
    if (lane === FIRSTMATE_RECIPIENT) return;
    const own = lane === undefined ? undefined : [lane, ...lanesUnder(tasks, lane)];
    if (lane !== undefined) {
      inbox.unstick(lane);
      supervisor.leadCards.leavesBacklog(lane);
    }
    void deliver(own ?? inbox.recipientsWithRows());
    for (const id of own ?? tasks.listLive().map((task) => task.id)) {
      const task = tasks.get(id);
      if (task?.pendingSettle || standingAuthorization(task?.delivery)) supervisor.settling.kept.goOn(id);
    }
    supervisor.cardActions.merges.startCutReviews(lane);
    // Work that waited to start, and timed waits that ended meanwhile.
    void supervisor.watch.sweepGates(now());
  };
  const waiting = (): WaitingLane[] => {
    // A standing notice alone starts no turn: a lane with nothing else has nothing to go on with.
    const goesOn = (lane: string) => !inbox.allFor(lane).every(isStandingNotice);
    const lanes = new Set(
      inbox.recipientsWithRows().filter((lane) => tasks.get(lane) && goesOn(lane)),
    );
    for (const { id } of tasks.graph.listReady()) lanes.add(id);
    for (const { id } of tasks.listLive()) if (hold.heldAs?.(id)) lanes.add(id);
    const found = [...lanes].flatMap((lane): WaitingLane[] => {
      const held = supervisor.facts.ownerHold(lane);
      if (!held) return [];
      const title = tasks.get(lane)?.title;
      return [
        {
          lane,
          ...(title ? { title } : {}),
          crashed: held.crashed,
          ...(held.as ? { held: held.as } : {}),
          ...(supervisor.halts.ending(lane) ? { ending: true as const } : {}),
        },
      ];
    });
    if (!hold.holds(FIRSTMATE_RECIPIENT)) return found;
    const held = hold.heldAs?.(FIRSTMATE_RECIPIENT);
    if (!held && inbox.allFor(FIRSTMATE_RECIPIENT).length === 0) return found;
    return [{ lane: FIRSTMATE_RECIPIENT, crashed: false, ...(held ? { held } : {}) }, ...found];
  };
  // The host calls from outside this core: each call runs as this core's own (`OwnCore`).
  hold.attach({
    goOn: AsyncResource.bind(goOn),
    waiting: AsyncResource.bind(waiting),
    lanes: AsyncResource.bind(() => [FIRSTMATE_RECIPIENT, ...tasks.listLive().map(({ id }) => id)]),
    under: AsyncResource.bind((lane: string) => lanesUnder(tasks, lane)),
    ofCrew: AsyncResource.bind((lane: string) => leadOf(tasks, lane) !== undefined),
    halt: AsyncResource.bind((lanes: readonly string[], as: CaptainHeld) =>
      supervisor.halts.halt(lanes, as),
    ),
  });
  supervisor.cardActions.merges.startCutReviews();
}
