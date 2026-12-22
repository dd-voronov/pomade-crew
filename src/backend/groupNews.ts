// Tells the agents a move of projects between groups concerns. What is at work in a moved project stays with the agent
// that started it, which is told so; the first mates of the two groups are told where new work there goes.

import { folderTexts } from "../tasks/folderTexts.ts";
import { taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import type { Move } from "./groups.ts";
import type { KeptTexts } from "./keptTexts.ts";
import type { TaskFiles } from "./taskFiles.ts";
import { folderOfPath, type TaskIndex } from "./taskIndex.ts";

export type GroupNewsOptions = {
  files: TaskFiles;
  index: TaskIndex;
  /** The texts to the agents that started tasks, by the task's folder. */
  news: Pick<KeptTexts, "deliver">;
  /** The groups' first mates; `tell` tells of one thing once. */
  mates: { has: (groupId: string) => boolean; tell: (groupId: string, text: string, once: string) => void };
};

/** A first mate among the agents that started tasks, whatever session it was in. */
const mateKey = (groupId: string): string => `first mate of ${groupId}`;

/** Tells of one move; asked again for the same one, it tells nothing twice. */
export function groupNews({ files, index, news, mates }: GroupNewsOptions): (move: Move) => void {
  return ({ number, from, to, projects }) => {
    const once = `group-move-${number}`;
    const names = projects.map(({ name }) => name);
    const byStarter = new Map<string, TaskRecord[]>();
    for (const row of projects.flatMap(({ id }) => index.list({ projectId: id, state: "active" }).tasks)) {
      const read = files.read(folderOfPath(row.path));
      // One that was started for the group its project has come to is where it belongs.
      if (read.status !== "ok" || !read.task.startedBy || read.task.groupId === (to?.id ?? null)) continue;
      const { sessionId, tabId, mateOf } = read.task.startedBy;
      const starter = mateOf === undefined ? (sessionId ?? tabId) : mateKey(mateOf);
      byStarter.set(starter, [...(byStarter.get(starter) ?? []), read.task]);
    }
    for (const tasks of byStarter.values()) {
      const [first] = tasks;
      if (first) news.deliver(taskFolderOf(first), folderTexts.movedAway(names, to?.name ?? null, tasks), once);
    }
    const told = [...byStarter.keys()];
    for (const group of [from, to]) {
      // The one that started the work there has read it already.
      if (!group || !mates.has(group.id) || told.includes(mateKey(group.id))) continue;
      mates.tell(group.id, folderTexts.movedFor(group.name, names, from?.name ?? null, to?.name ?? null, group === to), once);
    }
  };
}
