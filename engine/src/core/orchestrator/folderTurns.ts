import { realpathSync } from "node:fs";
import { basename, dirname, join, sep } from "node:path";
import { folderWorkPath, isFolderWork } from "@shared/routingPolicy";
import type { TaskRecord } from "../storage/taskRecords";
import { git } from "../workspace/git";
import type { CrewCore } from "./crewCore";
import { deliverableOf } from "./workShape";

/**
 * Whose turn a project's own folder is, in a project with git. Tasks that work
 * in the folder itself (`WorkShape.in_place`) take turns there, also with one
 * that works in a folder inside it or around it; tasks in working copies of
 * their own have no part in it. A task has the folder from its start until it
 * closes, or until it has reported and git has nothing uncommitted there. The
 * next one that starts puts `gave_back` on its record, and from then on it
 * waits for its turn too, with what it is told kept on its lane.
 *
 * All of it is read from the records, so a quit in the middle leaves nobody
 * with a folder that is not theirs. What git said is not kept: each start of
 * the app asks it again.
 */

/** The path without its links. What is not there yet is found by the folder above it. */
function realOf(path: string): string {
  try {
    return realpathSync.native(path);
  } catch {
    const above = dirname(path);
    return above === path ? path : join(realOf(above), basename(path));
  }
}

const isInside = (folder: string, path: string): boolean =>
  path === folder || path.startsWith(folder.endsWith(sep) ? folder : `${folder}${sep}`);
const overlap = (one: string, other: string): boolean =>
  isInside(one, other) || isInside(other, one);

const repoOf = (core: CrewCore, record: TaskRecord) =>
  record.repoId ? core.options.repos.get(record.repoId) : undefined;

/** The real path of the project's folder, or the one inside it, a task works in; undefined for a working copy, and for one that only reads. */
export function folderOf(core: CrewCore, record: TaskRecord): string | undefined {
  const facts = record.shape?.in_place;
  if (record.kind !== "work" || !isFolderWork(facts)) return undefined;
  const repo = repoOf(core, record);
  if (!repo || (repo.kind !== "folder" && deliverableOf(record) === "answer")) return undefined;
  return realOf(folderWorkPath(repo.path, facts));
}

/** The folder of a task that takes turns by these rules: one in a project with git. */
const turnFolderOf = (core: CrewCore, record: TaskRecord): string | undefined =>
  repoOf(core, record)?.kind === "folder" ? undefined : folderOf(core, record);

/**
 * The tasks git found nothing uncommitted for since their last turn began. A
 * question that is still out stands here as itself, so that one a turn
 * overtook is not taken for the answer.
 */
const looks = new WeakMap<CrewCore, Map<string, "clean" | object>>();
function looksOf(core: CrewCore): Map<string, "clean" | object> {
  const known = looks.get(core) ?? new Map<string, "clean" | object>();
  looks.set(core, known);
  return known;
}

/** Its turn is over, it has reported, and nothing waits to be told it. */
const rests = (core: CrewCore, { id, activity }: TaskRecord): boolean =>
  activity === "idle" &&
  core.tasks.get(id)?.turn.busy !== true &&
  core.options.tasks.lastReportAt(id) !== undefined &&
  core.options.hasRunningJobs?.(id) !== true &&
  core.starts.clientJobStart(id) === undefined &&
  !core.options.inbox.recipientsWithRows().includes(id);

const gaveBack = ({ shape }: TaskRecord): boolean =>
  isFolderWork(shape?.in_place) && shape.in_place.gave_back === true;
const isFree = (core: CrewCore, task: TaskRecord): boolean =>
  rests(core, task) && looksOf(core).get(task.id) === "clean";

/** The tasks that work in the same folder, one inside it or one around it. */
function neighbours(core: CrewCore, record: TaskRecord, folder: string): TaskRecord[] {
  return core.options.tasks.listActive().filter((task) => {
    if (task.id === record.id) return false;
    const its = folderOf(core, task);
    return its !== undefined && overlap(folder, its);
  });
}

/** The task that has this one's folder now. Work in a project without git has its own until it closes. */
export function folderHolder(core: CrewCore, record: TaskRecord): TaskRecord | undefined {
  const folder = turnFolderOf(core, record);
  if (folder === undefined) return undefined;
  return neighbours(core, record, folder).find(
    (task) =>
      turnFolderOf(core, task) === undefined || (!gaveBack(task) && !isFree(core, task)),
  );
}

/** Who has the folder a started task gave back, and would work in again. */
export function heldTurn(core: CrewCore, taskId: string): TaskRecord | undefined {
  const record = core.options.tasks.get(taskId);
  return record && gaveBack(record) ? folderHolder(core, record) : undefined;
}

/** The tasks whose turn in the folder they gave back has come, with something to be told. */
export const waitingForTurn = (core: CrewCore): string[] =>
  core.options.tasks
    .listActive()
    .filter(
      (task) =>
        gaveBack(task) &&
        core.options.inbox.pending(task.id, core.now(), { limit: 1 }).length > 0 &&
        folderHolder(core, task) === undefined,
    )
    .map(({ id }) => id);

const stamp = (core: CrewCore, record: TaskRecord, isBack: boolean): void => {
  const facts = record.shape?.in_place;
  if (!isFolderWork(facts) || gaveBack(record) === isBack) return;
  const { gave_back: _before, ...rest } = facts;
  core.options.tasks.placement.recordShape(
    record.id,
    { in_place: isBack ? { ...rest, gave_back: true } : rest },
    record.difficulty,
  );
};

/** A task starts, or a turn of it does: the folder is its own now, and no longer that of one that is done there. */
export function takeFolder(core: CrewCore, taskId: string): void {
  const record = core.options.tasks.get(taskId);
  const folder = record && turnFolderOf(core, record);
  if (!record || folder === undefined) return;
  looksOf(core).delete(taskId);
  stamp(core, record, false);
  for (const task of neighbours(core, record, folder))
    if (turnFolderOf(core, task) !== undefined && isFree(core, task)) stamp(core, task, true);
}

/** The tasks whose folder git was not asked about since they came to rest. */
const owed = (core: CrewCore): { id: string; folder: string }[] =>
  core.options.tasks.listActive().flatMap((task) => {
    const folder = turnFolderOf(core, task);
    if (folder === undefined || gaveBack(task) || !rests(core, task)) return [];
    return looksOf(core).get(task.id) === "clean" ? [] : [{ id: task.id, folder }];
  });
export const owesFolderLook = (core: CrewCore): boolean => owed(core).length > 0;

/** Asks git about them. A folder it cannot tell of stays with its task until that closes. */
export async function lookAtFolders(core: CrewCore): Promise<void> {
  const known = looksOf(core);
  await Promise.all(
    owed(core).map(async ({ id, folder }) => {
      const asked = {};
      known.set(id, asked);
      const left = await git(folder, ["status", "--porcelain", "--", "."], {
        env: { GIT_OPTIONAL_LOCKS: "0" },
      }).catch(() => "unknown");
      if (known.get(id) !== asked) return;
      if (left === "") known.set(id, "clean");
      else known.delete(id);
    }),
  );
}
