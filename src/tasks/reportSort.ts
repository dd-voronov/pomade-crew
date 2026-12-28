// Whose turn it is once a crewmate's turn ended with a report: whether the agent that started it is told now.
// The order is Infinitary's (upstream `docs/report-sort.md`), with the rows of what Crew has; the first that
// fits decides.

/** What a report declares, and how its task stands as the turn ends. */
export type SortFacts = {
  /** It asks the Group Leader to act; `told` when this turn already told it and nothing new came since. */
  needsFirstmate?: "new" | "told";
  finished?: boolean;
  waitingOnCaptain?: boolean;
  /** It stopped its work until somebody starts it again. */
  stop?: boolean;
  /** An open card of the crewmate's: one that asks the Owner to decide before one that tells them something. */
  card?: "decision" | "note";
  /** An earlier report said it was finished with the note up, and was told. */
  finishTold?: boolean;
  /** Tasks at work wait on this one. */
  holdsWork?: boolean;
  /** Follow-ups its crewmate filed, not told yet. */
  filed?: boolean;
  /** It waits on a task nobody has started. */
  waitsOnUnstarted?: boolean;
  /** Something moves it with nobody's help: its own check-back, a text on its way to it, or work underway that it waits on. */
  moving?: boolean;
};

export type SortRow = "asked" | "asked-told" | "holds-work" | "answer-up" | "owners-turn" | "finished" | "filed" | "unstarted-wait" | "stopped" | "moving" | "owner-unasked" | "report";

const QUIET: ReadonlySet<SortRow> = new Set<SortRow>(["asked-told", "owners-turn", "moving"]);

export function sortReport(facts: SortFacts): { row: SortRow; wake: boolean } {
  const row = rowOf(facts);
  return { row, wake: !QUIET.has(row) };
}

function rowOf(facts: SortFacts): SortRow {
  if (facts.needsFirstmate) return facts.needsFirstmate === "told" ? "asked-told" : "asked";
  if (facts.holdsWork) return "holds-work";
  if (facts.finished && facts.card === "note" && !facts.finishTold) return "answer-up";
  if (facts.card === "decision" || (facts.card && (facts.waitingOnCaptain || facts.finished))) return "owners-turn";
  if (facts.finished) return "finished";
  if (facts.filed) return "filed";
  if (facts.waitsOnUnstarted) return "unstarted-wait";
  if (facts.stop) return "stopped";
  if (facts.moving) return "moving";
  return facts.waitingOnCaptain ? "owner-unasked" : "report";
}
