// What Crew's backend answers about its own sessions (the manifest's `api`), while the setting `sessions` is `own`.
// Types and names only, so any side may read it.

import type { EngineFacts, WaitingLane } from "./contract.ts";

export const ENGINE_METHODS = {
  /** No parameters → `EngineStates`: the engine of each top-level group, in Pomade's order of the groups. */
  state: "engine.state",
  /** `ContinueParams` → null: sets going what waits after a restart; one, a group, or all. */
  continue: "engine.continue",
} as const;

export type EngineState = { groupId: string; name: string } & (
  | { status: "starting" }
  | ({ status: "running"; waiting: WaitingLane[] } & EngineFacts)
  | { status: "failed"; reason: string }
);
export type EngineStates = { engines: EngineState[] };
/** No group: every group. A lane, a task's id or `firstmate`, needs its group. */
export type ContinueParams = { groupId?: string; lane?: string };
