import type { Card } from "@shared/cards";
import { mergeActionsOf } from "@shared/mergeHeld";
import { LEAD_TOOLS } from "../axi/leadTools";
import { FIRSTMATE_RECIPIENT } from "../storage/inboxStore";
import type { TaskRecord } from "../storage/taskRecords";
import { TaskService } from "../tasks/taskService";
import type { LeadBranches, LeadCopy } from "../workspace/leadCopyLand";

/**
 * Who leads whom. A task that stands under a team lead (`WorkShape.role`),
 * however many steps below, is of its crew: its reports and wakes go to the
 * lead, and the lead's tools reach it. Everything else is the first mate's.
 * The step up and down is the one costs and stops take (`taskChain.ts`).
 */

export function isLead(record: TaskRecord | undefined): boolean {
  return record?.shape?.role === "lead";
}

/** The next step of a team lead that has nothing under way, once its work reached the main branch. */
export function leadNext(record: TaskRecord | undefined): "test" | "finish" | undefined {
  if (!isLead(record)) return undefined;
  const { merged, tested } = record?.shape?.lead_end ?? {};
  return tested !== undefined ? "finish" : merged !== undefined ? "test" : undefined;
}

/** Why a merge leaves a team lead's task open, in words the lead reads. */
export function leadStays(record: TaskRecord): string {
  // i18n-exempt: served to a team lead's model
  return leadNext(record) === "finish"
    ? `the captain has tested the work and you end it yourself: once nothing of the closing work is left, ${LEAD_TOOLS.finish} ends your task`
    : `the captain tests what you merged before you end: look that it works where it landed, close what is left of your crew, then ask them with ${LEAD_TOOLS.showTestCard}`;
}

/**
 * The nearest live team lead above a task; undefined while the first mate
 * itself is above it. A review stands with the work it reads, so the review
 * of a lead's own work is the first mate's, as the lead is.
 */
export function leadOf(tasks: TaskService, taskId: string): TaskRecord | undefined {
  const own = tasks.get(taskId);
  if (!own) return undefined;
  const seen = new Set([taskId]);
  let at = own;
  if (TaskService.isDeliveryChild(own) && own.parentId) {
    const read = tasks.get(own.parentId);
    if (!read) return undefined;
    seen.add(read.id);
    at = read;
  }
  for (;;) {
    const above = tasks.above(at.id);
    if (!above || seen.has(above.id)) return undefined;
    if (isLead(above) && !TaskService.isClosed(above)) return above;
    seen.add(above.id);
    at = above;
  }
}

/** The lane that hears of a task: its team lead's, else the first mate's. */
export function superiorOf(tasks: TaskService, taskId: string): string {
  return leadOf(tasks, taskId)?.id ?? FIRSTMATE_RECIPIENT;
}

/** Everything that stands under a task, whatever became of it: parts, reviews, programs and their parts. */
export function allUnder(tasks: TaskService, taskId: string): TaskRecord[] {
  const seen = new Set([taskId]);
  const found: TaskRecord[] = [];
  const ahead = tasks.below(taskId);
  for (let next = ahead.shift(); next; next = ahead.shift()) {
    if (seen.has(next.id)) continue;
    seen.add(next.id);
    found.push(next);
    ahead.push(...tasks.below(next.id));
  }
  return found;
}

/** A team lead's crew: all that stands under it but the reviews of its own work. */
export function crewOf(tasks: TaskService, leadId: string): TaskRecord[] {
  return allUnder(tasks, leadId).filter(
    (record) => !(TaskService.isDeliveryChild(record) && record.parentId === leadId),
  );
}

/**
 * The branch of a team lead that a task of its crew starts from and goes
 * into: the lead's own, checked out in the lead's working copy on this Mac,
 * which the task's `into` names. Undefined for any other work, and for work
 * of the crew that no longer names it: that goes nowhere.
 */
