// Crew's stand-in for the freeze tally types the ported notice wakes read from upstream
// `src/core/freeze/freezeTally.ts`, which upstream derives from zod schemas.

import type { FreezeFrame, FreezeIncident, SourceIdentity } from "./freezeRecorder.ts";

export type FreezeLocation = {
  frames: FreezeFrame[];
  stalls: number;
  stallMs: number;
  cpuMs: number;
  gcMs?: number;
  longestMs: number;
  firstAt: string;
  lastAt: string;
  waited: number;
  late: number;
};

export type VersionSummary = {
  version: string;
  build?: SourceIdentity;
  runs: number;
  runningMs: number;
  stalls: number;
  stallMs: number;
  cpuMs: number;
  interrupted: number;
  firstAt?: string;
  lastAt?: string;
  locations: FreezeLocation[];
  example: FreezeIncident;
};
