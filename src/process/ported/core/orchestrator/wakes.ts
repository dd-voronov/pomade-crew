/**
 * The typed wake envelope (the primitives review's P3; docs/inbox.md, "The
 * wake envelope"). A wake the host sends names the facts it is about and the
 * ways out, and is rendered to prose once, by `renderWake`, where it is
 * served: the Firstmate's drain, a crewmate's lane, and the ledger row the
 * replay scorer matches the served text against. Nothing an emitter holds
 * as a typed fact is spelled into a sentence at the call site, so the inbox
 * can dedupe a wake by what it says rather than by its wording.
 *
 * Every wake the host composes carries typed facts: the idle ladder, the
 * honest retry's outage wakes, the cut-off wakes and the job bound, and
 * the rest - a crewmate's report and a reviewer's verdict, a failed turn or
 * task, a settle's outcome, a card choice, a queued start, the quiet
 * watchdog, a job's exit, a schedule firing, the welcome, and the
 * host-worded steers on a crewmate's lane - and the captain's own turn,
 * framed as his. Prose (`text`) is what an agent wrote - the Firstmate's
 * guidance, a brief - and a row an older build queued; it renders as
 * itself.
 *
 * Each family of wakes keeps its facts, builders and words in a file of its
 * own (idleWakes.ts, outageWakes.ts, jobWakes.ts, reportWakes.ts,
 * deliveryWakes.ts, captainWakes.ts, turnWakes.ts, startWakes.ts and
 * noticeWakes.ts); this file keeps the envelope, the carriers, the drain
 * and `WAKE_WORDS`, the one map of every kind's words.
 */

import { type AttachmentRef, attachmentWords } from "@shared/attachments";
import { ATTACHMENTS_DROPPED_NOTE, TURN_IMAGES_MAX } from "@shared/cards";
import { isFeedbackRequest } from "@shared/feedback";
import { type ServedOrigin, typedWords } from "@shared/servedFrame";
import type { Through } from "@shared/through";
import { type AppToolWordsMode, appTool, seatTool } from "../axi/appToolWords";
import type { CaptainInputPlace } from "../../../local/core/devices/captainPlaces.ts";
import { FROM_THE_COMMAND } from "../integrations/commandWords";
import type { MessageFile } from "../../../local/core/overflow.ts";
import type { WAKE_ENVELOPE_VERSION } from "../../../local/core/storage/inboxStore.ts";
import { CAPTAIN_WORDS, type CaptainFacts } from "./captainWakes";
import { DELIVERY_WORDS, type DeliveryFacts } from "./deliveryWakes";
import {
  briefedFilesLine,
  briefedPicturesLine,
  type HandedFile,
  type HandedPicture,
  handedFilesLines,
  handedPicturesLines,
  type MissingFile,
  morePicturesFirstmateHint,
  pendingFilesLine,
  pendingPicturesLine,
  type ReferencedFile,
  referencedFilesLines,
} from "./handedPictures";
import type { HoldWay } from "./holds";
import { IDLE_WORDS, type IdleFacts } from "./idleWakes";
import { JOB_WORDS, type JobFacts } from "./jobWakes";
import { approvalOwner, type MergeIssuer } from "./mergeIssuerWords";
import { NOTICE_WORDS, type NoticeFacts } from "./noticeWakes";
import { OUTAGE_WORDS, type OutageFacts } from "./outageWakes";
import { QUIET_LOOK_WORDS, type QuietLookFactsKind } from "./quietLook";
import { REPORT_WORDS, type ReportFacts } from "./reportWakes";
import { START_WORDS, type StartFacts } from "./startWakes";
import { type TagSuggestionFacts, tagSuggestionNote } from "./tagSuggestionNote";
import { TURN_WORDS, type TurnFacts } from "./turnWakes";

/**
 * The words that name a guidance mark on the captain's steer while his kept
 * merge approval stands (FI3-662), followed by the mark; a scripted stand-in
 * reads the mark after them.
 */
export function guidanceMarkWords(mode?: AppToolWordsMode): string {
  return `${appTool("check_change", mode)} captainGuidance with mark`;
}

export const GUIDANCE_MARK_WORDS = guidanceMarkWords("tools");

/** The line under the captain's words his own command sent (INF-3898 piece 2). */
export const CAPTAIN_WORDS_FROM_THE_COMMAND = `Sent ${FROM_THE_COMMAND}.`;

/**
 * The line under words the captain spoke on a call (docs/live-voice.md):
 * the call's voice speaks the reply aloud as the first mate, the first mate
 * answers before other work and may say it mid-turn (`say_on_call`), and an
 * action the core keeps for the captain's own typed words still needs them.
 */
