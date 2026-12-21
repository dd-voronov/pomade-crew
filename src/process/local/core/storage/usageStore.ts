// Crew's stand-in for upstream `src/core/storage/usageStore.ts`, the app's usage ledger. The ported
// turn wakes only type a task's latest usage row by it.

export type UsageStore = {
  latestForTask(taskId: string): {
    at: number;
    input: number | null;
    output: number | null;
    cache_read: number | null;
    cache_write: number | null;
    cost: number | null;
  } | null;
};
