// Crew's stand-in for the stop type the ported idle words read from upstream
// `src/core/orchestrator/keptMergeStop.ts`.

import type { MergeWait } from "../storage/taskRecordTypes.ts";

export type KeptMergeStop = { on: MergeWait; head: string; red: string[] };