export function spokenOnACallNote(): string {
  return `Spoken on a call with the captain, as a transcript of their speech: your reply's words are spoken aloud to them in your voice. Act on these words as the captain's message, except an action that needs their own typed words, which you ask for on a card. Answer them before any other work in this turn: once you have the answer, say it with ${seatTool("say_on_call")}, then do the rest; without it, only your closing words are spoken, after the whole turn. Answer every spoken message since your last reply in one or two short sentences for the ear, with no list, link or markup; anything longer, or a choice, goes on a card the captain can see.`;
}

/**
 * The line under the captain's words when their first word is `/feedback`
 * (docs/feedback.md): a typed feedback request, whichever field it came
 * from, which the Feedback runbook tells the first mate how to carry out.
 */
export const FEEDBACK_REQUEST_NOTE =
  "[feedback request] The captain's message starts with /feedback: a report of a problem or an idea for Crew's maker, to become an issue on Crew's own public project after the captain reviews it. Follow the Feedback runbook now. Where they typed it is the visible card or open task in your context; with neither, it came from the message box.";

function guidanceMarkNote(mark: number, issuer: MergeIssuer | undefined): string {
  // i18n-exempt: guidance attached to a crewmate’s wake
  return `[kept merge] ${approvalOwner(issuer, true)} merge approval on this task stands, so ${issuer === "captain" ? "these words of theirs" : "the captain's words"} hold its merge until you declare their impact: ${guidanceMarkWords()} ${mark} - none if they leave the approved work as it was, changed-work if they change it (then put up a new merge card when the work is ready).`;
}

/** The task a hold-shaped wake is about, as its ways block names it. */
export type WakeTask = {
  id: string;
  title: string;
  difficulty?: "low" | "medium" | "high" | "premium" | null;
  shape?: { escalation?: { attempt: number } } | null;
};

/** A task named by its key as well (its key, or its id when it has none). */
export type WakeKeyedTask = WakeTask & { key: string };

/** Which lane a wake that goes to either is worded for. */
export type WakeLane = "firstmate" | "crewmate";

/**
 * The wakes that carry words of any kind into a lane: the captain's own
 * turn, guidance whose pictures or kept merge ride beside it, and a
 * response request or its cancelling.
 */
type CarrierFacts =
  | { kind: "responses-cancelled"; requests: string[]; guidance: string | WakeFacts }
  | { kind: "response-request"; requestId: string; guidance: string | WakeFacts }
  | {
      /**
       * The captain's words as the Firstmate is served them: live, or parked
       * on its lane (benched, or a steer the session refused).
       */
      kind: "captain-turn";
      words: string;
      /** A legacy row whose pictures were not kept; the parked copy says they are gone. */
      imagesDropped: boolean;
      /** The accepted message's own picture copies; they ride the turn when it is served. */
      attachments?: AttachmentRef[];
      /**
       * The message these words are, on a parked copy: the turn that serves
       * the row reads that message and judges it (answer delivery). Absent
       * on rows older builds queued and on words with no saved message.
       */
      askId?: string;
      /** The message came from the captain's own command, `pomade-crew-captain` (INF-3898 piece 2). */
      through?: Through;
      /** The captain pressed Suggest tags, which sent these words (docs/task-tags.md, "Suggesting tags"). */
      tagSuggestion?: TagSuggestionFacts;
      /** Where the captain wrote from (docs/devices.md, "Where the captain is"); absent with one computer. */
      place?: CaptainInputPlace;
      /** Spoken on a call with the first mate (docs/live-voice.md). */
      spoken?: true;
    }
  | {
      /** Guidance whose pictures a legacy durable copy could not keep, and says so. */
      kind: "attachments-dropped";
      guidance: string | WakeFacts;
    }
  | {
      /** Guidance whose pictures the message keeps copies of; they ride its delivery. */
      kind: "attachments-kept";
      guidance: string | WakeFacts;
      attachments: AttachmentRef[];
      /** The message's pictures past those that ride, delivered into the task's hand-over folder. */
      handed?: HandedPicture[];
      /** How many past those that ride are not in the task's hand-over folder: still crossing, or failed (`withHandedNamed`). */
      pending?: number;
      /** How many past those that ride the task's brief delivers, for a task not yet placed for its start. */
      briefed?: number;
      /** Attached non-text or >5 MB files delivered into the task's hand-over folder. */
      handedFiles?: HandedFile[];
      /** Attached files whose kept copy was gone or changed. */
      missingFiles?: MissingFile[];
      /** Attached files still crossing to the task's hand-over folder. */
      pendingFiles?: number;
      /** Attached files the task's brief will deliver at start. */
      briefedFiles?: number;
      /**
       * What was still to cross into the task's hand-over folder when the row was recorded, kept
       * until its copies arrive (`withHandedNamed`), so a launch after a quit copies them again
       * (`CrewSteer.resumeCrossing`).
       */
      crossing?: Crossing;
      /** >25 MB files staying on their computer, referenced by path and sha256. */
      referencedFiles?: ReferencedFile[];
      /** The machine id where the steered task runs, for same-computer vs cross-computer reference wording. */
      taskMachine?: string;
    }
  | {
      /**
       * The captain's guidance while his kept merge approval stands
       * (FI3-662), with the mark that holds the merge until its crewmate
       * declares the guidance's impact.
       */
      kind: "kept-merge-guidance";
      issuer?: MergeIssuer;
      guidance: string | WakeFacts;
      mark: number;
      /** The approval scope the mark was numbered under (`MergeAuthorization.guidance.scope`). */
      scope?: string;
      /**
       * The lane rows of the first mate's messages that put this row back on the lane
       * (`KeptApproval.resendStranded`), one per time it went back: each waits until the
       * crewmate reads this row, even while the lane sets it aside again.
       */
      leads?: number[];
      /**
       * Its computer's link refused an order carrying this row alone, with whatever context its
       * prompt held, as `bytes` long (`CrewWatch.releaseTooLong`). It goes back to a framed link
       * only once the whole order a prompt would carry it in now fits one frame
       * (`CrewFacts.guidanceUnfit`).
       */
      refused?: GuidanceRefusal;
    };

