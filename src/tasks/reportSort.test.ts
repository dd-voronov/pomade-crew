import { expect, it } from "vitest";

import { type SortFacts, type SortRow, sortReport } from "./reportSort.ts";

it.each<[string, SortFacts, SortRow, boolean]>([
  ["asks the Group Leader to act", { needsFirstmate: "new", card: "decision", moving: true }, "asked", true],
  ["asked in this turn already", { needsFirstmate: "told" }, "asked-told", false],
  ["holds work underway", { holdsWork: true, moving: true }, "holds-work", true],
  ["is finished, its note up", { finished: true, card: "note" }, "answer-up", true],
  ["is finished, its note up, and that was told", { finished: true, card: "note", finishTold: true }, "owners-turn", false],
  ["is finished, a decision up", { finished: true, card: "decision" }, "owners-turn", false],
  ["waits on the captain, a card up", { waitingOnCaptain: true, card: "note" }, "owners-turn", false],
  ["is finished", { finished: true, filed: true }, "finished", true],
  ["filed a follow-up", { filed: true, moving: true }, "filed", true],
  ["waits on work nobody has started", { waitsOnUnstarted: true, moving: true }, "unstarted-wait", true],
  ["stopped", { stop: true, moving: true }, "stopped", true],
  ["goes on by itself", { moving: true }, "moving", false],
  ["waits on the captain, no card up", { waitingOnCaptain: true }, "owner-unasked", true],
  ["says what it did, its note up", { card: "note" }, "report", true],
  ["says what it did", {}, "report", true],
])("sorts a report that %s", (_what, facts, row, wake) => {
  expect(sortReport(facts)).toEqual({ row, wake });
});
