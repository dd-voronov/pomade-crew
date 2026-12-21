// Crew's stand-in for the automation record type the ported notes words read from upstream
// `src/core/storage/scheduleStore.ts`, the app's store of automations: a rule is named by its name,
// or by the start of its prompt.

export type ScheduleRecord = {
  id: string;
  prompt: string;
  name?: string;
  revision: number;
};
