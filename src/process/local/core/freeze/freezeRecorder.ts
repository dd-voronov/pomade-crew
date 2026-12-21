// Crew's stand-in for the freeze line type the ported notice wakes read from upstream
// `src/core/freeze/freezeRecorder.ts`, which upstream derives from a zod schema. The app's freeze
// recording is mechanism.

/** Which build a freeze was recorded on. */
export type SourceIdentity = { computer: string; version: string | null; commit: string | null; mutable: boolean };

export type FreezeFrame = { name: string; file: string; line: number; column: number };

export type FreezeLine = {
  incidentId?: string;
  status?: "completed";
  completedAt?: string;
  at: string;
  build?: SourceIdentity;
  wallMs: number;
  cpuMs: number;
  frames: FreezeFrame[];
  captureRequestedAt?: string;
  capturedAt?: string;
  uncertain?: "waited" | "late";
  taskWrites?: number;
};

/** A freeze that finished, or one that began and never finished. */
export type FreezeIncident =
  | FreezeLine
  | {
      incidentId: string;
      status: "started" | "interrupted";
      at: string;
      interruptedAt?: string;
      build?: SourceIdentity;
      captureRequestedAt?: string;
      capturedAt?: string;
    };
