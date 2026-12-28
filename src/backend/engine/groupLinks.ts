// The links between tasks of different groups: which task waits for which task of another group. No engine knows another's
// tasks, so Crew keeps the waits, each in a file with the data of the group that waits, and closes one when the task it
// is for is done. When that task was dropped, or its group is gone, the wait stands and the Group Leader is told: whether
// to go on without it is theirs to say. What an engine was not told yet it is told after the next start.

import { mkdirSync, readFileSync } from "node:fs";
import { basename, dirname } from "node:path";

import type { Engine, EngineOutsideWaits, EngineTask } from "../../engine/contract.ts";
import { whenThere, writeWhole } from "../taskFiles.ts";

/** News comes with every streamed word; the links are looked at this long after the first of it. */
const LOOK_AFTER_MS = 250;

/** `groupName` and `key` as they were when it was linked, for the day neither can be asked. */
type Wait = { groupId: string; groupName: string; taskId: string; key: string; gone?: string; done?: true; told?: true };
type Waits = Record<string, Wait[]>;
type Told = Parameters<Parameters<EngineOutsideWaits["onEnd"]>[0]>[0];

/** One group as the links see it; `engine` while it runs. */
export type LinkedGroup = { id: string; name: string; engine: Pick<Engine, "task"> | undefined };

export type GroupLinks = {
  /** For the engine of one group, which keeps its waits in `file`. */
  of: (groupId: string, file: string) => EngineOutsideWaits;
  /** Something may have changed in some group. */
  changed: () => void;
  /** Looks at once. */
  look: () => void;
  /** The group's engine ended: nothing is told until it runs again. */
  ended: (groupId: string) => void;
  stop: () => void;
};

export type GroupLinksOptions = {
  /** The groups there are now; undefined while that is not known. */
  groups: () => readonly LinkedGroup[] | undefined;
  say: (words: string) => void;
};

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const same = (one: string, other: string): boolean => one.trim().toLowerCase() === other.trim().toLowerCase();
const idOf = ({ groupId, taskId }: Pick<Wait, "groupId" | "taskId">): string => `${groupId}:${taskId}`;
const nameOf = ({ key, groupName }: Pick<Wait, "key" | "groupName">): string => `${key} of ${groupName}`;