/** A steer's pictures past those that ride, and its attached files, on their way to its task's folder. */
export type Crossing = { pictures?: AttachmentRef[]; files?: MessageFile[] };

/**
 * The typed facts of one wake. `kind` names what it is; everything else is
 * a fact the host read, never a sentence. A new wake adds its kind to its
 * family's facts, and its words to that family's map, which `WAKE_WORDS`
 * gathers.
 */
export type WakeFacts =
  | CarrierFacts
  | IdleFacts
  | OutageFacts
  | JobFacts
  | ReportFacts
  | DeliveryFacts
  | CaptainFacts
  | TurnFacts
  | StartFacts
  | NoticeFacts
  | QuietLookFactsKind;

/**
 * A wake whose facts are typed, with the ways out when it is a hold. `once`
 * names the fact a wake goes out once for (an outage, a job past its
 * bound): the inbox records it durably with the row it queues and never
 * queues a wake with that name about that task again (`enqueueWake`).
 */
export type TypedWake = { facts: WakeFacts; ways?: HoldWay[]; once?: string };

/** What the inbox holds: prose an agent wrote (the Firstmate's steer, a brief), or a typed wake. */
export type WakeBody = string | TypedWake;

/**
 * One inbox row's message (`inbox.payload`): `origin` is the existing
 * `ServedOrigin` column and `ref` the task column; the payload itself holds
 * `{v, facts, ways}` or, for prose, `{v, text}`.
 */
export type WakeEnvelope = {
  v: typeof WAKE_ENVELOPE_VERSION;
  origin: ServedOrigin | null;
  ref: string | null;
  facts?: WakeFacts;
  ways?: HoldWay[] | undefined;
  text?: string;
};

type WakeRenderOptions = { timeZone?: string };
type RenderableWake = string | Pick<WakeEnvelope, "facts" | "ways" | "text">;

/**
 * One family's words: for each kind of its facts, the function that words
 * it from those facts and the wake's ways and text. The compiler holds a
 * family to words for each of its kinds and no others, and `WAKE_WORDS` to
 * every kind.
 */
export type KindWords<F extends { kind: string }> = {
  [K in F["kind"]]: (
    facts: Extract<F, { kind: K }>,
    wake: Pick<WakeEnvelope, "ways" | "text">,
    options?: WakeRenderOptions,
  ) => string;
};

export function renderWake(wake: RenderableWake, options: WakeRenderOptions = {}): string {
  if (typeof wake === "string") return wake;
  const facts = wake.facts;
  if (!facts) return wake.text ?? "";
  try {
    return renderFacts(facts, wake, options);
  } catch {
    // A known kind whose facts are not the shape this build words - a row
    // an older build queued, or a malformed one - is served as data, never
    // thrown: one row must not wedge its lane's drain.
    return wake.text ?? unknownWake(facts, wake.ways);
  }
}

