// What the Group Leader's calls on tasks share: which task a name stands for, the links between tasks, and the
// refusal of a call. The checks and their words are Infinitary's (upstream `src/core/tasks/taskLinkWrites.ts` and
// `src/core/tasks/taskGraph.ts`).

import { PORTED_WORDS as START } from "../process/ported/core/orchestrator/hostOps.ts";
import { PORTED_WORDS as INTAKE } from "../process/ported/core/orchestrator/intake.ts";
import { PORTED_WORDS as GRAPH } from "../process/ported/core/tasks/taskGraph.ts";
import { PORTED_WORDS as LINKS } from "../process/ported/core/tasks/taskLinkWrites.ts";
import { waitCycleWords } from "../process/ported/core/tasks/waitCycles.ts";
import type { LinkType } from "../tasks/groupLeaderCall.ts";
import { TASK_FILE, taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import { handleOf } from "./filedTasks.ts";
import type { Starts } from "./startCrewmate.ts";
import type { TaskFiles } from "./taskFiles.ts";
import { folderOfPath, type TaskIndex } from "./taskIndex.ts";
import { allTasks, isOpen, openWaits, taskOfId, waitCircle } from "./taskWaits.ts";

/** Why a call changes nothing, in words for the agent that made it. */
export class Refused extends Error {}
export const refuse = (words: string): never => {
  throw new Refused(words);
};

export type TaskEdits = {
  /** The task a key or an id names, one of the project's own first. `param` is the field that names it. */
  named(ref: string, param: string, projectId: string): TaskRecord;
  /** The task as it is on disk now. */
  current(task: TaskRecord): TaskRecord;
  put(task: TaskRecord): void;
  /** Refuses while a start of one of the tasks is on its way: it writes the record when it has come about. */
  refuseStarting(tasks: readonly TaskRecord[]): void;
  /** Records the link; false when it is there already. Refuses one that cannot be. */
  link(from: TaskRecord, to: TaskRecord, type: LinkType): boolean;
  /** Takes the link away; false when there is none. */
  unlink(from: TaskRecord, to: TaskRecord, type: LinkType): boolean;
  /** Why the second task cannot do the first one's work; undefined when it can. */
  carrierRefusal(task: TaskRecord, carrier: TaskRecord): string | undefined;
};

const without = (ids: readonly string[] = [], id: string): string[] => ids.filter((each) => each !== id);

export function taskEdits({ files, index, starts, now }: { files: TaskFiles; index: TaskIndex; starts: Pick<Starts, "isStarting">; now: () => number }): TaskEdits {
  const put = (task: TaskRecord): void => {
    files.put({ ...task, updatedAt: now() });
    index.follow(`${taskFolderOf(task)}/${TASK_FILE}`);
  };
  const current = (task: TaskRecord): TaskRecord => {
    const read = files.read(taskFolderOf(task));
    return read.status === "ok" ? read.task : refuse(`Nothing was changed. The file of task ${task.key} cannot be read.`);
  };
  const refuseStarting = (tasks: readonly TaskRecord[]): void => {
    const starting = tasks.find(({ id }) => starts.isStarting(id));
    if (starting) refuse(`Nothing was changed. ${START.startUnderWay({ handle: handleOf(starting) })}`);
  };
  /** Gives the record these links in place of its own, an empty list as none. */
  const relink = (task: TaskRecord, links: Partial<Record<"waitsOn" | "relatedTo", string[]>>): void => {
    const next = { ...current(task), ...links };
    for (const name of ["waitsOn", "relatedTo"] as const) if (next[name]?.length === 0) delete next[name];
    put(next);
  };

  const carrierRefusal = (task: TaskRecord, carrier: TaskRecord): string | undefined => {
    const { key } = task;
    if (carrier.id === task.id) return GRAPH.carrierSelf({ key });
    if (carrier.status === "dropped") return GRAPH.carrierDropped({ other: carrier.key, key });
    const elsewhere = task.replacedBy !== undefined && task.replacedBy !== carrier.id ? taskOfId(files, index, task.replacedBy) : undefined;
    return elsewhere && `Refused: ${elsewhere.key} already carries on ${key}'s work.`;
  };

  /** The waits that go with the work: whoever waits on the first task waits on the second, which takes over its open waits. */
  const movable = (from: TaskRecord, to: TaskRecord): { waiters: TaskRecord[]; blockers: TaskRecord[] } => ({
    // A wait on work that is done already is over with the task that closes.
    waiters: isOpen(to) ? allTasks(files, index).filter((each) => isOpen(each) && each.id !== to.id && each.waitsOn?.includes(from.id)) : [],
    blockers: isOpen(to) ? openWaits(files, index, from).filter(({ id }) => id !== to.id) : [],
  });
  const moveWaits = (from: TaskRecord, to: TaskRecord): void => {
    const { waiters, blockers } = movable(from, to);
    for (const waiter of waiters) {
      if (waitCircle(files, index, waiter, to)) continue;
      const { waitsOn } = current(waiter);
      relink(waiter, { waitsOn: [...new Set([...without(waitsOn, from.id), to.id])] });
    }
    for (const blocker of blockers) {
      if (waitCircle(files, index, to, blocker)) continue;
      relink(to, { waitsOn: [...new Set([...(current(to).waitsOn ?? []), blocker.id])] });
      relink(from, { waitsOn: without(current(from).waitsOn, blocker.id) });
    }
  };

  return {
    put,
    current,
    refuseStarting,
    carrierRefusal,
    named(ref, param, projectId) {
      const name = ref.trim();
      const near = index.named(name, projectId);
      const rows = near.length > 0 ? near : index.named(name);
      if (rows.length > 1) refuse(`Nothing was changed. ${param} names ${name}, and ${rows.length} tasks have that key. Name one by its id: ${rows.map(({ id }) => id).join(", ")}.`);
      const [row] = rows;
      const read = row && files.read(folderOfPath(row.path));
      return read?.status === "ok" ? read.task : refuse(INTAKE.unknownTask({ ref, param }));
    },
    link(from, to, type) {
      if (from.id === to.id) refuse(LINKS.linkSelf({ type }));
      switch (type) {
        case "blocks": {
          if (to.waitsOn?.includes(from.id)) return false;
          const circle = waitCircle(files, index, to, from);
          if (circle) {
            const known = new Map(circle.map((each) => [each.id, each]));
            refuse(`Refused: ${waitCycleWords({ get: (id) => known.get(id) as never }, circle.map(({ id }) => id))}`);
          }
          refuseStarting([to]);
          relink(to, { waitsOn: [...(to.waitsOn ?? []), from.id] });
          return true;
        }
        case "related":
          if (from.relatedTo?.includes(to.id) || to.relatedTo?.includes(from.id)) return false;
          refuseStarting([from]);
          relink(from, { relatedTo: [...(from.relatedTo ?? []), to.id] });
          return true;
        case "discovered-from": {
          if (from.discoveredFrom === to.id) return false;
          const other = from.discoveredFrom === undefined ? undefined : taskOfId(files, index, from.discoveredFrom);
          if (other) refuse(`Refused: ${INTAKE.linkDiscovered({ a: from.key, b: other.key })} already. Remove that link first if it is wrong.`);
          refuseStarting([from]);
          put({ ...from, discoveredFrom: to.id });
          return true;
        }
        case "replaced-by": {
          if (from.replacedBy === to.id) return false;
          const refusal = carrierRefusal(from, to);
          if (refusal !== undefined) refuse(refusal);
          refuseStarting([from, to, ...movable(from, to).waiters]);
          put({ ...from, replacedBy: to.id });
          moveWaits(from, to);
          return true;
        }
      }
    },
    unlink(from, to, type) {
      const there = {
        blocks: to.waitsOn?.includes(from.id),
        related: from.relatedTo?.includes(to.id) || to.relatedTo?.includes(from.id),
        "discovered-from": from.discoveredFrom === to.id,
        "replaced-by": from.replacedBy === to.id,
      }[type];
      if (!there) return false;
      refuseStarting([from, to]);
      if (type === "blocks") relink(to, { waitsOn: without(to.waitsOn, from.id) });
      if (type === "related") {
        relink(from, { relatedTo: without(from.relatedTo, to.id) });
        relink(to, { relatedTo: without(to.relatedTo, from.id) });
      }
      if (type === "discovered-from") {
        const { discoveredFrom: _gone, ...rest } = from;
        put(rest);
      }
      if (type === "replaced-by") {
        const { replacedBy: _gone, ...rest } = from;
        put(rest);
      }
      return true;
    },
  };
}
