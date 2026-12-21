// Crew's stand-in for the quiet run facts the ported job wakes read from upstream
// `src/core/placed/quietRun.ts`.

import type { LoadDemand } from "../../shared/load.ts";

export type QuietRunFacts = {
  kind: "heavy-run-quiet";
  label: string;
  hold: string;
  demand: LoadDemand;
  quietMs: number;
  runningMs?: number;
  waiting: number;
};
