import type { RiskDeclaration } from "@shared/cards";
import { HERE } from "@shared/deviceNames";
import { fixedHoldWords, overridePasses, softHoldWords, standingOverride } from "@shared/holds";
import { inLanguage } from "@shared/i18n/current";
import { SOURCE_LANGUAGE } from "@shared/i18n/languages";
import { opensPullRequest } from "@shared/repos";
import { MERGE_WORDS, mergeWordsFor } from "@shared/vocabulary";
import { goesIntoOwnBranch } from "@shared/workingBranch";
import { seatTool, seatWords } from "../axi/appToolWords";
import { signInRefusal } from "../forge";
import { answerAsks } from "../storage/decisionStore";
import type { MergeAuthorization, TaskRecord } from "../storage/taskRecords";
import type { SettleRefusal, SettleWay } from "../tasks/taskGraph";
import { halfMergedInto, isLead, leadCopyFor, leadOf } from "./chain";
import { draftMergeHoldWords, mergeHandoff } from "./draftHandoff";
import { chosenByCaptain, type HostMerge, type HostMergeRules } from "./hostMerges";
import {
  approvableOffer,
  candidateHead,
  KEPT_APPROVAL_WORDS,
  mergeHold,
  standingApprovals,
} from "./mergeAuthorization";
import { approvalOwner } from "./mergeIssuerWords";
import { readsBuilder } from "./reviewCopy";
import type { OpenMergeAction, SettleServiceHost } from "./settleHost";
import { unlandedWorkText } from "./settleWords";
import { mergesInOwnBatch } from "./workShape";

type RefusalHost = Pick<
  SettleServiceHost,
  "tasks" | "taskDelivery" | "taskAutonomy" | "mergeDecision" | "mergeRules" | "repos" | "cards"
>;

/** What a look of the merge gate is about, beside the task: `risk` is the newest offer's, before its card keeps it. */
export type MergeScope = {
  review?: string;
  head?: string;
  decision?: number | null;
  risk?: RiskDeclaration;
};

/** The merge as the host's rules read it. */
export function hostMergeOf(
  host: Pick<RefusalHost, "tasks" | "repos">,
  record: TaskRecord,
  scope?: Pick<MergeScope, "risk">,
): HostMerge {
  const ratings = scope && "risk" in scope ? scope.risk : record.delivery?.risk?.declared;
  return {
    project: (record.repoId && host.repos.get(record.repoId)?.path) || "",
    ...(ratings ? { ratings } : {}),
    chosen: chosenByCaptain(host.tasks.policiesOf(record)?.autonomy),
  };
}

/**
 * Whether the host's choice for all its work lets this merge through without
 * the captain (`HostMergeRules.alone`). It is for a task's own change into its
 * project's branch: one into another branch, or another pull request the task
 * reads, is not that. What was said of the task itself goes before it.
 */
export function mergesByHostsChoice(
  host: Pick<RefusalHost, "tasks" | "repos" | "mergeRules">,
  record: TaskRecord,
  scope?: Pick<MergeScope, "risk" | "review">,
): boolean {
  if (!host.mergeRules?.alone || scope?.review || currentReview(record)) return false;
  if (host.tasks.policiesOf(record)?.autonomy.source !== "project") return false;
  const repo = record.repoId ? host.repos.get(record.repoId) : undefined;
  if (!repo || goesIntoOwnBranch(record, repo)) return false;
  return host.mergeRules.alone(hostMergeOf(host, record, scope));
}

/**
 * Whether a merge that went through without the captain had only the host's
 * choice for it: no setting of the task or its project, no direction and no
 * words of the captain's.
 */
export function hadOnlyHostsChoice(
  host: RefusalHost,
  record: TaskRecord,
  actor: MergeActor,
  direction?: unknown,
): boolean {
  return (
    actor !== "captain" &&
    actor !== "lead" &&
    !direction &&
    host.mergeRules?.alone !== undefined &&
    host.tasks.policiesOf(record)?.autonomy.value === false &&
    !(actor === "firstmate" && wordsPassAsking(host, record))
  );
}