export function leadCopyFor(tasks: TaskService, record: TaskRecord): LeadCopy | undefined {
  const into = record.shape?.into?.trim();
  if (!into || record.deviceId) return undefined;
  const lead = leadOf(tasks, record.id);
  if (!lead?.worktreeDir || lead.deviceId || lead.branch !== into || lead.repoId !== record.repoId)
    return undefined;
  return { branch: into, dir: lead.worktreeDir };
}

/** What of a crewmate's timeline says that it went to the backlog with its team lead, in that one move. */
export const WITH_LEAD_NOTE = "backlogWithLead";

export const withLeadMark = (leadId: string, backlogSince: number): string => `${leadId}@${backlogSince}`;

/** A lead's crew that went to the backlog with it and is there since: it leaves with it too. */
export function crewInBacklogWith(tasks: TaskService, leadId: string): TaskRecord[] {
  return crewOf(tasks, leadId).filter(
    (member) =>
      member.status === "active" &&
      member.backlogSince != null &&
      tasks.hasNoteWith(member.id, WITH_LEAD_NOTE, withLeadMark(leadId, member.backlogSince)),
  );
}

/** Whether a team lead stands above the task, open or closed. */
export function everUnderLead(tasks: TaskService, taskId: string): boolean {
  const seen = new Set([taskId]);
  for (let above = tasks.above(taskId); above && !seen.has(above.id); above = tasks.above(above.id)) {
    if (isLead(above)) return true;
    seen.add(above.id);
  }
  return false;
}

/** What the workspace asks of team leads' branches (`WorkspaceServiceOptions.leads`). */
export function leadBranches(tasks: () => TaskService): LeadBranches {
  return {
    goesInto: (taskId) => {
      const record = tasks().get(taskId);
      return record && leadCopyFor(tasks(), record);
    },
    hasCrewOn: (taskId) => {
      const lead = tasks().get(taskId);
      return (
        lead !== undefined &&
        isLead(lead) &&
        crewOf(tasks(), taskId).some(
          (member) =>
            !TaskService.isClosed(member) && member.branch && member.shape?.into === lead.branch,
        )
      );
    },
  };
}

/** The crewmate whose work is on its way into this lead's branch: asked for and not at its end, a quit between among it. */
export function halfMergedInto(tasks: TaskService, lead: TaskRecord): TaskRecord | undefined {
  if (!isLead(lead)) return undefined;
  return crewOf(tasks, lead.id).find(
    (member) => !TaskService.isClosed(member) && member.pendingSettle?.actor === "lead",
  );
}

/**
 * Whether a card of a team lead's crewmate is the lead's to answer. A merge
 * into the lead's branch always is. Any other card is, unless it was before
 * the captain already in this showing (`isCaptains`), or only the captain's
 * own press can answer it.
 */
export function leadDecides(tasks: TaskService, card: Card, isCaptains: () => boolean): boolean {
  if (card.author !== "crewmate" || !card.taskId || !leadOf(tasks, card.taskId)) return false;
  return mergeActionsOf(card).length > 0 || !(needsCaptain(tasks, card) || isCaptains());
}

/**
 * Whether the card asks for what no agent may give: a consent the app keeps
 * as the captain's own, a step only they can do, or a button the app carries
 * out, such as taking over a page or sending a kept write.
 */
function needsCaptain(tasks: TaskService, card: Card): boolean {
  const delivery = card.taskId ? tasks.get(card.taskId)?.delivery : undefined;
  return (
    card.actions.some((action) => action.effect !== undefined) ||
    Boolean(card.requiredActions?.length) ||
    (card.attachment?.kind === "browser" && card.attachment.handoff === true) ||
    Boolean(delivery?.captainAction) ||
    delivery?.allowanceOffers?.some((offer) => offer.card === card.id) === true ||
    delivery?.liveValidation?.permissions.some(
      (item) => item.state === "requested" && item.decision?.card === card.id,
    ) === true
  );
}
