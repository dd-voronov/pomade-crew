import type { CaptainHeld } from "../restartHold";
import { isLead, leadOf } from "./chain";
import type { CrewCore } from "./crewCore";
import type { TaskRuntime } from "./crewRuntime";

/** A turn that is ending: its lane row, and how a pause not carried out yet is taken back. */
type Ending = { as: CaptainHeld; row: number | undefined; back: AbortController };

/**
 * The captain's Pause and Stop (`RestartHold`): the host holds the lanes,
 * and this ends the crewmates' turns on them. Paused, a turn stops where
 * nothing is lost: the calls it runs finish and keep their results, and no
 * other starts. Stopped, it is cut at once, and its client goes with
 * whatever it left running. Either way its end is a pause, never a report or
 * an interrupt, so a kept merge approval stands, and a lane row carries it on
 * once the captain lets it go on (`turn-resumed`). The first mate's own turn
 * is short and ends by itself.
 */
export class CaptainHalts {
  private readonly endings = new Map<string, Ending>();

  constructor(private readonly core: CrewCore) {}

  halt(lanes: readonly string[], as: CaptainHeld): void {
    for (const lane of lanes) {
      const record = this.core.options.tasks.get(lane);
      if (!record) continue;
      if (isLead(record)) this.tellLead(lane, as);
      const above = leadOf(this.core.options.tasks, lane);
      if (above && !lanes.includes(above.id) && !this.core.facts.ownerHold(above.id))
        this.core.leadCards.stopped(lane, as);
      this.core.options.tasks.note(lane, `${as} by the captain`, { news: true, actor: "captain" });
      const task = this.core.tasks.get(lane);
      if (!task) continue;
      this.end(task, as);
      if (as === "stopped") this.endClient(task);
    }
    this.core.facts.broadcastCrewCounts();
  }

  /** The lead reads it when it goes on, with whatever the captain wrote to it. */
  private tellLead(lane: string, as: CaptainHeld): void {
    const { inbox } = this.core.options;
    inbox.withdraw(
      inbox.allFor(lane).flatMap((row) => (row.facts?.kind === "lead-halted" ? [row.id] : [])),
    );
    inbox.enqueue(lane, { facts: { kind: "lead-halted", as } });
  }

  /** A turn its client began by itself, such as on the end of a background command. */
  turnBegan(task: TaskRuntime): void {
    const hold = this.core.facts.ownerHold(task.id);
    if (hold) this.end(task, hold.as ?? "paused");
  }

  /** Whether the lane's turn is still ending. */
  ending(lane: string): boolean {
    return this.endings.has(lane);
  }

  /** Lanes the host no longer holds: a pause that has not stopped its turn yet is taken back. */
  letGo(): void {
    for (const [lane, { back }] of [...this.endings])
      if (!this.core.facts.ownerHold(lane)) back.abort();
  }

  private end(task: TaskRuntime, as: CaptainHeld): void {
    const { session, turn } = task;
    if (!session || !turn.running || turn.closing) return;
    const { inbox } = this.core.options;
    const before = this.endings.get(task.id);
    if (before && (before.as === as || before.as === "stopped")) return;
    // An update or a cost limit already ends it, with a row of its own.
    if (turn.pause && !before) return;
    if (before?.row !== undefined) inbox.withdraw([before.row]);
    // A quiet look leaves nothing to carry on.
    const row =
      task.quietLook === undefined
        ? inbox.enqueue(task.id, { facts: { kind: "turn-resumed", stopped: `captain-${as}` } })
        : undefined;
    turn.hold({ halted: true, ...(row === undefined ? {} : { row }) });
    const ending: Ending = { as, row, back: new AbortController() };
    this.endings.set(task.id, ending);
    const stopped =
      as === "paused" && session.stopSafely
        ? session.stopSafely({ signal: ending.back.signal })
        : session.abort().then(() => "stopped" as const);
    void stopped
      .then((outcome) => {
        if (outcome === "stopped") return this.core.turns.untilTurnOver(task);
        // Taken back before it was cut: the turn goes on as if never asked.
        if (this.endings.get(task.id) !== ending) return;
        if (turn.pause?.halted) turn.takePause();
        if (row !== undefined) inbox.withdraw([row]);
      })
      .catch((caught: unknown) => {
        console.warn("[crew] a turn the captain halted could not be stopped:", caught);
      })
      .finally(() => {
        if (this.endings.get(task.id) === ending) this.endings.delete(task.id);
      });
  }

  /** The client goes once its turn is over, and its background commands with it. */
  private endClient(task: TaskRuntime): void {
    this.core.options.killJobs?.(task.id);
    if (!task.session) return;
    task.clientLetGo = true;
    void task.session.detach().catch((caught: unknown) => {
      console.warn(`[crew] could not end ${task.id}'s client:`, caught);
    });
  }
}
