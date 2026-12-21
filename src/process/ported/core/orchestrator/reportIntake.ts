import { STANDING_WORDS_FROM } from "@shared/holds";
import { fencedListReminder } from "@shared/outsideData";
import { appTool } from "../axi/appToolWords";
import { ORDINARY_NOTE_READ_ACK } from "../prompts/cardContract";
import { DELIVERED_ASK_LIMIT, type WholeAsks } from "../tasks/reportEntry";
import { lineWriterWords } from "./cardMutationText";
import { READER_DATA_LABEL } from "./readerData";

/**
 * What the crewmate hears when a declared field was longer than the
 * first mate and the task's wait receive: each field's counts, and the
 * read that returns its whole words.
 */
export function wholeAsksReceipt(
  whole: WholeAsks | undefined,
  taskKey: string,
): string | undefined {
  // i18n-exempt: served to the crewmate's model, which reads English.
  const fields = [
    ["needs_firstmate", whole?.needsFirstmate],
    ["waiting_on_captain reason", whole?.waitReason],
    ["check_back waiting_for", whole?.waitingFor],
  ].flatMap(([field, words]) => (words ? [`${field} (${words.length} characters)`] : []));
  if (!fields.length) return undefined;
  // i18n-exempt: served to the crewmate's model, which reads English.
  return `Delivered cut to its first ${DELIVERED_ASK_LIMIT} characters, with a mark naming its counts: ${fields.join(", ")}. This report keeps the whole words; you and the first mate read them with ${appTool("tasks")} key ${taskKey} field reports.`;
}

/** The report's refusal of a waits_on entry that resolves to no task. */
export function unknownWaitRefusal(ref: string): string {
  // i18n-exempt: served to the crewmate's model, never shown to a person
  return `Report refused: waits_on names "${ref}", which is no task. Search with ${appTool("tasks")} and pass its key.`;
}


// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 125
  followupOriginGone: ({ task }: { task: { id: string } }) =>
    `Task ${task.id} no longer exists.`,
  // upstream line 129
  followupTitleRequired: () =>
    "title is required.",
  // upstream line 132
  followupTitleRefused: ({ titleRefused }: { titleRefused: string }) =>
    `Nothing was filed. ${titleRefused}`,
  // upstream line 136
  followupShortTitleRefused: ({ shortRefused }: { shortRefused: string }) =>
    `Nothing was filed. ${shortRefused}`,
  // upstream line 137
  followupGoalRequired: () =>
    "goal is required: one sentence saying what done looks like.",
  // upstream line 138
  followupWhyRequired: () =>
    "why is required: what you found that makes this follow-up needed.",
  // upstream line 163
  followupReaderWhy: ({ reader, keptWhy, why }: { reader: boolean; keptWhy: string; why: string }) =>
            reader ? `${keptWhy}\n${fencedListReminder(READER_DATA_LABEL)}` : why,
  // upstream line 177
  followupAlreadyFiled: ({ filed, input }: { filed: { record: { key: string; title: string } }; input: { testPath?: string } }) =>
      `Already filed as ${filed.record.key} "${filed.record.title}" for ${input.testPath?.trim()}. Name that key in your report; do not file another.`,
  // upstream line 191
  followupFiledReceipt: ({ record, title, input }: { record: { key: string }; title: string; input: { blocksMe?: boolean } }) =>
    `Filed follow-up ${record.key} "${title}", discovered from your task${input.blocksMe ? " and blocking it: your task cannot land until this one closes" : " and not holding it up"}. The first mate hears about it with your report and decides when it runs; keep going on your own task.`,
  // upstream line 216
  validationWriteTaskGone: () =>
    "The task no longer exists; nothing was sent.",
  // upstream line 230
  validationWriteNotRequested: () =>
          "This exact write was not included in the validation request. Ask about its destination, action and contents before sending it.",
  // upstream line 243
  validationWritePassedGate: () =>
        "The approved validation write passed the execution gate.",
  // upstream line 254
  validationWriteBeingSent: () =>
          "The write is being sent. Reconcile its result before any further action; never replay an unknown outcome.",
  // upstream line 344
  validationHeadUnreadable: () =>
      "The task's committed version cannot be read; validation remains held.",
  // upstream line 350
  validationWorkCopyUnreadable: () =>
      "The validation working copy cannot be read; nothing may run.",
  // upstream line 355
  validationCommitFirst: () =>
        "Commit the current work before validation; proof and permission name one clean committed version.",
  // upstream line 369
  liveValidationRefusedLead: () =>
      "Live validation refused",
  // upstream line 372
  validationTaskGone: () =>
    "The task no longer exists.",
  // upstream line 386
  validationNoAssignedRevision: () =>
        "The review has no assigned validation revision. Request a fresh review turn.",
  // upstream line 390
  validationDecisionNeedsCard: () =>
        `Bind validation permission with ${appTool("emit_card")}.validation_request so the shown offer carries its exact facts; a report cannot attach permission to an unrelated card.`,
  // upstream line 405
  validationCarriedReviewProof: ({ carried }: { carried: { key: string } }) =>
        `Nothing was recorded: this task now carries the review ${carried.key} passed at this same commit and the proof accepted there, so this version needs no proof of its own. Show the merge card; record proof again only for a new commit.`,
  // upstream line 429
  validationPreChangeNeedsReview: () =>
          "A changed branch needs code review before a validation effect; it is not a pre-change reproduction.",
  // upstream line 450
  validationWrongVersionRefused: ({ assigned, input, newest }: { assigned: { head: string; revision: number }; input: { head: string; revision: number }; newest: string | undefined }) =>
        `Live validation refused: Judge only the version and evidence assigned to this review turn: version ${assigned.head.slice(0, 7)} at evidence revision ${assigned.revision}; this record names ${input.head.slice(0, 7)} at evidence revision ${input.revision}. ${
          newest === undefined
            ? "The builder's newest commit cannot be read now."
            : newest === assigned.head
              ? "That is also the builder's newest commit."
              : `The builder's newest commit is ${newest.slice(0, 7)}; a later review turn is assigned it.`
        }`,
  // upstream line 476
  validationRepeatedFindingsRefused: ({ repeated, assigned }: { repeated: string[]; assigned: { head: string; revision: number } }) =>
          `Live validation refused: nothing was recorded. ${repeated.length === 1 ? `Finding ${repeated[0]} already went` : `Findings ${repeated.join(", ")} already went`} to the builder as auto-fix at this version (${assigned.head.slice(0, 7)}, evidence revision ${assigned.revision}), and the captain has not answered or replied under your card since. A finding the builder already has from this version stays out of a new record until the builder answers it; once its answer disputes it, says it cannot make it or leaves it unmade, record it as ask-user for the captain, or drop it if the answer settles it. Findings with new ids still go to the builder as fixes. Record the review again.`,
  // upstream line 505
  validationRecordedAt: ({ input, scenarioRevision, revision, retired }: { input: { kind: string }; scenarioRevision: number; revision: number; retired: string }) =>
      input.kind === "plan"
        ? `scenario revision ${scenarioRevision} (evidence revision ${revision})${retired}`
        : `evidence revision ${revision}`,
  // upstream line 517
  validationRecordedReceipt: ({ input, recordedAt, approvedFrom }: { input: { kind: string }; recordedAt: string; approvedFrom: string }) =>
      `Validation ${input.kind} recorded at ${recordedAt}.${approvedFrom || " This records facts, not a finished-work report or permission."} Continue the task; report when the first mate must act.`,
  // upstream line 544
  reportTextRequired: () =>
      "text is required: what you finished, found, or are blocked on.",
  // upstream line 548
  reportImplausibleRefused: ({ implausible }: { implausible: string }) =>
      `Report refused: ${implausible}. Write it again in plain words.`,
  // upstream line 584
  reportReceiptStart: () =>
    ["Reported."],
  // upstream line 594
  reportResponseSaved: ({ response }: { response: { responseId: string; handledAt: number | null; deliveredAt: number | null } }) =>
            `Saved response ${response.responseId}; first mate notification ${response.handledAt !== null ? "already handled (delivery handling, not correctness)" : response.deliveredAt !== null ? "delivered to its session; handling still pending" : "queued immediately (not yet confirmed delivered or handled)"}. Later reports do not replace it.`,
  // upstream line 599
  reportWaitsOnCaptain: () =>
        "Your task now waits on the captain: nothing nudges you, and you hear when they act or you are steered.",
  // upstream line 603
  reportWaitCardClosed: ({ named }: { named: string }) =>
        `Your card "${named}" is already closed, so the wait names no card.`,
  // upstream line 619
  reportNoCardUp: () =>
          "No card of yours is up, so the first mate is woken to ask them unless one is up when this turn ends.",
  // upstream line 628
  reportWaitsOnOwnReview: ({ review }: { review: string }) =>
        `waits_on named ${review}, your task's own review, so no wait was recorded on it: a question its reviewer asks the captain is your task's wait on the captain, so declare waiting_on_captain naming that card.`,
  // upstream line 639
  relayWaitsOnThreadAnswer: () =>
          "The first mate is woken for it when this turn ends only if the captain's reply under your card has your answer by then: answer it in that thread or revise the card.",
  // upstream line 641
  relayAlreadyWoken: () =>
            "The first mate was already woken for this request in this turn.",
  // upstream line 643
  relayWakesNow: () =>
              "The first mate is woken for it now, while your turn goes on.",
  // upstream line 644
  relayWakesAtTurnEnd: () =>
              "The first mate is woken for it when this turn ends.",
  // upstream line 648
  finishedAnswerNoteWaits: () =>
        "Your saved answer still waits for the captain's Done on its note or record. This report does not close it, and the first mate reads a finish once, not after every reply; putting it away is not an acknowledgement.",
  // upstream line 666
  finishedCardStillOpen: ({ reviewers, decision }: { reviewers: boolean; decision: boolean }) =>
        `${reviewers ? "A card about your task is still open, so finished does not close your task while it is up." : decision ? "A card of yours is still open, so finished does not close your task while it is up." : "A card of yours is still open, so finished does not close your task while it is up; the first mate reads a finish once, not after every reply."} ${ORDINARY_NOTE_READ_ACK} When the captain reads your note, the first mate is woken to close your task and no new turn starts for you. A decision waits for its choice; Done receipts a marked answer note or its record.`,
  // upstream line 669
  finishedClosesTask: () =>
      "The first mate hears it when this turn ends and closes your task.",
  // upstream line 672
  internalStepReportHanded: () =>
        "Your internal step's report is handed to the first mate when this turn ends, unless a card, pending reply, or continuing work holds its turn.",
  // upstream line 676
  reportGoesOnRecord: () =>
        "It goes on your task's record when this turn ends; whether the first mate is woken for it depends on your task's state. If the first mate must act on it, report again with needs_firstmate.",
  // upstream line 706
  responseRefusedLead: () =>
      "Response refused",
  // upstream line 709
  responseNoRequest: ({ parsed }: { parsed: { requestId: string } }) =>
    `there is no response request ${parsed.requestId}.`,
  // upstream line 710
  responseRequestCancelled: () =>
    "cancelled",
  // upstream line 713
  responseAlreadySaved: ({ parsed }: { parsed: { responseId: string } }) =>
        `response ${parsed.responseId} is already saved; a corrected answer needs a new response identity.`,
  // upstream line 718
  responseOtherCard: ({ request }: { request: { id: string; card: { id: string; lifecycle: string } } }) =>
        `request ${request.id} is about card ${request.card.id} in lifecycle ${request.card.lifecycle}; answer it there.`,
  // upstream line 726
  responseMessageNotNamed: ({ answer, request }: { answer: Parameters<typeof lineWriterWords>[0] | undefined; request: { id: string; card: { messageId: number } } }) =>
        answer
          ? `request ${request.id} asks about the captain's message ${request.card.messageId}, which message ${answer.id} from ${lineWriterWords(answer)} already answers, so a line now is a comment and carries no answered response for it. Reply without response to add your line as a comment, and send this response in ${appTool("report")}'s responses.`
          : `request ${request.id} asks about the captain's message ${request.card.messageId}; name it in answers_message.`,
  // upstream line 761
  responseCardFacts: ({ card, reference, messages }: { card: { lifecycleId?: string } | undefined; reference: { id: string }; messages: number[] }) =>
    !card
      ? `There is no card ${reference.id}.`
      : `Card ${reference.id}'s current lifecycle is ${card.lifecycleId}, ${messages.length ? `with captain messages ${messages.join(", ")}` : "with no captain message"}.`,
  // upstream line 764
  responseCardWay: ({ field, card, messages }: { field: string | undefined; card: { lifecycleId?: string } | undefined; messages: number[] }) =>
    !field
      ? "Read the current card before resubmitting."
      : card && messages.length
        ? `Name one of those messages in ${field}, or leave ${field} out.`
        : `Leave ${field} out.`,
  // upstream line 770
  responseReferenceRefused: ({ facts, way }: { facts: string; way: string }) =>
      `The response reference does not name a captain message in that card's current lifecycle. Nothing changed. ${facts} ${way}`,
  // upstream line 781
  reportWaitAndFinished: () =>
      "Report refused: pass waiting_on_captain or finished, not both.",
  // upstream line 785
  reportCheckBackBeside: () =>
        "Report refused: check_back is your own next look at work you carry on; pass it without waiting_on_captain or finished.",
  // upstream line 802
  reportRelayNeedsReason: () =>
        "Report refused: needs_firstmate needs a reason - what the first mate must do.",
  // upstream line 810
  reportRefusedLead: () =>
          "Report refused",
  // upstream line 825
  checkBackWaitingForField: () =>
      "check_back waiting_for",
  // upstream line 859
  reportWaitNeedsReason: () =>
        "Report refused: waiting_on_captain needs a reason - what the captain still has to read or decide.",
  // upstream line 865
  waitReasonField: () =>
    "waiting_on_captain reason",
  // upstream line 886
  stopNeedsWhyUntil: () =>
        "Report refused: stop needs why (the instruction, check or captain's words that say to pause) and until (what starts it again).",
  // upstream line 890
  stopBeside: () =>
        "Report refused: stop is your task's wait until a recorded start; pass it without finished, waiting_on_captain or check_back.",
  // upstream line 895
  stopOwnerTaskNeedsWaitsOn: () =>
        "Report refused: stop owner task needs the task it waits on in waits_on, which records the wait.",
  // upstream line 910
  stopMovedNothing: () =>
      "The stop moved nothing: this review reads no change the host can name.",
  // upstream line 928
  relayCitedEmpty: () =>
        "Report refused: captain_words_from is empty; name your card's id or crewmate-tab, or leave it out.",
  // upstream line 967
  waitCardNotOpen: ({ open, named, ids }: { open: string[]; named: string; ids: string }) =>
      open.length === 0
        ? `Report refused: "${named}" is not an open card of yours, and no card of yours is open. Omit card_id.`
        : open.length === 1
          ? `Report refused: "${named}" is not an open card of yours. Your open card is ${ids}; pass that id, or omit card_id.`
          : `Report refused: "${named}" is not an open card of yours. Your open cards are ${ids}; pass one of those ids, or omit card_id.`,
  // upstream line 990
  waitsOnFinished: () =>
        "Report refused: waits_on names work your task still waits on; pass it without finished.",
  // upstream line 1003
  waitsOnMovedDone: ({ named, record }: { named: { key: string; id: string }; record: { key: string; id: string } }) =>
          `Report refused: waits_on names ${named.key || named.id}, whose work moved to ${record.key || record.id}, which is already done, so nothing waits on it any more.`,
  // upstream line 1007
  waitsOnOwnTask: ({ ref }: { ref: string }) =>
        `Report refused: waits_on names your own task, ${ref}.`,
  // upstream line 1013
  waitsOnClosed: ({ record }: { record: { key: string; id: string; status: string } }) =>
          `Report refused: waits_on names ${record.key || record.id}, which is ${record.status}, so nothing waits on it any more.`,
  // upstream line 1060
  waitsOnGraphRefused: ({ caught }: { caught: { message: string } }) =>
      `Report refused: ${caught.message}`,
  // upstream line 1068
  waitsOnWaiter: ({ builder }: { builder: { key: string; id: string } | undefined }) =>
    builder ? `the change you read, ${builder.key || builder.id},` : "your task",
  // upstream line 1070
  waitsOnCloses: ({ stop }: { stop: { why: string; until: string } | undefined }) =>
    stop
      ? "nothing asks about the stop, and when it closes the first mate hears it"
      : "nothing nudges you, and when it closes you are steered",
  // upstream line 1074
  waitsOnRecorded: ({ linked, waiter, names, closes }: { linked: string[]; waiter: string; names: string[]; closes: string }) =>
    `${linked.length > 0 ? "Recorded" : "Already recorded"}: ${waiter} waits on ${names.join(", ")}. While that work is underway ${closes}; work nobody has started goes to the first mate.`,
  // upstream line 1102
  resultMissing: () =>
        "Report refused: result is missing. Your task declares a result shape (your brief prints it): pass result, a JSON object that fits it, or declare waiting_on_captain, needs_firstmate, check_back or a correlated response.",
  // upstream line 1108
  resultRefused: ({ refusal }: { refusal: string }) =>
        `Report refused: ${refusal} Fix that field so result fits your task's result shape, and report again.`,
  // upstream line 1123
  progressTextRequired: () =>
    "text is required: one line of progress.",
  // upstream line 1128
  progressReaderPlanRefused: () =>
        `Nothing was noted. An unsafe data reader sends ${appTool("note_progress")} with text only, never a plan.`,
  // upstream line 1149
  progressNotedWithPlan: ({ current, done, total }: { current: { label: string } | undefined; done: number; total: number }) =>
      current
        ? `Noted on your task's timeline, with your plan: ${done} of ${total} · ${current.label}. When ${current.label} finishes, send the whole list again in the same message as your next call.`
        : "Noted on your task's timeline, with your plan.",
  // upstream line 1156
  progressNoted: () =>
      "Noted on your task's timeline.",
  // upstream line 1220
  startedWithYes: ({ source }: { source: string | undefined }) =>
    source
      ? ` The exact reviewed action passed the gate using ${source}; send it once, then record its outcome.`
      : "",
  // upstream line 1231
  yesName: ({ allowance }: { allowance: string }) =>
    allowance === STANDING_WORDS_FROM
      ? "standing override"
      : allowance.startsWith("d:")
        ? `direction ${allowance}`
        : `kept yes on ${allowance}`,
  // upstream line 1236
  checkApprovedFromYes: ({ scenarioId, yes }: { scenarioId: string; yes: string }) =>
  ` The check ${scenarioId} is approved from the captain's ${yes}; run it now with no card, while that yes stands.`,
  // upstream line 1198
  checkBackMinutesRefusal: () =>
      "Report refused: check_back minutes must be a number above 0 - how long until you look again.",
  // upstream line 1203
  checkBackWaitingForRefusal: () =>
    "Report refused: check_back needs waiting_for - what you wait for.",
};