const CARRIER_WORDS: KindWords<CarrierFacts> = {
  "responses-cancelled": (facts, wake, options) =>
    `${typeof facts.guidance === "string" ? facts.guidance : renderWake({ facts: facts.guidance, ways: wake.ways }, options)}\n\nThe first mate cancelled response requests ${facts.requests.join(", ")}. Their history remains; do not submit new answers for those requests.`,
  "response-request": (facts, wake, options) =>
    `${typeof facts.guidance === "string" ? facts.guidance : renderWake({ facts: facts.guidance, ways: wake.ways }, options)}\n\nResponse requested: ${facts.requestId}. In ${appTool("report")}.responses name request_id, a stable response_id, and status answered or not-yet-answered. The report text is your exact response. Submission saves it and queues the first mate immediately, even while work continues. Ordinary reports do not answer this request. When the answer belongs in your card's thread, write it there with ${appTool("reply")} and response instead: that line is your response and the captain's answer, which the first mate does not repeat; an interim line is neither.`,
  "captain-turn": (facts) =>
    `[user]\n${typedWords(facts.words)}${facts.imagesDropped ? `\n\n${ATTACHMENTS_DROPPED_NOTE}` : ""}${
      facts.through ? `\n\n(${CAPTAIN_WORDS_FROM_THE_COMMAND})` : ""
    }${facts.spoken ? `\n\n(${spokenOnACallNote()})` : ""}${isFeedbackRequest(facts.words) ? `\n\n${FEEDBACK_REQUEST_NOTE}` : ""}${
      facts.tagSuggestion ? `\n\n${tagSuggestionNote(facts.tagSuggestion)}` : ""
    }${
      (facts.attachments?.length ?? 0) > TURN_IMAGES_MAX
        ? `\n\n${morePicturesFirstmateHint((facts.attachments?.length ?? 0) - TURN_IMAGES_MAX)}`
        : ""
    }`,
  "attachments-kept": (facts, wake, options) =>
    `${
      typeof facts.guidance === "string"
        ? facts.guidance
        : renderWake({ facts: facts.guidance, ...(wake.ways ? { ways: wake.ways } : {}) }, options)
    }${
      // A steer whose every picture's copy was gone keeps only the line saying so.
      facts.attachments.length ? `\n\n[attached: ${attachmentWords(facts.attachments)}]` : "\n"
    }${facts.handed?.length ? `\n${handedPicturesLines(facts.handed)}` : ""}${
      facts.pending ? `\n${pendingPicturesLine(facts.pending, Boolean(facts.handed?.length))}` : ""
    }${facts.briefed ? `\n${briefedPicturesLine(facts.briefed)}` : ""}${
      facts.handedFiles?.length || facts.missingFiles?.length
        ? `\n${handedFilesLines(facts.handedFiles ?? [], facts.missingFiles ?? [])}`
        : ""
    }${facts.pendingFiles ? `\n${pendingFilesLine(facts.pendingFiles)}` : ""}${
      facts.briefedFiles ? `\n${briefedFilesLine(facts.briefedFiles)}` : ""
    }${
      facts.referencedFiles?.length
        ? `\n${referencedFilesLines(facts.referencedFiles, facts.taskMachine)}`
        : ""
    }`,
  "kept-merge-guidance": (facts, wake, options) =>
    `${
      typeof facts.guidance === "string"
        ? facts.guidance
        : renderWake({ facts: facts.guidance, ...(wake.ways ? { ways: wake.ways } : {}) }, options)
    }\n\n${guidanceMarkNote(facts.mark, facts.issuer)}`,
  "attachments-dropped": (facts, wake, options) =>
    `${ATTACHMENTS_DROPPED_NOTE}\n\n${
      typeof facts.guidance === "string"
        ? facts.guidance
        : renderWake({ facts: facts.guidance, ...(wake.ways ? { ways: wake.ways } : {}) }, options)
    }`,
};

/** Every kind's words, one map the compiler holds to name each kind. */
const WAKE_WORDS: KindWords<WakeFacts> = {
  ...CARRIER_WORDS,
  ...IDLE_WORDS,
  ...OUTAGE_WORDS,
  ...JOB_WORDS,
  ...REPORT_WORDS,
  ...DELIVERY_WORDS,
  ...CAPTAIN_WORDS,
  ...TURN_WORDS,
  ...START_WORDS,
  ...NOTICE_WORDS,
  ...QUIET_LOOK_WORDS,
};

/** Every wake kind, read off the map the compiler holds complete (`WAKE_WORDS`). */
export const WAKE_KINDS = Object.keys(WAKE_WORDS) as WakeFacts["kind"][];

