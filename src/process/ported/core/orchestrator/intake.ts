import { seatTool, seatWords } from "../axi/appToolWords";
import type { TaskRecord } from "../../../local/core/storage/taskRecords.ts";
import { describeStatus } from "../../../local/core/orchestrator/settleService.ts";
/** A blocks edge phrased for the feed (the old after-task wait). */
export function blockedText(blockers: TaskRecord[]): string {
  const names = blockers.map((blocker) => blocker.key).join(" and ");
  return `starts when ${names} ${blockers.length === 1 ? "finishes" : "finish"}`;
}

// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 976
  unknownTask: ({ ref, param }: { ref: string; param: string }) =>
        `Unknown task "${ref}" in ${param}. Use a task id or key from the context's crew, ${seatTool("crew_status")}, or ${seatWords("the tasks tool")}.`,
  // upstream line 170
  linkBlocks: ({ a, b }: { a: string; b: string }) =>
      `${a} blocks ${b} (${b} waits until ${a} closes)`,
  // upstream line 172
  linkRelated: ({ a, b }: { a: string; b: string }) =>
      `${a} is related to ${b}`,
  // upstream line 174
  linkDiscovered: ({ a, b }: { a: string; b: string }) =>
      `${a} was discovered from ${b}`,
  // upstream line 176
  linkReplaced: ({ a, b }: { a: string; b: string }) =>
      `${a} is replaced by ${b} (${b} does its work)`,
  // upstream line 1242
  linkKnown: ({ phrase }: { phrase: string }) =>
    `${phrase} was already recorded.`,
  // upstream line 1247
  linkRecorded: ({ phrase }: { phrase: string }) =>
    `Recorded: ${phrase}.`,
  // upstream line 1260
  linkMissing: ({ phrase }: { phrase: string }) =>
    `No such link: ${phrase}.`,
  // upstream line 1264
  linkRemoved: ({ phrase }: { phrase: string }) =>
    `Removed: ${phrase}.`,
  // upstream line 1284
  dropHeldLead: ({ handle }: { handle: string }) =>
    `Cannot drop ${handle} here: a crewmate holds it.`,
  // upstream line 1287
  dropCarriedWay: ({ who, key, by }: { who: string; key: string; by: string }) =>
      `When ${who} does ${key}'s work itself, close ${key} with ${seatTool("settle_task")} done, why carried_on, carried_by ${by}.`,
  // upstream line 1289
  dropDiscardWay: () =>
    `Discard it with ${seatTool("settle_task")} only when its work is not wanted.`,
  // upstream line 1295
  dropHeldWaits: ({ lead, names, key, one, carried, discard }: { lead: string; names: string; key: string; one: boolean; carried: (who: string, by?: string) => string; discard: string }) =>
      `${lead} It waits on ${names}. Leaving it waiting needs no one: the link already holds ${key} until ${one ? "that task closes" : "they close"}. ${one ? carried(names, names) : carried("one of them")} ${discard}`,
  // upstream line 1302
  dropHeld: ({ lead, carried, discard }: { lead: string; carried: (who: string) => string; discard: string }) =>
    `${lead} ${carried("another task")} ${discard}`,
  // upstream line 1334
  alreadyClosed: ({ handle, record }: { handle: string; record: TaskRecord }) =>
        `${handle} is already ${describeStatus(record)}.`,
  // upstream line 1400
  closedCarriedOn: ({ handle, other, named }: { handle: string; other: string; named: string }) =>
      `Closed ${handle} as done: ${other} carries on its work.${named ? ` Dropped ${named} as superseded.` : ""}`,
  // upstream line 1401
  dropped: ({ dropped, handle, named }: { dropped: readonly unknown[]; handle: string; named: string }) =>
    dropped.length > 0
      ? `Dropped ${handle} and ${named} as superseded.`
      : `Dropped ${handle}.`,
};
