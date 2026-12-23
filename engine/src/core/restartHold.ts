import { AsyncResource } from "node:async_hooks";
import type { CrewSupervisor } from "./orchestrator/crewSupervisor";
import type { FirstmateAgent } from "./orchestrator/firstmateAgent";
import { standingAuthorization } from "./orchestrator/mergeAuthorization";
import { FIRSTMATE_RECIPIENT, type InboxStore } from "./storage/inboxStore";
import type { TaskService } from "./tasks/taskService";

/** A lane that waits for the captain, and what would go on with it. */
export type WaitingLane = {
  /** The task's id, or `firstmate`. */
  lane: string;
  title?: string;
  /** The app stopped unexpectedly under its turn twice in a row: going on with all leaves it out. */
  crashed: boolean;
};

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
  /** The captain acted on this lane: it waits no more. */
  release(lane: string): void;
  /** The core's side of the captain's Continue, once the crew and the first mate exist. */
  attach(core: {
    /**
     * Sets going what the host has just released: one lane, or without one
     * all of them. One lane named also answers its crash hold.
     */
    goOn(lane?: string): void;
    /** The lanes that wait and have something to go on with. */
    waiting(): WaitingLane[];
  }): void;
};

/** What the first mate is told of a task only the captain can set going. i18n-exempt: served to the agent */
export function ownerHoldWords(taskId: string, crashed: boolean): string {
  return crashed
    ? `Task ${taskId} is stopped, because the app ended unexpectedly twice in a row during its turn, and only the captain can set it going again.`
    : `Task ${taskId} is stopped since the app was closed, until the captain continues it or writes to its crewmate.`;
}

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
  const goOn = (lane?: string): void => {
    if (lane === undefined || lane === FIRSTMATE_RECIPIENT) firstmate.pokeInbox();
    if (lane === FIRSTMATE_RECIPIENT) return;
    if (lane === undefined) void supervisor.watch.sweepInbox(now());
    else {
      inbox.unstick(lane);
      supervisor.watch.deliverLane(lane);
    }
    for (const { id } of lane === undefined ? tasks.listLive() : [{ id: lane }]) {
      const task = tasks.get(id);
      if (task?.pendingSettle || standingAuthorization(task?.delivery)) supervisor.settling.kept.goOn(id);
    }
    // Work that waited to start, and timed waits that ended meanwhile.
    void supervisor.watch.sweepGates(now());
  };
  const waiting = (): WaitingLane[] => {
    const lanes = new Set(inbox.recipientsWithRows().filter((lane) => tasks.get(lane)));
    for (const { id } of tasks.graph.listReady()) lanes.add(id);
    const found = [...lanes].flatMap((lane): WaitingLane[] => {
      const held = supervisor.facts.ownerHold(lane);
      const title = tasks.get(lane)?.title;
      return held ? [{ lane, ...(title ? { title } : {}), crashed: held.crashed }] : [];
    });
    const firstmateWaits =
      hold.holds(FIRSTMATE_RECIPIENT) && inbox.allFor(FIRSTMATE_RECIPIENT).length > 0;
    return firstmateWaits ? [{ lane: FIRSTMATE_RECIPIENT, crashed: false }, ...found] : found;
  };
  // The host calls from outside this core: each call runs as this core's own (`OwnCore`).
  hold.attach({ goOn: AsyncResource.bind(goOn), waiting: AsyncResource.bind(waiting) });
}
