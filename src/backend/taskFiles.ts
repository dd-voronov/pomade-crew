// The tasks folder, `<workspace>/Apps/pomade-crew/tasks/`: a folder a task, `<owner>/<key>-<id>/`, with
//   task.json      the record (`src/tasks/record.ts`); a folder without it is no task
//   history.jsonl  what happened, a line each, oldest first; the changes of its crewmate's state among them
//   brief.md, crewmate.md   what the crewmate was given to read
// Only the backend loads this module, so one process writes the folder: nothing locks a file against a
// second writer.

import { appendFileSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { TaskEvent } from "../tasks/api.ts";
import { parseTaskFile, type ReadTask, TASK_FILE, taskFileText, taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import type { StateEvent } from "../tasks/times.ts";

/** The tasks folder, relative to the workspace. */
export const TASKS_FOLDER = "Apps/pomade-crew/tasks";
export const tasksFolderOf = (workspace: string): string => join(workspace, TASKS_FOLDER);

const HISTORY_FILE = "history.jsonl";

export type TaskFiles = {
  readonly folder: string;
  /** The task in a folder, `<owner>/<key>-<id>`. */
  read(task: string): ReadTask | { status: "missing" };
  /** Writes the record, whole at once. */
  put(task: TaskRecord): void;
  /** Writes a text of the task's, such as its brief; its absolute path. */
  putText(task: string, name: string, text: string): string;
  /** Takes such a text away. */
  removeText(task: string, name: string): void;
  /** Takes a task's folder away: that of a start that did not come about. */
  remove(task: string): void;
  addEvent(task: string, event: TaskEvent | StateEvent): void;
  /** What happened to the task, for whoever reads it: the changes of its crewmate's state are left out. */
  history(task: string): TaskEvent[];
  /** The changes of its crewmate's state alone, from which its times are counted. */
  states(task: string): StateEvent[];
  /** Every task's folder there is, one with no record yet too. */
  folders(): string[];
  /** The path of every record, whatever it holds, relative to the folder. */
  paths(): string[];
  /** A file's text; undefined when it is gone. */
  text(path: string): string | undefined;
};

/** What `read` gives; undefined when nothing is there. */
export function whenThere<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === "ENOENT" || code === "ENOTDIR") return undefined;
    throw error;
  }
}

/** Writes a file so that a reader sees the old text or the new one, never a part. */
export function writeWhole(path: string, text: string): void {
  try {
    writeFileSync(`${path}.tmp`, text);
    renameSync(`${path}.tmp`, path);
  } catch (error) {
    rmSync(`${path}.tmp`, { force: true });
    throw error;
  }
}

function eventOf(line: string): (TaskEvent | StateEvent)[] {
  try {
    const event = JSON.parse(line) as TaskEvent | StateEvent | null;
    return event !== null && typeof event.at === "number" && typeof event.kind === "string" ? [event] : [];
  } catch {
    // A line a stop cut short.
    return [];
  }
}

export function taskFiles(folder: string): TaskFiles {
  const text = (path: string): string | undefined => whenThere(() => readFileSync(join(folder, path), "utf8"));
  const foldersIn = (path: string): string[] =>
    (whenThere(() => readdirSync(join(folder, path), { withFileTypes: true })) ?? [])
      .filter((entry) => entry.isDirectory())
      .map(({ name }) => (path === "" ? name : `${path}/${name}`));
  const events = (task: string): (TaskEvent | StateEvent)[] => (text(`${task}/${HISTORY_FILE}`) ?? "").split("\n").flatMap(eventOf);
  const folders = (): string[] => foldersIn("").flatMap(foldersIn).sort();
  return {
    folder,
    read(task) {
      const content = text(`${task}/${TASK_FILE}`);
      return content === undefined ? { status: "missing" } : parseTaskFile(content, task);
    },
    put(task) {
      const at = join(folder, taskFolderOf(task));
      mkdirSync(at, { recursive: true });
      writeWhole(join(at, TASK_FILE), taskFileText(task));
    },
    putText(task, name, content) {
      const at = join(folder, task);
      mkdirSync(at, { recursive: true });
      writeWhole(join(at, name), content);
      return join(at, name);
    },
    removeText: (task, name) => rmSync(join(folder, task, name), { force: true }),
    remove: (task) => rmSync(join(folder, task), { recursive: true, force: true }),
    addEvent(task, event) {
      const path = `${task}/${HISTORY_FILE}`;
      const before = text(path) ?? "";
      appendFileSync(join(folder, path), `${before === "" || before.endsWith("\n") ? "" : "\n"}${JSON.stringify(event)}\n`);
    },
    history: (task) => events(task).filter((event) => event.kind !== "state"),
    states: (task) => events(task).filter((event) => event.kind === "state"),
    folders,
    paths: () =>
      folders()
        .map((task) => `${task}/${TASK_FILE}`)
        .filter((path) => text(path) !== undefined),
    text,
  };
}
