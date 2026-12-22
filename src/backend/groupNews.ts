// Tells the agents a move of projects between groups concerns. What is at work in a moved project stays with the agent
// that started it, which is told so; the first mates of the two groups are told where new work there goes.

import { folderTexts } from "../tasks/folderTexts.ts";
import { taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import type { WantedAgent } from "./cardAgents.ts";
import type { Move } from "./groups.ts";
import type { KeptTexts } from "./keptTexts.ts";
import type { TaskFiles } from "./taskFiles.ts";
import { folderOfPath, type TaskIndex } from "./taskIndex.ts";

export type GroupNewsOptions = {
  files: TaskFiles;
  index: TaskIndex;
  /** The texts to the agents that started tasks, by the task's folder. */
  news: Pick<KeptTexts, "deliver">;
  /** The texts to the groups' first mates, by the group. */
  mates: Pick<KeptTexts, "deliver">;
  /** The first mate of a group; undefined for one that has none. */
  firstMateOf: (groupId: string) => WantedAgent | undefined;
};

/** Tells of one move; asked again for the same one, it tells nothing twice. */
export function groupNews({ files, index, news, mates, firstMateOf }: GroupNewsOptions): (move: Move) => void {
  return ({ number, from, to, projects }) => {
    const once = `group-move-${number}`;
    const names = projects.map(({ name }) => name);
    const byStarter = new Map<string, TaskRecord[]>();
    for (const row of projects.flatMap(({ id }) => index.list({ projectId: id, state: "active" }).tasks)) {
      const read = files.read(folderOfPath(row.path));
      // One that was started for the group its project has come to is where it belongs.
      if (read.status !== "ok" || !read.task.startedBy || read.task.groupId === (to?.id ?? null)) continue;
      const { sessionId, tabId } = read.task.startedBy;
      const starter = sessionId ?? tabId;
      byStarter.set(starter, [...(byStarter.get(starter) ?? []), read.task]);
    }
    for (const tasks of byStarter.values()) {
      const [first] = tasks;
      if (first) news.deliver(taskFolderOf(first), folderTexts.movedAway(names, to?.name ?? null, tasks), once);
    }
    const told = [...byStarter.keys()];
    for (const group of [from, to]) {
      const mate = group && firstMateOf(group.id);
      // The one that started the work there has read it already.
      if (!group || !mate || told.includes(mate.sessionId ?? mate.tabId ?? "")) continue;
      mates.deliver(group.id, folderTexts.movedFor(group.name, names, from?.name ?? null, to?.name ?? null, group === to), once);
    }
  };
}
