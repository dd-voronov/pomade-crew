import type { TaskRecord } from "../../../local/core/storage/taskRecords.ts";
import { describeStatus } from "../../../local/core/orchestrator/settleService.ts";

// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 99
  dropUnderWay: ({ taskId, pending }: { taskId: string; pending: string }) =>
        `Cannot drop task ${taskId}: ${pending} is already in progress. Wait for its outcome.`,
  // upstream line 105
  dropClosed: ({ taskId, record }: { taskId: string; record: TaskRecord }) =>
        `Task ${taskId} "${record.title}" is already ${describeStatus(record)}; there is nothing to discard.`,
  // upstream line 119
  dropWorking: ({ taskId, record }: { taskId: string; record: TaskRecord }) =>
        `Cannot discard task ${taskId} "${record.title}" while it is still working. Wait until its turn ends, or have the captain interrupt it in its tab.`,
};
