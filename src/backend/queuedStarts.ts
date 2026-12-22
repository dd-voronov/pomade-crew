// Starts the tasks that start by themselves (`startPolicy`): each once everything it waits on is done. One that
// could not start goes back to waiting for an agent, and the agent that queued it hears why.

import { notStartedText } from "../tasks/newsTexts.ts";
import { TASK_FILE, taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import { startRefusal } from "./filedTasks.ts";
import type { KeptTexts } from "./keptTexts.ts";
import type { Starts } from "./startCrewmate.ts";
import type { TaskFiles } from "./taskFiles.ts";
import type { TaskIndex } from "./taskIndex.ts";
import { allTasks, startWaits, taskOfId } from "./taskWaits.ts";

export type QueuedStarts = {
  /** Starts what can start now. Called after everything that may end a wait. */
  sweep(): void;
  /** Resolves once the starts on their way have come about or not. */
  settled(): Promise<void>;
};

export type QueuedStartsOptions = {
  files: TaskFiles;
  index: TaskIndex;
  starts: Pick<Starts, "startFiled" | "isStarting" | "queued">;
  /** Whether an agent's call is closing the task in a folder. */
  isSettling?: (folder: string) => boolean;
  /** Whether Pomade is there to start anything. */
  connected: () => boolean;
  /** The texts on their way to the agents that queued tasks, by the task's folder. */
  news: Pick<KeptTexts, "deliver">;
  say: (words: string) => void;
  now?: () => number;
};

export function queuedStarts({ files, index, starts, isSettling = () => false, connected, news, say, now = Date.now }: QueuedStartsOptions): QueuedStarts {
  const running = new Set<Promise<void>>();

  const startOne = async (task: TaskRecord): Promise<void> => {
    const answer = await starts.startFiled({ task });
    // In the queue for its project's folder it starts from there.
    if (answer.status === "started" || answer.status === "queued") return;
    const reason = answer.status === "refused" ? answer.refusal : answer.message;
    const current = taskOfId(files, index, task.id);
    // Pomade went away on the way: the start is finished or undone when it is back, and tried again.
    if (!connected() || starts.isStarting(task.id) || current?.status !== "open" || current.startPolicy === undefined) return;
    const { startPolicy: _over, ...rest } = current;
    const folder = taskFolderOf(task);
    files.put({ ...rest, updatedAt: now() });
    index.follow(`${folder}/${TASK_FILE}`);
    files.addEvent(folder, { at: now(), kind: "not-started", reason });
    if (task.startedBy) news.deliver(folder, notStartedText(task, reason));
  };

  return {
    sweep() {
      if (!connected()) return;
      for (const task of allTasks(files, index)) {
        if (task.status !== "open" || task.startPolicy === undefined || starts.isStarting(task.id) || starts.queued(taskFolderOf(task)) !== undefined || isSettling(taskFolderOf(task))) continue;
        const waits = startWaits(files, index, task);
        if (waits.length === 0) {
          const start = startOne(task)
            .catch((error: unknown) => say(`the queued start of ${task.key} failed: ${String(error)}`))
            .finally(() => running.delete(start));
          running.add(start);
          continue;
        }
        const dropped = waits.filter(({ status }) => status === "dropped");
        // Nothing but an agent ends such a wait.
        if (dropped.length > 0 && task.startedBy) news.deliver(taskFolderOf(task), notStartedText(task, startRefusal(files, index, task, false) ?? ""), `dropped ${dropped.map(({ id }) => id).join(" ")}`);
      }
    },
    async settled() {
      while (running.size > 0) await Promise.all(running);
    },
  };
}
