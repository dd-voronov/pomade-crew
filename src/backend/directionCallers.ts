// Who may change and read a group's standing directions by command: the group's first mate, and an agent of the Owner's
// in a terminal of one of the group's projects. A crewmate may not.

import type { AgentTabInfo } from "pomade-kit/protocol";

import type { Caller } from "../cards/api.ts";
import { DIRECTION_REFUSALS } from "../directions/words.ts";
import { projectOf } from "./caller.ts";
import type { WhoCalls } from "./whoCalls.ts";

export type WhoMayDirect = (caller: Caller, tabs: readonly AgentTabInfo[]) => { groupId: string } | { refusal: string };

export type DirectionCallersOptions = {
  who: WhoCalls["of"];
  /** The top-level group a project is in; null for none. */
  groupOf: (projectId: string) => string | null;
};

export const directionCallers =
  ({ who, groupOf }: DirectionCallersOptions): WhoMayDirect =>
  (caller, tabs) => {
    const calls = who(caller, tabs);
    if (calls.is === "crewmate") return { refusal: DIRECTION_REFUSALS.crewmate };
    if (calls.is === "mate") return { groupId: calls.groupId };
    const groupId = groupOf(projectOf(caller, tabs.find(({ tabId }) => tabId === caller.tabId)));
    return groupId === null ? { refusal: DIRECTION_REFUSALS.noGroup } : { groupId };
  };
