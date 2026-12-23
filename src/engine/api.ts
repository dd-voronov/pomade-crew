// What Crew's backend answers about its own sessions (the manifest's `api`), while the setting `sessions` is `own`.
// Types and names only, so any side may read it.

import type { EngineFacts, WaitingLane } from "./contract.ts";

export const ENGINE_METHODS = {
  /** No parameters → `EngineStates`: the engine of each top-level group, in Pomade's order of the groups. */
  state: "engine.state",
  /**
   * `LanesParams` → null: sets going what waits. For a group or all it leaves out who the Owner paused or stopped by
   * itself, and who Crew stopped under twice; each of those has its own.
   */
  continue: "engine.continue",
  /** `LanesParams` → null: each crewmate ends its present step, and no turn starts until Continue or the Owner's own words. */
  pause: "engine.pause",
  /** `LanesParams` → null: the same, but turns are cut at once, with what they had running. */
  stop: "engine.stop",
} as const;

export type EngineState = { groupId: string; name: string } & (
  | { status: "starting" }
  | ({ status: "running"; waiting: WaitingLane[] } & EngineFacts)
  | { status: "failed"; reason: string }
);
export type EngineStates = { engines: EngineState[] };
/** No group: every group. A lane, a task's id or `firstmate`, needs its group. */
export type LanesParams = { groupId?: string; lane?: string };