function renderFacts(
  facts: WakeFacts,
  wake: Pick<WakeEnvelope, "ways" | "text">,
  options: WakeRenderOptions,
): string {
  // A kind this build does not know - a row a newer build queued - is
  // still served: its text if it carries one, else its facts as data.
  if (!Object.hasOwn(WAKE_WORDS, facts.kind)) return wake.text ?? unknownWake(facts, wake.ways);
  const words = WAKE_WORDS[facts.kind] as (
    facts: WakeFacts,
    wake: Pick<WakeEnvelope, "ways" | "text">,
    options: WakeRenderOptions,
  ) => string;
  return words(facts, wake, options);
}


/**
 * How a crewmate's message opens when a quit or crash cut short the turn
 * that was serving it and the next launch delivers it again (docs/inbox.md,
 * "A turn a quit or crash cut"); a scripted stand-in recognizes it by it.
 */
export const RESTART_REPLAY_NOTE =
  "Delivered again after a restart: the app closed - a quit or a crash - while your turn on the message below was running, so that turn may already have done part of it. Nobody refused or interrupted you: where a call of that turn reads as refused or interrupted by the user, with the order to stop and wait for them, the closing app left those words, and they do not hold. Wait for nobody. Before you repeat a step, check what already took effect - your working copy and branch, a push, a pull request, a job or workflow you started, a card you showed - and carry on from there rather than doing it twice.";

/**
 * What a crewmate's retry says in place of the words its conversation
 * already holds from the turn its provider failed (docs/inbox.md, "The
 * honest retry", `HeldWords`): sending them again would only add a second
 * copy to the conversation on every retry.
 */
// i18n-exempt: served to the crewmate's model
export const PROVIDER_FAILED_RETRY_LINE =
  "Your provider failed an earlier turn before it finished, so the app is sending its message again. That message is already above in this conversation and is not repeated here: carry on from it. Before you repeat a step, check what already took effect.";

/**
 * How a crewmate's turn opens when its last turn called report and then
 * stopped before it ended clean - the provider failed it, or a quit or a
 * crash cut it (docs/inbox.md, "A report a failed turn kept"): the report
 * is kept on the record but did not count, so the crewmate checks what took
 * effect and reports again instead of redoing the work.
 */
export function keptReportNote(summary: string): string {
  return `Your last turn called report and then stopped before it finished, so that report is kept on your task's record but did not count as your turn's result, and the first mate has not acted on it. It said: "${summary}". Before you repeat any step, check what already took effect - your working copy and branch, a push, a pull request, a job or workflow you started, a card you showed. If that report still stands, report it again so it counts, rather than doing the work twice.`;
}


/**
 * The frame bytes its computer's link found in an order carrying one lane row alone: a record of
 * that refusal, never a limit, since whether the row fits is weighed against the link as it frames
 * orders when it would go (`candidateFrameBytes`). `tried` marks a row the first mate's message put
 * back since, and `again` the attempts it had made when its link refused it after that, which spent
 * the rest of its ladder at once.
 */
export type GuidanceRefusal = {
  bytes: number;
  tried?: true;
  again?: number;
};

/**
 * Why a refused row cannot go to a framed link (`refusedKind`): its line alone passes every such
 * link's limit, or it passes only with what its prompt carries beside it.
 */
export type GuidanceUnfit = "bare" | "context";


/** Where a captain's reply carries its files while they cross, as it reads if they never arrive. */
export const CAPTAIN_FILES_MISSING =
  // i18n-exempt: served to the crewmate, never shown to a person
  "The captain sent text files with this message, but they did not arrive on this computer. If you need them, say so in your report.";

/** What stands in for the captain's text files where a lane row is quoted outside its lane. */
// i18n-exempt: served to the first mate and kept in an English-only timeline note
export const FILES_LEFT_OUT =
  "[The captain attached text files here; only the crewmate's own copy holds them.]";

/** What stands in for a reply's files that never crossed, where its row is quoted outside its lane. */
// i18n-exempt: served to the first mate and kept in an English-only timeline note
export const FILES_NOT_ARRIVED =
  "[The captain attached text files here; they did not reach the crewmate's computer.]";


function unknownWake(facts: unknown, ways: HoldWay[] | undefined): string {
  return `[fm-op] a wake this version cannot word:\n\`\`\`json\n${JSON.stringify({ facts, ...(ways ? { ways } : {}) }, null, 2)}\n\`\`\``;
}

export { SECRETS_USE_ENDED_LEAD, SECRETS_USE_RESTARTED } from "./deliveryWakes";
