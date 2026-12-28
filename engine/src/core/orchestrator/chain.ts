import type { Card } from "@shared/cards";
import { mergeActionsOf } from "@shared/mergeHeld";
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

/** Whether this is the merge card of a crewmate of a team lead: a decision of the lead's, never the captain's. */
export function leadDecides(tasks: TaskService, card: Card): boolean {
  return (
    card.author === "crewmate" &&
    card.taskId !== undefined &&
    mergeActionsOf(card).length > 0 &&
    leadOf(tasks, card.taskId) !== undefined
  );
}