/**
 * Why the host's rules leave this merge to the captain (`HostMergeRules`). A
 * task a direction set to merge on its own does so only while that direction
 * covers the merge, in the words it was set by.
 */
export function hostAsks(
  host: Pick<RefusalHost, "tasks" | "repos" | "mergeRules">,
  record: TaskRecord,
  scope?: Pick<MergeScope, "risk">,
): ReturnType<HostMergeRules["asks"]> {
  if (!host.mergeRules) return undefined;
  const merge = hostMergeOf(host, record, scope);
  const autonomy = host.tasks.policiesOf(record)?.autonomy;
  const cited = autonomy?.source === "task" && autonomy.value ? autonomy.direction : undefined;
  if (!cited) return host.mergeRules.asks(merge);
  const now = host.mergeRules.permits(merge, cited.id);
  if ("agent" in now) return now;
  return now.direction.revision === cited.revision
    ? undefined
    : {
        card: `The direction “${now.direction.words}” has changed since it set this task to merge on its own.`,
        agent: `the direction d:${cited.id} has changed since it set this task to merge on its own`,
      };
}

/** Whether the captain's recorded words pass asking first; a direction cited for that still has to cover the merge. */
function wordsPassAsking(host: RefusalHost, record: TaskRecord): boolean {
  const head = record.delivery?.headSha;
  if (!overridePasses(record.delivery, "asks-first", head)) return false;
  const cited = standingOverride(record.delivery, head)?.direction;
  if (!cited || !host.mergeRules) return true;
  const now = host.mergeRules.permits(hostMergeOf(host, record), cited.id);
  return "direction" in now && now.direction.revision === cited.revision;
}

/**
 * What forbids this task's record from closing (WI-12): an open child (the
 * parent close rule) or live work it waits on (the blocks rule), as a
 * structured refusal whose ways the Firstmate turns into effect buttons. A
 * discard abandons the work rather than completing it, so a wait on other
 * work cannot forbid it - only containment can. `proceed_with_open` is the
 * captain's leave to settle the task and keep its open children planned,
 * and so is his recorded override on the open parts; his override on the
 * waits passes every wait, whoever recorded it (`TaskGraph.holdingClose`).
 */
export function closeGateRefusal(
  host: RefusalHost,
  taskId: string,
  mode: "merge-pr" | "land" | "discard",
  proceedWithOpen: boolean,
): SettleRefusal | undefined {
  const delivery = host.tasks.get(taskId)?.delivery;
  // The captain's override on the open parts is his leave to settle
  // keeping them planned, the same as `proceed_with_open`.
  if (!proceedWithOpen && !overridePasses(delivery, "parts", delivery?.headSha)) {
    const children = host.tasks.graph.closeRefusal(taskId);
    if (children) {
      const refusal = withProceedWay(children, taskId, mode, inOwnBatch(host, taskId));
      return {
        ...refusal,
        // i18n-exempt: served to the first mate, never shown to a person
        text: `${refusal.text} ${isLead(host.tasks.get(taskId)) ? "It is a team lead's task: nothing under it stays planned. Its crew closes with it, what they did saved. " : ""}${seatWords(softHoldWords("parts", "firstmate"))}`,
      };
    }
  }
  if (mode === "discard") return undefined;
  const waits = host.tasks.graph.blockerRefusal(taskId);
  return waits
    ? { ...waits, text: `${waits.text} ${seatWords(softHoldWords("waits", "firstmate"))}` }
    : waits;
}

/**
 * The mode's `proceed_with_open` way, first (its default), on a children-open
 * refusal. The refusal's own text already names "settle keeping them
 * planned", so only the runnable way is added here.
 */
