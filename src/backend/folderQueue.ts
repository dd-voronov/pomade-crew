// The tasks that wait for a project's folder, where crewmates work one at a time (a project without git), and
// whether that folder is free. The queue is this Mac's own, `folder-queue.json` in the app's machine-local state:
// the tasks are synced, and a second Mac must not start them too.

import { readFileSync, realpathSync } from "node:fs";
import { join, relative } from "node:path";

import type { AgentTabInfo } from "pomade-kit/protocol";

import { folderTexts } from "../tasks/folderTexts.ts";
import type { TaskRecord } from "../tasks/record.ts";
import type { GroupProject } from "../groups/api.ts";
import { tabOfAgent } from "./cardAgents.ts";
import { whenThere, writeWhole } from "./taskFiles.ts";

/** `folder` is the task's; `agentId` the agent the caller named. */
export type Queued = { folder: string; projectId: string; agentId?: string };

export type FolderQueue = {
  /** The oldest first. */
  all(): readonly Queued[];
  add(queued: Queued, why: string): void;
  remove(folder: string): void;
  /** What the task waits for was last seen to be this. */
  waits(folder: string, why: string): void;
  /** Why the task has not started, a sentence; undefined for one that is not in the queue. */
  why(folder: string): string | undefined;
};

export type FolderQueueOptions = {
  state: string;
  /** A task came into the queue or left it, or waits for something else there. */
  changed?: (folder: string) => void;
  say: (words: string) => void;
};

export function folderQueue({ state, changed = () => {}, say }: FolderQueueOptions): FolderQueue {
  const file = join(state, "folder-queue.json");
  const reasons = new Map<string, string>();
  const readKept = (): Queued[] => {
    try {
      return JSON.parse(whenThere(() => readFileSync(file, "utf8")) ?? "[]") as Queued[];
    } catch (error) {
      say(`the queue kept cannot be read: ${String(error)}`);
      return [];
    }
  };
  let queue = readKept();
  const keep = (next: Queued[]): void => {
    writeWhole(file, `${JSON.stringify(next)}\n`);
    queue = next;
  };
  return {
    all: () => queue,
    add(queued, why) {
      keep([...queue, queued]);
      reasons.set(queued.folder, why);
      changed(queued.folder);
    },
    remove(folder) {
      reasons.delete(folder);
      if (!queue.some((each) => each.folder === folder)) return;
      keep(queue.filter((each) => each.folder !== folder));
      changed(folder);
    },
    waits(folder, why) {
      if (reasons.get(folder) === why) return;
      reasons.set(folder, why);
      changed(folder);
    },
    why: (folder) => (queue.some((each) => each.folder === folder) ? (reasons.get(folder) ?? folderTexts.waits) : undefined),
  };
}

const contains = (folder: string, path: string): boolean => !relative(folder, path).startsWith("..");

/**
 * What has a project's folder now, a sentence; undefined when it is free. A crewmate has it as long as its task is
 * open and Pomade has its tab, also between its turns and while it is cut off: it may go on at any moment. Any other
 * agent has it while it is on a turn there. An agent in the folder of a project inside this one is that project's.
 */
export function folderTaken({
  workspace,
  project,
  projects,
  tasks,
  tabs,
}: {
  workspace: string;
  project: GroupProject;
  projects: readonly GroupProject[];
  /** The tasks at work in the project. */
  tasks: readonly TaskRecord[];
  tabs: readonly AgentTabInfo[];
}): string | undefined {
  const crewmateTab = ({ crewmate }: TaskRecord): AgentTabInfo | undefined => crewmate && tabOfAgent({ tabId: crewmate.tabId, sessionId: crewmate.sessionId ?? null }, tabs);
  const holder = tasks.find((task) => task.inFolder && crewmateTab(task));
  if (holder) return folderTexts.heldBy(holder);
  const folderOf = ({ root }: GroupProject): string => whenThere(() => realpathSync(join(workspace, root))) ?? join(workspace, root);
  const own = folderOf(project);
  const inner = projects.filter(({ id }) => id !== project.id).map(folderOf).filter((folder) => folder !== own && contains(own, folder));
  const isThere = ({ cwd, projectId }: AgentTabInfo): boolean => (cwd === null ? projectId === project.id : contains(own, cwd) && !inner.some((folder) => contains(folder, cwd)));
  const agent = tabs.find((tab) => (tab.state === "working" || tab.state === "needs-you") && isThere(tab));
  return agent && folderTexts.agentThere(agent.title);
}
