// Crew's stand-in for the disk types the ported notice wakes read from upstream
// `src/shared/diskResources.ts`, which upstream derives from zod schemas. The app's disk watch is
// mechanism; a notice names the fields typed here and serves the rest as data.

export type DiskGrowth =
  | {
      kind: "task-file";
      taskId: string;
      root: string;
      program: string;
      sizeBytes: number;
      path: string;
      growthBytesPerMinute: number;
      readsItToo: boolean;
    }
  | { kind: "other-program"; program: string; growthBytesPerMinute: number }
  | {
      kind: "task-folder";
      basis: "allocated" | "logical";
      taskId: string;
      root: string;
      sizeBytes: number;
      growthBytesPerMinute: number;
    };

export type DiskPause = {
  id: string;
  taskId: string;
  program: string;
  at: number;
  file?: { path: string; root: string };
};
