// The open work of the crew on each way of working, counted from its files alone, so the way that is off is counted like
// the one that is on. The cards of other agents are of neither way and are not counted.

import { join } from "node:path";

import { cardPlaceOf } from "pomade-kit/cards";
import type { ProjectListResult } from "pomade-kit/protocol";

import type { Sessions } from "../../engine/api.ts";
import type { SwitchWork } from "../../engine/switchApi.ts";
import { topGroupOf } from "../../groups/tree.ts";
import type { TaskRecord } from "../../tasks/record.ts";
import { cardFiles, cardsFolderOf } from "../cardFiles.ts";
import { OWN_CARDS_FOLDER, OWN_TASKS_FOLDER } from "../engine/ownFolders.ts";
import { isOfTerminalsCrew } from "../engine/terminalsCrew.ts";
import { taskFiles, tasksFolderOf } from "../taskFiles.ts";
import { isOpen } from "../taskWaits.ts";

/** The name of the projects that are in no group. */
export const NO_GROUP = "No group";

/** Of each group that has some, in Pomade's order, then of none. */
export function openWork(workspace: string, way: Sessions, { groups, projects }: ProjectListResult): SwitchWork[] {
  const topOf = (projectId: string): string | null => topGroupOf(groups, projects.find(({ id }) => id === projectId)?.groupId ?? null);
  const files = taskFiles(way === "own" ? join(workspace, OWN_TASKS_FOLDER) : tasksFolderOf(workspace));
  const tasks = files.folders().flatMap((folder): TaskRecord[] => {
    const read = files.read(folder);
    return read.status === "ok" ? [read.task] : [];
  });
  // Work nobody has started is that of the group its project is in now.
  const groupOfTask = ({ status, groupId, projectId }: TaskRecord): string | null => (status !== "open" && groupId !== undefined ? groupId : topOf(projectId));
  const counts = new Map<string | null, { tasks: number; cards: number }>();
  const add = (groupId: string | null, what: "tasks" | "cards"): void => {
    const known = groups.some(({ id }) => id === groupId) ? groupId : null;
    const count = counts.get(known) ?? { tasks: 0, cards: 0 };
    counts.set(known, { ...count, [what]: count[what] + 1 });
  };
  for (const task of tasks.filter(isOpen)) add(groupOfTask(task), "tasks");

  const cards = cardFiles(way === "own" ? join(workspace, OWN_CARDS_FOLDER) : cardsFolderOf(workspace));
  for (const place of cards.paths().flatMap((path) => cardPlaceOf(path) ?? [])) {
    const read = cards.read(place);
    if (read.status !== "ok" || read.saved.state !== "open" || (way === "terminals" && !isOfTerminalsCrew(read.saved))) continue;
    const { owner, card } = read.saved;
    const task = tasks.find(({ id }) => id === card.taskId);
    add(task ? groupOfTask(task) : owner.kind === "group" ? topGroupOf(groups, owner.id) : topOf(owner.id), "cards");
  }
  const named = [...groups.filter(({ parentId }) => parentId === null).map(({ id, name }) => ({ id, name })), { id: null, name: NO_GROUP }];
  return named.flatMap(({ id, name }) => {
    const count = counts.get(id);
    return count ? [{ groupId: id, name, ...count }] : [];
  });
}

export const together = (work: readonly SwitchWork[]): { tasks: number; cards: number } => ({ tasks: work.reduce((sum, { tasks }) => sum + tasks, 0), cards: work.reduce((sum, { cards }) => sum + cards, 0) });
