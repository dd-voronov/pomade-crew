// The switch of the crew's way of working, as the settings page asks for it (the manifest's `api`). Types and names
// only, so any side may read it. Each way answers for itself and does the switch away from itself.

import type { Sessions } from "./api.ts";

export const SWITCH_METHODS = {
  /** No parameters → `SwitchLook`: what a switch to the other way would do now. Changes nothing. */
  look: "switch.look",
  /**
   * `SwitchParams` → `SwitchAnswer`. Looks again first. After `switching` Crew's background part ends and Pomade starts
   * it on the other way, which `app.backend` tells and `engine.state` answers.
   */
  go: "switch.go",
} as const;

/**
 * What holds a switch: its crewmate is on a turn, also one that asks in the middle of it or ends it after Pause, or is
 * being started; a command it left goes on; its work is landing.
 */
export type SwitchHold = "working" | "command" | "landing";
export type SwitchHolder = { groupId: string | null; group: string; key: string; title: string; why: SwitchHold };
/** A Group Leader with a conversation, which the switch ends; `onTurn`: in the middle of a turn, which it cuts off. */
export type SwitchMate = { groupId: string; name: string; onTurn: boolean };
/** Open work of a group's, or of the projects in no group; only those that have some are told. */
export type SwitchWork = { groupId: string | null; name: string; tasks: number; cards: number };

export type SwitchLook = {
  /** The way that is on. */
  sessions: Sessions;
  /** Anybody holds the switch. */
  holders: SwitchHolder[];
  mates: SwitchMate[];
  /** What stays on this way until the switch back, in Pomade's order of the groups. */
  stays: SwitchWork[];
  /** How much waits on the other way. */
  waits: { tasks: number; cards: number };
  /** What else stands in the way, a sentence for the Owner. */
  problem?: string;
};
export type SwitchParams = { to: Sessions };
export type SwitchAnswer = { status: "switching" } | { status: "refused"; look: SwitchLook };
