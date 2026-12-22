// Who may change and read a group's standing directions by command: the group's first mate. Every check of it is here.
// Crew has no first mate's session yet (T-031); until then an agent of the group's projects stands for one, unless it is
// a crewmate.

import type { AgentTabInfo } from "pomade-kit/protocol";

import type { Caller } from "../cards/api.ts";
import { DIRECTION_REFUSALS } from "../directions/words.ts";
import { projectOf } from "./caller.ts";
import type { OwnTask } from "./ownTasks.ts";

export type WhoMayDirect = (caller: Caller, tabs: readonly AgentTabInfo[]) => { groupId: string } | { refusal: string };

export type DirectionCallersOptions = {
  /** The task whose crewmate calls. */
  ownTask: (caller: Caller, tabs: readonly AgentTabInfo[]) => OwnTask | { broken: string } | undefined;
  /** The top-level group a project is in; null for none. */
  groupOf: (projectId: string) => string | null;
};

export const directionCallers =
  ({ ownTask, groupOf }: DirectionCallersOptions): WhoMayDirect =>
  (caller, tabs) => {
    if (ownTask(caller, tabs)) return { refusal: DIRECTION_REFUSALS.crewmate };
    const groupId = groupOf(projectOf(caller, tabs.find(({ tabId }) => tabId === caller.tabId)));
    return groupId === null ? { refusal: DIRECTION_REFUSALS.noGroup } : { groupId };
  };
