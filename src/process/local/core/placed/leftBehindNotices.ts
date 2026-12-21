// Crew's stand-in for the left-behind types the ported notice wakes read from upstream
// `src/core/placed/leftBehindNotices.ts`; a notice names a run's key and serves the rest as data.

import type { LoadDemand } from "../../shared/load.ts";

type LeftBehindItem = { readonly key: string; readonly [field: string]: unknown };

export type LeftBehindFacts = { stops: LeftBehindItem[]; programs: LeftBehindItem[]; runs: LeftBehindItem[] };

export type LineBlockedRun = { taskId: string; key: string; id: string; demand: LoadDemand };
