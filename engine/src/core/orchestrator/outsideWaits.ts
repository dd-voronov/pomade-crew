import { AsyncResource } from "node:async_hooks";
import type { TaskRecord } from "../storage/taskRecords";
import { TaskGraphRefusal } from "../tasks/taskGraph";
import type { TaskService } from "../tasks/taskService";
import type { CrewCore } from "./crewCore";
import type { FirstmateHooks } from "./crewSupervisorOptions";
import { waitFor } from "./folderProjectWork";

/**
 * Waits on tasks of other crews of the same person, which the host keeps
 * (`HostCapabilities.outsideWaits`): such a task is in none of this core's
 * records. It holds a start as an open `blocks` edge does, and only a start:
 * work that began is not held by it.
 */

/** A task of another crew. `name` says whose, such as `QUIZ-12 of Apps`. */
export type OutsideTask = { id: string; name: string };
/** `gone`: why it will never be done, a sentence; the wait stands until the first mate removes it. */
export type OutsideWait = OutsideTask & { gone?: string };
/** A wait that is over, or never will be. */
export type OutsideEnd = { taskId: string; task: OutsideTask; gone?: string };

export type HostOutsideWaits = {
  /** Undefined: these words name no task of another crew. */
  find(ref: string): OutsideTask | { refusal: string } | undefined;
  /** Why it cannot wait for it, or undefined once it does. */
  add(taskId: string, task: OutsideTask): string | undefined;
  /** False: there was no such wait. */
  remove(taskId: string, id: string): boolean;
  /** What a task still waits for. */
  of(taskId: string): readonly OutsideWait[];
  /** Hears each end once, in a later run of the app too. */
  onEnd(hear: (end: OutsideEnd) => void): void;
};

export const outsideStartedWords = (handle: string): string =>
  `Not linked: ${handle} has started, and a wait for another first mate's task holds only a start.`;

const names = (tasks: readonly OutsideTask[]): string => tasks.map(({ name }) => name).join(", ");

/** The references that name this crew's own tasks, and the tasks of other crews the others name. */
export function splitWaits(
  waits: HostOutsideWaits | undefined,
  refs: readonly string[] | undefined,
  tasks: Pick<TaskService, "resolve">,
): { own: string[]; outside: OutsideTask[] } {
  const own: string[] = [];
  const outside: OutsideTask[] = [];
  for (const ref of refs ?? []) {
    const found = tasks.resolve(ref) ? undefined : waits?.find(ref);
    if (!found) own.push(ref);
    else if ("refusal" in found) throw new TaskGraphRefusal(found.refusal);
    else if (!outside.some(({ id }) => id === found.id)) outside.push(found);
  }
  return { own, outside };
}

/** Adds each, or none and throws why. */
export function addWaits(
  waits: HostOutsideWaits | undefined,
  taskId: string,
  outside: readonly OutsideTask[],
): void {
  const had = new Set(waits?.of(taskId).map(({ id }) => id));
  const added: string[] = [];
  for (const task of outside) {
    if (had.has(task.id)) continue;
    const refusal = waits?.add(taskId, task);
    if (refusal !== undefined) {
      for (const id of added) waits?.remove(taskId, id);
      throw new TaskGraphRefusal(refusal);
    }
    added.push(task.id);
  }
}

/** What holds a start, in words, or undefined. */
export function outsideWaitWords(
  waits: HostOutsideWaits | undefined,
  taskId: string,
): string | undefined {
  const open = waits?.of(taskId) ?? [];
  if (open.length === 0) return undefined;
  const gone = open.flatMap((wait) => (wait.gone ? [` ${wait.gone}`] : []));
  return `waits for ${names(open)}${gone.length > 0 ? `.${gone.join("")}` : ""}`;
}

/** A start somebody asked for, refused while such a wait stands. */
export function outsideStartRefusal(
  waits: HostOutsideWaits | undefined,
  taskId: string,
  handle: string,
): string | undefined {
  const words = outsideWaitWords(waits, taskId);
  return words && `Cannot start ${handle} now: it ${words.replace(/\.$/, "")}.`;
}

/** Whether a start waits for them. */
export function heldForOutside(core: CrewCore, before: TaskRecord): boolean {
  const words = outsideWaitWords(core.options.outsideWaits, before.id);
  if (words === undefined) return false;
  return waitFor(core, before, false, `It ${words.replace(/\.$/, "")}.`);
}

type LinkInput = { from: string; to: string; type: string; remove?: boolean };

/** `link_tasks` with a task of another crew at one end; undefined when both are this crew's. */
export function linkOutside(
  waits: HostOutsideWaits | undefined,
  tasks: Pick<TaskService, "resolve">,
  { from, to, type, remove }: LinkInput,
): { text: string; changed?: TaskRecord } | undefined {
  if (!waits) return undefined;
  const target = tasks.resolve(to);
  if (!target) {
    const other = waits.find(to);
    if (!other) return undefined;
    return {
      text:
        "refusal" in other
          ? other.refusal
          : `Not linked: ${other.name} is another first mate's, who alone says what it waits for. Only your own tasks can wait for theirs.`,
    };
  }
  if (tasks.resolve(from)) return undefined;
  const found = waits.find(from);
  if (!found) return undefined;
  const handle = target.key || target.id;
  if ("refusal" in found) return { text: found.refusal };
  if (type !== "blocks")
    return { text: `Not linked: with a task of another first mate only blocks is recorded.` };
  if (remove)
    return waits.remove(target.id, found.id)
      ? { text: `Removed: ${handle} waits for ${found.name}.`, changed: target }
      : { text: `No such link: ${handle} does not wait for ${found.name}.` };
  if (target.status !== "open")
    return { text: outsideStartedWords(handle) };
  if (waits.of(target.id).some(({ id }) => id === found.id))
    return { text: `${handle} waits for ${found.name} was already recorded.` };
  const refusal = waits.add(target.id, found);
  return refusal !== undefined
    ? { text: refusal }
    : { text: `Recorded: ${handle} waits for ${found.name}.`, changed: target };
}

/** Work that moved to another task takes its waits along. */
export function moveWaits(waits: HostOutsideWaits | undefined, from: string, to: TaskRecord): void {
  if (!waits || to.status !== "open") return;
  for (const { id, name } of waits.of(from))
    if (waits.add(to.id, { id, name }) === undefined) waits.remove(from, id);
}

/** Tells the first mate each end, and lets the ready sweep look again at once. */
export function followOutside(
  { outsideWaits }: { outsideWaits?: HostOutsideWaits },
  crew: {
    tasks: Pick<TaskService, "get" | "placement">;
    notify: FirstmateHooks["notifyOp"];
    sweep: () => void;
  },
): void {
  const { sweep } = crew;
  outsideWaits?.onEnd(
    // The host calls from outside this core: each call runs as this core's own (`OwnCore`).
    AsyncResource.bind(({ taskId, task, gone }: OutsideEnd) => {
      const record = crew.tasks.get(taskId);
      if (record?.status !== "open") return;
      const left = outsideWaits.of(taskId);
      if (left.length === 0) crew.tasks.placement.setPlacementWait(taskId, null);
      crew.notify(
        {
          facts: {
            kind: "outside-wait",
            task: { id: record.id, key: record.key || record.id, title: record.title },
            outside: task.name,
            ...(gone ? { gone } : { waits: record.startPolicy === "on-request" }),
          },
          once: `outside-wait:${record.id}:${task.id}:${gone ? "gone" : "done"}`,
        },
        "agent",
        record.id,
      );
      sweep();
    }),
  );
}
