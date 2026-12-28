// What of the crew in Pomade's terminals holds a switch, and which Group Leaders it ends, read from the tabs and from what
// Crew keeps. An agent's tab stays open over the switch, so a command a crewmate left running in its terminal is not cut
// off and holds nothing.

import type { AgentTabInfo } from "pomade-kit/protocol";

import type { GroupList } from "../../groups/api.ts";
import { taskFolderOf, type TaskRecord } from "../../tasks/record.ts";
import { tabOfAgent } from "../cardAgents.ts";
import type { CrewParts } from "../crewParts.ts";
import type { TaskFiles } from "../taskFiles.ts";
import type { CrewNow } from "./crewSwitch.ts";
import type { Gate } from "./gate.ts";

const isOnTurn = ({ state }: AgentTabInfo): boolean => state === "working" || state === "needs-you";

export function terminalsNow({ files, crew, gate }: { files: Pick<TaskFiles, "folders" | "read">; crew: Pick<CrewParts, "holds" | "landings" | "mates" | "starts">; gate: Pick<Gate, "isAsked"> }, tabs: readonly AgentTabInfo[], { groups }: GroupList): CrewNow {
  const groupOf = ({ groupId, projectId }: Pick<TaskRecord, "groupId" | "projectId">): string | null => (groupId !== undefined ? groupId : (groups.find(({ projects }) => projects.some(({ id }) => id === projectId))?.id ?? null));
  const holder = (task: Pick<TaskRecord, "groupId" | "projectId" | "key" | "title">, why: "working" | "landing") => ({ groupId: groupOf(task), key: task.key, title: task.title, why });
  const starting = crew.starts.underWay();
  const landing = new Set(crew.landings.landingNow());
  const tasks = files.folders().flatMap((folder): TaskRecord[] => {
    const read = files.read(folder);
    return read.status === "ok" ? [read.task] : [];
  });
  const isAtWork = ({ crewmate, ...task }: TaskRecord): boolean => {
    if (starting.some(({ id }) => id === task.id)) return true;
    const tab = crewmate && tabOfAgent({ tabId: crewmate.tabId, sessionId: crewmate.sessionId ?? null }, tabs);
    if (!tab || tab.state === "exited") return false;
    return isOnTurn(tab) || gate.isAsked(tab.tabId) || crew.holds.of(taskFolderOf(task as TaskRecord))?.state === "pausing";
  };
  const named = new Set(tasks.map(({ id }) => id));
  return {
    holders: [
      ...tasks.flatMap((task) => (landing.has(taskFolderOf(task)) ? [holder(task, "landing")] : task.status === "active" && isAtWork(task) ? [holder(task, "working")] : [])),
      ...starting.filter(({ id }) => !named.has(id)).map((task) => holder(task, "working")),
    ],
    mates: crew.mates.groups().flatMap((groupId) => {
      const agent = crew.mates.agentOf(groupId);
      const tab = agent && tabOfAgent(agent, tabs);
      return agent ? [{ groupId, onTurn: tab !== undefined && isOnTurn(tab) }] : [];
    }),
  };
}
