import { FIRSTMATE_RECIPIENT } from "../storage/inboxStore";
import type { TaskRecord } from "../storage/taskRecords";
import { TaskService } from "../tasks/taskService";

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
