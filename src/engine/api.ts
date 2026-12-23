// What Crew's backend answers about its own sessions (the manifest's `api`), while the setting `sessions` is `own`.
// Types and names only, so any side may read it.

import type { EngineFacts } from "./contract.ts";

export const ENGINE_METHODS = {
  /** No parameters → `EngineStates`: the engine of each top-level group, in Pomade's order of the groups. */
  state: "engine.state",
} as const;

export type EngineState = { groupId: string; name: string } & (
  | { status: "starting" }
  | ({ status: "running" } & EngineFacts)
  | { status: "failed"; reason: string }
);
export type EngineStates = { engines: EngineState[] };