export function groupLinks({ groups, say }: GroupLinksOptions): GroupLinks {
  const kept = new Map<string, { file: string; waits: Waits; tell?: (end: Told) => void }>();
  let due: NodeJS.Timeout | undefined;
  let stopped = false;

  const groupOf = (groupId: string): LinkedGroup | undefined => groups()?.find(({ id }) => id === groupId);
  const save = (groupId: string): void => {
    const each = kept.get(groupId);
    if (!each) return;
    for (const [taskId, waits] of Object.entries(each.waits)) if (waits.length === 0) delete each.waits[taskId];
    mkdirSync(dirname(each.file), { recursive: true });
    writeWhole(each.file, `${JSON.stringify({ waits: each.waits }, null, 2)}\n`);
  };

  /** The words `KEY of Group` or `Group/KEY`, or a key alone, of a task outside `own`. */
  const find: (own: string, ref: string) => ReturnType<EngineOutsideWaits["find"]> = (own, ref) => {
    const others = (groups() ?? []).filter(({ id }) => id !== own);
    const [, ofKey, ofGroup] = /^(\S+)\s+of\s+(.+)$/i.exec(ref.trim()) ?? [];
    const [, slashGroup, slashKey] = /^(.+)\/([^/]+)$/.exec(ref.trim()) ?? [];
    const [key, group] = ofKey ? [ofKey, ofGroup] : [slashKey ?? ref.trim(), slashGroup];
    const named = group === undefined ? others : others.filter(({ id, name }) => same(name, group) || id === group);
    if (group !== undefined && named.length === 0) return groups()?.some(({ name }) => same(name, group)) ? undefined : { refusal: `There is no group ${group.trim()} besides yours. The others are ${others.map(({ name }) => name).join(", ") || "none"}.` };
    const found = named.flatMap((each) => {
      const task = each.engine?.task(key);
      return task ? [{ id: `${each.id}:${task.id}`, name: `${task.key} of ${each.name}`, status: task.status }] : [];
    });
    const [first, ...more] = found;
    if (!first) {
      if (group === undefined) return undefined;
      return { refusal: named.some(({ engine }) => !engine) ? `${named.map(({ name }) => name).join(", ")} does not run now, so its tasks cannot be read. Try again in a minute.` : `The group ${group.trim()} has no task ${key}.` };
    }
    if (more.length > 0) return { refusal: `More than one group has a task ${key}: name it as ${found.map(({ name }) => `"${name}"`).join(" or ")}.` };
    return { id: first.id, name: first.name };
  };

  /** Whether a task waits for another, over any number of links. */
  const waitsFor = (from: string, to: string, seen = new Set<string>()): boolean => {
    if (from === to) return true;
    if (seen.has(from)) return false;
    seen.add(from);
    const [groupId, taskId] = split(from);
    const inside = groupOf(groupId)?.engine?.task(taskId)?.waitsFor.map((id) => `${groupId}:${id}`) ?? [];
    const outside = (kept.get(groupId)?.waits[taskId] ?? []).filter(({ done }) => !done).map(idOf);
    return [...inside, ...outside].some((next) => waitsFor(next, to, seen));
  };
  const split = (id: string): [string, string] => {
    const at = id.lastIndexOf(":");
    return [id.slice(0, at), id.slice(at + 1)];
  };

  const endOf = (status: EngineTask["status"] | undefined): "done" | string | undefined =>
    status === "done" ? "done" : status === "dropped" ? "It was dropped." : status === undefined ? "There is no such task there any more." : undefined;

  /** Brings one wait to what its task is now. False when nothing changed. */
  const settle = (wait: Wait): boolean => {
    if (wait.done) return false;
    const all = groups();
    if (!all) return false;
    const group = all.find(({ id }) => id === wait.groupId);
    if (group && !group.engine) return false;
    const end = group ? endOf(group.engine?.task(wait.taskId)?.status) : `The group ${wait.groupName} is not there any more.`;
    if (end === "done") wait.done = true;
    else if (end === wait.gone) return false;
    else if (end === undefined) delete wait.gone;
    else wait.gone = end;
    delete wait.told;
    return true;
  };

  const look = (): void => {
    clearTimeout(due);
    due = undefined;
    if (stopped) return;
    for (const [groupId, each] of kept) {
      const own = groupOf(groupId)?.engine;
      if (!own) continue;
      try {
        let isNew = false;
        for (const [taskId, waits] of Object.entries(each.waits)) {
          const status = own.task(taskId)?.status;
          if (status === undefined || status === "done" || status === "dropped") {
            delete each.waits[taskId];
            isNew = true;
          } else for (const wait of waits) isNew = settle(wait) || isNew;
        }
        if (isNew) save(groupId);
        const { tell } = each;
        if (!tell) continue;
        for (const [taskId, waits] of Object.entries(each.waits))
          for (const wait of [...waits]) {
            if ((!wait.done && wait.gone === undefined) || wait.told) continue;
            tell({ taskId, task: { id: idOf(wait), name: nameOf(wait) }, ...(wait.gone === undefined ? {} : { gone: wait.gone }) });
            if (wait.done) each.waits[taskId] = (each.waits[taskId] ?? []).filter((other) => other !== wait);
            else wait.told = true;
            save(groupId);
          }
      } catch (error) {
        say(`the links of ${groupId} to other groups were not looked at: ${reasonOf(error)}`);
      }
    }
  };

  return {
    of(groupId, file) {
      let waits: Waits = {};
      try {
        const text = whenThere(() => readFileSync(file, "utf8"));
        if (text !== undefined) waits = (JSON.parse(text) as { waits: Waits }).waits;
      } catch (error) {
        say(`${basename(file)} could not be read, so what waited for other groups waits no more: ${reasonOf(error)}`);
      }
      const each: { file: string; waits: Waits; tell?: (end: Told) => void } = { file, waits };
      kept.set(groupId, each);
      const open = (taskId: string): Wait[] => (each.waits[taskId] ?? []).filter(({ done }) => !done);
      return {
        find: (ref) => find(groupId, ref),
        add(taskId, { id, name }) {
          const [otherId, otherTask] = split(id);
          const group = groupOf(otherId);
          const task = group?.engine?.task(otherTask);
          if (!group || !task) return `${name} cannot be read now. Try again in a minute.`;
          if (task.status === "done") return `${name} is done already: there is nothing to wait for.`;
          if (task.status === "dropped") return `${name} was dropped: it will never be done.`;
          if (waitsFor(id, `${groupId}:${taskId}`)) return `${name} waits for this task itself, over one link or more: neither would ever start.`;
          each.waits[taskId] = [...open(taskId), { groupId: otherId, groupName: group.name, taskId: otherTask, key: task.key }];
          save(groupId);
          return undefined;
        },
        remove(taskId, id) {
          const left = open(taskId).filter((wait) => idOf(wait) !== id);
          if (left.length === open(taskId).length) return false;
          each.waits[taskId] = left;
          save(groupId);
          return true;
        },
        of: (taskId) => open(taskId).map((wait) => ({ id: idOf(wait), name: nameOf(wait), ...(wait.gone === undefined ? {} : { gone: wait.gone }) })),
        onEnd: (hear) => void (each.tell = hear),
      };
    },
    changed() {
      if (due || stopped || [...kept.values()].every(({ waits }) => Object.keys(waits).length === 0)) return;
      due = setTimeout(look, LOOK_AFTER_MS).unref();
    },
    look,
    ended(groupId) {
      kept.delete(groupId);
    },
    stop() {
      stopped = true;
      clearTimeout(due);
    },
  };
}