function withProceedWay(
  refusal: SettleRefusal,
  taskId: string,
  mode: "merge-pr" | "land" | "discard",
  batched: boolean,
): SettleRefusal {
  // A way is served to the first mate, so its label stays English (docs/i18n.md).
  const verb = inLanguage(SOURCE_LANGUAGE, () =>
    mode === "discard"
      ? "Discard"
      : mode === "merge-pr"
        ? MERGE_WORDS[batched ? "batch" : "merge-pr"]
        : MERGE_WORDS.land,
  );
  const them = refusal.tasks.length === 1 ? "it" : "them";
  const way: SettleWay = {
    label: `${verb}, keeping ${them} planned`,
    tool: "settle_task",
    args: { task_id: taskId, mode, proceed_with_open: true },
  };
  return { ...refusal, ways: [way, ...refusal.ways] };
}

/** Whether the task's change joins the person's own batch (docs/forge.md, "Batches of your own"). */
function inOwnBatch(host: RefusalHost, taskId: string): boolean {
  const record = host.tasks.get(taskId);
  return mergesInOwnBatch(record, record?.repoId ? host.repos.get(record.repoId) : undefined);
}

/** A discard that would destroy unlanded work, as a structured refusal (WI-12). */
export function unlandedWorkRefusal(
  host: RefusalHost,
  record: TaskRecord,
  work: { dirty: boolean; unlandedCommits: number },
): SettleRefusal {
  const task = { id: record.id, key: record.key || record.id, title: record.title };
  // A review's copy is read, never delivered: there is nothing of it to merge.
  const keepMode = readsBuilder(record)
    ? undefined
    : opensPullRequest(host.taskDelivery(record.id))
      ? "merge-pr"
      : "land";
  const ways: SettleWay[] = [
    {
      label: "Discard anyway",
      tool: "settle_task",
      args: { task_id: record.id, mode: "discard", confirm: true },
    },
    ...(keepMode
      ? [
          {
            label: `${inLanguage(SOURCE_LANGUAGE, () => (keepMode === "merge-pr" ? mergeWordsFor(host.taskDelivery(record.id), inOwnBatch(host, record.id)) : MERGE_WORDS.land))} instead`,
            tool: "settle_task" as const,
            args: { task_id: record.id, mode: keepMode },
          },
        ]
      : []),
  ];
  const text = unlandedWorkText(task, work, keepMode);
  return { refused: "unlanded-work", task, tasks: [], ways, text };
}

/**
 * A discard of a task whose working copy is on a computer that is out of
 * reach: nobody can read what it holds. Its work still comes here before
 * that computer deletes it, so confirming loses nothing.
 */
export function unreadableWorkRefusal(record: TaskRecord): SettleRefusal {
  const task = { id: record.id, key: record.key || record.id, title: record.title };
  const ways: SettleWay[] = [
    {
      label: "Discard anyway",
      tool: "settle_task",
      args: { task_id: record.id, mode: "discard", confirm: true },
    },
  ];
  const text = `Cannot discard ${task.key} "${record.title}" without confirm: its working copy is on a computer that is out of reach, so nobody can tell whether it holds unmerged work. Its work comes to ${HERE.this} before that computer deletes its copy; discard with confirm to go ahead.`;
  return { refused: "unlanded-work", task, tasks: [], ways, text };
}

export function notSignedInRefusal(
  record: TaskRecord,
  fact: { host: string; name: string; repoId?: string },
): SettleRefusal {
  const refusal = signInRefusal({
    ...fact,
    context: `merging "${record.title}" needs the captain's ${fact.name} sign-in, or the project kept on ${HERE.this}.`,
  });
  return {
    refused: "not-signed-in",
    task: { id: record.id, key: record.key || record.id, title: record.title },
    tasks: [],
    ways: refusal.ways,
    text: `${refusal.text} ${fixedHoldWords("sign-in")}`,
  };
}

