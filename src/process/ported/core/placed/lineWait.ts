import type { LoadDemand, LoadRun } from "@shared/load";
import { RUNS_ON_THIS_MAC } from "@shared/repos";

type Computer = { computerId: string | null; label: string };
/** A computer a move may go to, `moveTo` the value move_task's computer takes for it. */
type MoveDestination = Computer & { moveTo: string };
type TaskRun = LoadRun & { key: string; taskState: "open" | "finished" | "unknown" };
/**
 * The room the waiting computer's line last compared its first waiting run's ask
 * against: the sampled room less what running runs reserve, or installed memory
 * when nothing runs. A sampled reading alone can show far more than the line gives.
 */
export type LineRoom = { id: string; key: string; ask: LoadDemand; free: LoadDemand };
/**
 * A task with a run past the bound in this computer's line that could move
 * now: the oldest wait of its runs, where it could go, and what its move
 * would still wait for once its waiting run left the line.
 */
export type LineMoveOffer = {
  taskId: string;
  key: string;
  ageMs: number;
  to: MoveDestination[];
  waitsFor?: string[];
};
export type LineWaitFacts = Computer & {
  kind: "line-wait";
  run: TaskRun & { ageMs: number };
  running: TaskRun[];
  lineRoom?: LineRoom;
  destinations: (Computer & { room: LoadDemand })[];
  /** The one move card this computer's line keeps (`lineMoveCard`). */
  card?: string;
  /** Every task in this computer's line that could move when the wake was queued. */
  movable?: LineMoveOffer[];
  /**
   * Tasks in this line that could move but the captain kept on this
   * computer, by a card or a standing direction (`WorkShape.line_kept`):
   * they stay off the card.
   */
  kept?: string[];
  /** A wake saved before `movable`: this run's own destinations, without `moveTo`. */
  moveDestinations?: Computer[];
};

/**
 * The id of the one card offering moves out of a computer's line, so each
 * later wait revises that card instead of raising another beside it.
 */
export function lineMoveCard(computerId: string | null): string {
  return `line-move-${(computerId ?? "home").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

/** The value move_task's computer takes for a computer the line names. */
function moveTo({ computerId, label }: Computer): MoveDestination {
  return { computerId, label, moveTo: computerId ?? RUNS_ON_THIS_MAC };
}

/** What a wake offers, reading a wake saved before `movable` as an offer for its own run. */
export function lineMoveOffers(facts: LineWaitFacts): LineMoveOffer[] {
  if (facts.movable) return facts.movable;
  const to = (facts.moveDestinations ?? []).map(moveTo);
  return to.length
    ? [{ taskId: facts.run.taskId, key: facts.run.key, ageMs: facts.run.ageMs, to }]
    : [];
}

