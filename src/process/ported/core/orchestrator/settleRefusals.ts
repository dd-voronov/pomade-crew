import { HERE } from "@shared/deviceNames";
import { softHoldWords } from "@shared/holds";
import { seatTool, seatWords } from "../axi/appToolWords";
import type { MergeAuthorization } from "../../../local/core/storage/taskRecords.ts";
import { KEPT_APPROVAL_WORDS } from "./mergeAuthorization";
import { candidateHead } from "../../../local/core/orchestrator/mergeAuthorization.ts";
import { approvalOwner } from "./mergeIssuerWords";

// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 88
  proceedWayLabel: ({ verb, them }: { verb: string; them: string }) =>
    `${verb}, keeping ${them} planned`,
  // upstream line 148
  unreadableWorkText: ({ task, record }: { task: { key: string }; record: { title: string } }) =>
  `Cannot discard ${task.key} "${record.title}" without confirm: its working copy is on a computer that is out of reach, so nobody can tell whether it holds unmerged work. Its work comes to ${HERE.this} before that computer deletes its copy; discard with confirm to go ahead.`,
  // upstream line 158
  signInContext: ({ record, fact }: { record: { title: string }; fact: { name: string } }) =>
    `merging "${record.title}" needs the captain's ${fact.name} sign-in, or the project kept on ${HERE.this}.`,
  // upstream line 261
  mergeOfferChecking: () =>
      "The current merge offer is being checked. Wait for its decision before merging.",
  // upstream line 280
  mergeVerb: ({ mode }: { mode: string }) =>
  mode === "merge-pr" ? "Merging the pull request for" : "Merging",
  // upstream line 282
  mergeStanding: ({ repo }: { repo: { name: string } | undefined }) =>
  repo ? `${repo.name} asks before merging` : "this task has no repository",
  // upstream line 289
  mergeWhy: ({ hold, record, asks, standing }: { hold: string | undefined; record: { delivery?: { mergeAuthorization?: MergeAuthorization } }; asks: string | undefined; standing: string }) =>
  hold
    ? `${approvalOwner(record.delivery?.mergeAuthorization?.issuer)} merge approval ended because ${hold}, so the captain decides the merge`
    : asks
      ? `its crewmate asked the captain to decide this merge: ${asks}`
      : `autonomy is off for this task (${standing})`,
  // upstream line 298
  keptMergeWaits: ({ kept }: { kept: MergeAuthorization & { waiting?: { on: string; head?: string } } }) =>
    kept.waiting
      ? ` Its merge waits on ${kept.waiting.on} at ${kept.waiting.head ?? candidateHead(kept)}: the host's note on that wait says who moves next, and that is never the captain's click or a merge of yours.`
      : "",
  // upstream line 306
  keptMergeRefusal: ({ verb, task, record, why, kept, waits }: { verb: string; task: { key: string }; record: { title: string }; why: string; kept: MergeAuthorization; waits: string }) =>
      `${verb} ${task.key} "${record.title}" is not yours to do: ${why}. ${KEPT_APPROVAL_WORDS[kept.issuer]}${waits} Their merge click approves that change at that version and is not an override, so declare no ${seatTool("update_task")} override from it.`,
  // upstream line 309
  mergePointer: ({ open }: { open: { held?: boolean; cardTitle: string; label: string } | undefined }) =>
  open?.held
    ? `The merge card "${open.cardTitle}" is on the stack without its "${open.label}" button, because its change moved on after it went up; it waits for its crewmate to bring it to the current change, and that click will be the captain's to make. Nothing further is needed from you.`
    : open
      ? `The merge card "${open.cardTitle}" is on the stack with its "${open.label}" button: that click is the merge, and it is the captain's to make. Nothing further is needed from you.`
      : "The captain merges it from the crewmate's merge card; steer the crewmate to emit one if it has not.",
  // upstream line 319
  mergeRefusal: ({ verb, task, record, why, pointer }: { verb: string; task: { key: string }; record: { title: string }; why: string; pointer: string }) =>
    `${verb} ${task.key} "${record.title}" is not yours to do: ${why}. ${pointer} ${seatWords(softHoldWords("asks-first", "firstmate"))}`,
};