/**
 * Who asks for a merge: the captain's click, the first mate's merge call, the
 * app on autonomy, or a team lead for work of its own crew.
 */
export type MergeActor = "captain" | "firstmate" | "app" | "lead";

/**
 * Work of a team lead's crew goes into the lead's branch, by the lead's word
 * alone: no click, no merge call, no direction and no choice for all work
 * takes it there, and nothing takes it anywhere else. Undefined for the
 * lead's own merge there.
 */
function crewMergeRefusal(
  host: Pick<RefusalHost, "tasks">,
  record: TaskRecord,
  lead: TaskRecord | undefined,
  mode: "merge-pr" | "land",
  actor: MergeActor,
  scope?: MergeScope,
): SettleRefusal | undefined {
  // i18n-exempt: served to an agent; the captain's cards never offer such a merge
  const why = !lead
    ? "it is of no team lead's crew, so no lead merges it"
    : actor !== "lead"
      ? `it is of the crew of ${lead.key || lead.id} "${lead.title}", and only that team lead merges it, into its own branch`
      : mode !== "land" || scope?.review || !leadCopyFor(host.tasks, record)
        ? "it does not go into your branch"
        : lead.pendingSettle
          ? "a merge of your own branch is under way, which this would change; end your turn and let it finish"
          : undefined;
  return why === undefined
    ? undefined
    : {
        refused: "autonomy-off",
        task: { id: record.id, key: record.key || record.id, title: record.title },
        tasks: [],
        ways: [],
        text: `Merging ${record.key || record.id} "${record.title}" is not possible: ${why}.`,
      };
}

/**
 * The merge gate (INF-2744: "autonomy control should all be consistent"),
 * the one reader of autonomy for a merge, whoever asks and whichever pull
 * request it merges. Undefined lets the merge through; otherwise it is a
 * structured refusal (captain ruling 2026-09-20: "this should actually be
 * the same - repo default, per-task ask allowed").
 *
 * - Work of a team lead's crew is the lead's to merge, whoever else asks
 *   (`crewMergeRefusal`), and a lead's own waits while some of it is on its
 *   way in.
 * - The captain's click passes by itself: autonomy off means the merge is
 *   his to make, so his click IS the way out.
 * - The first mate's merge call passes with autonomy on, or with his own
 *   words passing the asks-first hold as a recorded override.
 * - The app needs the task policy or the grant recorded for this offer.
 *   A decision to ask or the crewmate's asksFirst keeps the merge for a click;
 *   a stale grant cannot fall through to the project policy.
 *
 * Sending an untracked draft for review never passes the first mate or the app.
 * The captain must make a separate merge decision after the handoff.
 *
 * A withdrawn or outgrown merge approval holds the task for the captain
 * whatever autonomy says (FI3-304): only his new click merges it. The one
 * way out the refusal names is the button it is already sitting on: the
 * merge card's merge action, by card id and action id. With no such card
 * open, the text says whose card is owed instead - or, when the captain's
 * click already approved this merge and that approval stands, that the
 * host merges it once the gates pass and that the click is no override
 * (INF-4525, INF-3284): nothing is owed and no way is named.
 */
