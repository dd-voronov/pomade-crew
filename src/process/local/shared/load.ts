// Crew's stand-in for the load types of upstream `src/shared/load.ts`, which upstream derives from
// zod schemas (validation, mechanism). The shapes are the schemas' own.

export type LoadDemand = { cpu: number; memoryBytes: number };

export type LoadRun = {
  id: string;
  taskId: string;
  demand: LoadDemand;
  state: "waiting" | "running";
  ahead: number;
  priority?: number;
  reason?: "line" | "capacity" | "pressure" | "unavailable";
  free?: { cpu: number; memoryBytes: number };
  diskFreeBytes?: number;
  ageMs?: number;
  runningMs?: number;
  quietMs?: number;
  processesLeft?: number;
};