export function mergeGate(
  host: RefusalHost,
  record: TaskRecord,
  mode: "merge-pr" | "land",
  actor: MergeActor,
  asksFirst?: string,
  scope?: MergeScope,
): SettleRefusal | undefined {
  const lead = leadOf(host.tasks, record.id);
  if (lead || actor === "lead") return crewMergeRefusal(host, record, lead, mode, actor, scope);
  const half = halfMergedInto(host.tasks, record);
  if (half)
    return {
      refused: "children-open",
      task: { id: record.id, key: record.key || record.id, title: record.title },
      tasks: [{ id: half.id, key: half.key || half.id, title: half.title }],
      ways: [],
      // i18n-exempt: a merge-tool refusal, served to the caller
      text: `The work of ${half.key || half.id} "${half.title}" is on its way into this branch. Merge once it is in.`,
    };
  if (actor === "captain") return undefined;
  if (record.shape?.specialist)
    return {
      refused: "autonomy-off",
      task: { id: record.id, key: record.key || record.id, title: record.title },
      tasks: [],
      ways: [],
      // i18n-exempt: a merge-tool refusal, served to the caller
      text: `It is the specialist "${record.shape.specialist}"'s: its work goes in when the captain accepts it on its card, and by nobody else's hand.`,
    };
  const handoff = !scope?.review && mergeHandoff(record.delivery);
  if (handoff) {
    const open = !handoff.draft && host.cards.openMergeAction(record.id, { review: undefined });
    const card = open && !open.held && host.cards.get(open.cardId);
    // The card can outlive the offer the merge approval writer would accept.
    const offer =
      card &&
      approvableOffer(
        record,
        record.repoId ? host.repos.get(record.repoId) : undefined,
        host.taskDelivery(record.id),
        { cardId: card.id, offerId: card.offerId },
      )?.baseline;
    const current =
      offer &&
      offer.afterDraft === handoff.round &&
      offer.headSha === record.delivery?.headSha &&
      offer.prNumber === handoff.number;
    return {
      refused: "autonomy-off",
      task: { id: record.id, key: record.key || record.id, title: record.title },
      tasks: [],
      ways:
        current && open
          ? [{ label: open.label, card: { id: open.cardId, action: open.actionId } }]
          : [],
      text: draftMergeHoldWords(),
    };
  }
  // His own words to the first mate are his consent too: an override on
  // asking first lets the first mate's merge through.
  if (actor === "firstmate" && wordsPassAsking(host, record)) return undefined;
  const hold = mergeHold(record.delivery);
  // The merge card for the pull request this merge sends (INF-2746).
  const open = scope
    ? host.cards.openMergeAction(record.id, scope)
    : openCurrentMerge(host, record);
  const read = host.mergeDecision?.(
    record,
    scope ? scope.review : currentReview(record),
    scope?.head,
  );
  if (read === "checking")
    return {
      refused: "autonomy-off",
      task: { id: record.id, key: record.key || record.id, title: record.title },
      tasks: [],
      ways: [],
      // i18n-exempt: a merge-tool refusal, served to the caller
      text: "The current merge offer is being checked. Wait for its decision before merging.",
    };
  const at =
    scope?.head ??
    (scope?.review
      ? record.delivery?.mergeReviews?.find((item) => item.id === scope.review)?.headSha
      : (record.delivery?.headSha ?? record.delivery?.presentation?.completion?.head));
  const decision = read?.head === at ? read : undefined;
  const ask =
    decision && answerAsks(decision) ? (decision.start?.id ?? decision.direction?.id) : undefined;
  const grant =
    actor === "app" &&
    decision?.direction &&
    decision.choice === `merge:d:${decision.direction.id}` &&
    scope?.decision === decision.row;
  const asks = asksFirst ?? open?.asksFirst ?? (ask ? `d:${ask}` : undefined);
  // The ratings are those of the card whose merge this is: a newer card of the task may rate another change.
  const shown = open && host.cards.get(open.cardId);
  const permitted =
    typeof scope?.decision === "number"
      ? grant
      : host.taskAutonomy(record.id, {
          review: scope?.review,
          ...(scope && "risk" in scope
            ? { risk: scope.risk }
            : shown
              ? { risk: shown.risk?.declared }
              : {}),
        });
  // A direction named for this merge was held against the rules as the answer was read.
  const rule = grant ? undefined : hostAsks(host, record, scope);
  if (!hold && !asks && !rule && !open?.held && permitted) return undefined;
  const task = { id: record.id, key: record.key || record.id, title: record.title };
  const verb = mode === "merge-pr" ? "Merging the pull request for" : "Merging";
  const repo = record.repoId ? host.repos.get(record.repoId) : undefined;
  const standing = repo ? `${repo.name} asks before merging` : "this task has no repository";
  // A held Merge is no button to point at (INF-4031): its card waits for
  // its author to bring it to the current version.
  const ways: SettleWay[] =
    open && !open.held
      ? [{ label: open.label, card: { id: open.cardId, action: open.actionId } }]
      : [];
  const why = hold
    ? `${approvalOwner(record.delivery?.mergeAuthorization?.issuer)} merge approval ended because ${hold}, so the captain decides the merge`
    : asks
      ? `its crewmate asked the captain to decide this merge: ${asks}`
      : rule && permitted
        ? rule.agent
        : `autonomy is off for this task (${standing})`;
  // The captain's click already approved this merge (INF-4525): the host
  // runs it, so no card is owed, and the click passes no hold.
  const kept = !hold && !open && actor === "firstmate" ? keptByCaptain(record, scope) : undefined;
  if (kept) {
    const waits = kept.waiting
      ? ` Its merge waits on ${kept.waiting.on} at ${kept.waiting.head ?? candidateHead(kept)}: the host's note on that wait says who moves next, and that is never the captain's click or a merge of yours.`
      : "";
    return {
      refused: "autonomy-off",
      task,
      tasks: [],
      ways: [],
      text: `${verb} ${task.key} "${record.title}" is not yours to do: ${why}. ${KEPT_APPROVAL_WORDS[kept.issuer]}${waits} Their merge click approves that change at that version and is not an override, so declare no ${seatTool("update_task")} override from it.`,
    };
  }
  const pointer = open?.held
    ? `The merge card "${open.cardTitle}" is on the stack without its "${open.label}" button, because its change moved on after it went up; it waits for its crewmate to bring it to the current change, and that click will be the captain's to make. Nothing further is needed from you.`
    : open
      ? `The merge card "${open.cardTitle}" is on the stack with its "${open.label}" button: that click is the merge, and it is the captain's to make. Nothing further is needed from you.`
      : "The captain merges it from the crewmate's merge card; steer the crewmate to emit one if it has not.";
  return {
    refused: "autonomy-off",
    task,
    tasks: [],
    ways,
    text: `${verb} ${task.key} "${record.title}" is not yours to do: ${why}. ${pointer} ${seatWords(softHoldWords("asks-first", "firstmate"))}`,
  };
}

/**
 * The open merge card for the task's current change (INF-2490, INF-2746):
 * the card that names its review, when another branch's pull request is
 * current, else the card for the task's own change.
 */
export function openCurrentMerge(
  host: Pick<SettleServiceHost, "cards">,
  record: TaskRecord,
): OpenMergeAction | undefined {
  const review = currentReview(record);
  return (
    (review ? host.cards.openMergeAction(record.id, { review }) : undefined) ??
    host.cards.openMergeAction(record.id, { review: undefined })
  );
}

/**
 * The captain's own approval standing on the merge the gate is asked about
 * (INF-4525): the pull request `scope` names, else the task's current
 * change, picked as `openCurrentMerge` picks its card. An approval the app
 * kept under autonomy is left out: autonomy off ends it on its next run.
 */
function keptByCaptain(
  record: TaskRecord,
  scope?: { review?: string },
): MergeAuthorization | undefined {
  const kept = standingApprovals(record.delivery).filter((item) => item.issuer === "captain");
  const about = (review: string | undefined) => kept.find((item) => item.review?.id === review);
  if (scope) return about(scope.review);
  const review = currentReview(record);
  return (review ? about(review) : undefined) ?? about(undefined);
}

/** The stored review of the pull request the task reads now, when another branch's is current (INF-2490). */
function currentReview(record: TaskRecord): string | undefined {
  const target = record.delivery?.checkTarget;
  return target
    ? record.delivery?.mergeReviews?.find(
        (item) => item.number === target.number && item.branch === target.branch,
      )?.id
    : undefined;
}
