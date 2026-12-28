import { existsSync, realpathSync } from "node:fs";
import { dirname } from "node:path";
import { type PlacementWait, placementFolderWait } from "@shared/placement";
import type { RepoView } from "@shared/repos";
import { isFolderWork } from "@shared/routingPolicy";
import type { TaskShell } from "../session/session";
import type { TaskRecord } from "../storage/taskRecords";
import type { ReportDeclaration } from "../tasks/taskTurns";
import { lockedFolderOf } from "../workspace/readOnlyFolders";
import type { CrewCore } from "./crewCore";
import type { TaskRuntime } from "./crewRuntime";
import { folderHolder, folderOf, lookAtFolders } from "./folderTurns";
import { deliverableOf } from "./workShape";

/**
 * Work in a project without git (`FolderRules`): each of its tasks works in
 * the project's folder itself, one at a time, once the person opened it, and
 * ships nothing. A task has the folder from its start until it closes,
 * between its turns and over a restart too.
 */

/** The project without git a task belongs to. */
export function folderProjectOf(core: CrewCore, taskId: string): RepoView | undefined {
  const repoId = core.options.tasks.get(taskId)?.repoId;
  const repo = repoId ? core.options.repos.get(repoId) : undefined;
  return repo?.kind === "folder" ? repo : undefined;
}

/** Whether a task's project is one the crew only reads (`readOnlyFolders.ts`). */
function readOnlyProjectOf(core: CrewCore, record: TaskRecord): RepoView | undefined {
  const repo = record.repoId ? core.options.repos.get(record.repoId) : undefined;
  return repo && lockedFolderOf(repo.path) !== undefined ? repo : undefined;
}

/** Whether a task only reads: it answers a question and leaves nothing in a folder. */
const onlyReads = (record: TaskRecord): boolean => deliverableOf(record) === "answer";

/** Work that only reads there, which the lock lets any number of tasks do at once. */
const readsThere = (core: CrewCore, record: TaskRecord): boolean =>
  onlyReads(record) && readOnlyProjectOf(core, record) !== undefined;

/**
 * Every start of such a task says so on its shape, however the task was
 * filed. One that reads a read-only project works in its folder too: a
 * working copy of its own would be made in the project's repository.
 */
export function stampFolderWork(core: CrewCore, record: TaskRecord): TaskRecord {
  if (record.shape?.in_place || record.shape?.kind === "review") return record;
  if (!folderProjectOf(core, record.id) && !readsThere(core, record)) return record;
  core.options.tasks.placement.recordShape(
    record.id,
    { in_place: { folder: true, only: true } },
    record.difficulty,
  );
  return core.options.tasks.get(record.id) ?? record;
}

/** The task that has the folder now. */
function holderOf(core: CrewCore, repo: RepoView, taskId: string): TaskRecord | undefined {
  return core.options.tasks
    .listActive()
    .find(
      (task) =>
        task.id !== taskId &&
        task.repoId === repo.id &&
        task.kind === "work" &&
        !readsThere(core, task),
    );
}

/** The folder a task works in, as its wait names it. */
function folderName(core: CrewCore, record: TaskRecord): string {
  const facts = record.shape?.in_place;
  const name = (record.repoId && core.options.repos.get(record.repoId)?.name) || "its project";
  return isFolderWork(facts) && facts.folder !== true
    ? `the folder ${facts.folder} of ${name}`
    : `the folder of ${name}`;
}

/** Files the words a start waits with, said once on the task's feed. */
export function waitFor(core: CrewCore, before: TaskRecord, ignoreAsk: boolean, words: string): true {
  const wait: PlacementWait = placementFolderWait(words);
  core.options.tasks.placement.waitForPlacement(before.id, ignoreAsk, wait);
  core.options.tasks.placement.setPlacementWait(before.id, wait);
  if (before.shape?.placement_wait?.words !== wait.words)
    core.options.broadcastEvent({
      type: "firstmate_note",
      taskId: before.id,
      text: `"${before.title}": ${wait.words}`,
    });
  core.facts.broadcastCrewCounts();
  return true;
}

/**
 * Whether a start waits because another task has the folder. Nothing is
 * awaited here: called right before the start claims its task, it lets no
 * two starts find the same folder free.
 */
export function heldByFolderTask(core: CrewCore, before: TaskRecord, ignoreAsk: boolean): boolean {
  const turn = folderHolder(core, before);
  if (turn)
    return waitFor(
      core,
      before,
      ignoreAsk,
      `It waits for ${folderName(core, before)}, where one task works at a time: ${turn.key || turn.id} "${turn.title}" has it until it closes, or has reported and left nothing uncommitted there.`,
    );
  const repo = readsThere(core, before) ? undefined : folderProjectOf(core, before.id);
  const holder = repo && holderOf(core, repo, before.id);
  if (!holder) return false;
  return waitFor(
    core,
    before,
    ignoreAsk,
    `It waits for the folder of ${repo.name}, where one task works at a time: ${holder.key || holder.id} "${holder.title}" has it until it closes.`,
  );
}

/**
 * The same in a project with git, once git said whose turn there is over
 * (`folderTurns.ts`). Only a task that works in the folder yields here, so any
 * other start keeps its order.
 */
async function heldForTurn(
  core: CrewCore,
  before: TaskRecord,
  ignoreAsk: boolean,
): Promise<boolean> {
  await lookAtFolders(core);
  return heldByFolderTask(core, before, ignoreAsk);
}

/**
 * Whether a start waits for the project's folder: until the person opens it,
 * for the task that has it, or for whoever the host says works there. A start
 * somebody asked for in a folder that is not open is refused with whom to
 * ask; the ready sweep's own waits, and looks again each minute and at every
 * close.
 */
export async function heldForFolder(
  core: CrewCore,
  before: TaskRecord,
  asked: boolean,
  ignoreAsk: boolean,
): Promise<boolean> {
  if (readsThere(core, before)) return false;
  const locked = before.shape?.kind === "review" ? undefined : readOnlyProjectOf(core, before);
  const repo = folderProjectOf(core, before.id) ?? locked;
  const worksThere = folderOf(core, before) !== undefined;
  if (!repo) return worksThere && heldForTurn(core, before, ignoreAsk);
  // A folder that is gone is refused by the start itself, in its own words.
  if (!existsSync(repo.path)) return false;
  const rules = core.options.repos.folderRules;
  const closed = rules
    ? await rules.closed(repo.path)
    : "Nothing here can say that the captain opened it.";
  if (closed !== undefined) {
    const words = `${repo.name} is read-only for the crew. ${closed}${locked ? " A task that only answers, with a read-only constraint in its intent, may read there now." : ""}`;
    if (asked) throw new Error(words);
    return waitFor(core, before, ignoreAsk, words);
  }
  if (repo.kind !== "folder") return worksThere && heldForTurn(core, before, ignoreAsk);
  if (heldByFolderTask(core, before, ignoreAsk)) return true;
  const taken = await rules?.takenBy(repo.path);
  if (taken === undefined) return false;
  return waitFor(core, before, ignoreAsk, `It waits for the folder of ${repo.name}. ${taken}`);
}

/**
 * A report that says the work is finished closes the task: nothing is merged,
 * and the next task may have the folder. It is the one close as done, with
 * the report as its evidence, so what holds that close (a card waiting for
 * the person, an open part, a running job) leaves the task to the first mate.
 * An answer closes with its card, as any answer does.
 */
export async function closeOnReport(
  core: CrewCore,
  task: TaskRuntime,
  report: string,
  declared: ReportDeclaration | undefined,
): Promise<void> {
  if (declared?.finished !== true || declared.needsFirstmate) return;
  const record = core.options.tasks.get(task.id);
  // A specialist's closes when the captain accepts its result.
  if (!record || record.shape?.specialist || !folderProjectOf(core, task.id) || deliverableOf(record) !== "operation") return;
  try {
    const closed = await core.settling.done.close(task.id, { why: "finished", evidence: report });
    if (!closed.ok) console.warn(`[crew] ${record.key || record.id} stays open: ${closed.text}`);
  } catch (caught) {
    // Nobody waits for this answer, so a throw here would end the process.
    console.warn(`[crew] ${record.key || record.id} could not close:`, caught);
  }
}

/** The crewmate's own git finds no repository above the folder either. */
export function withoutOuterGit(shell: TaskShell | undefined, cwd: string): TaskShell {
  return {
    env: { ...shell?.env, GIT_CEILING_DIRECTORIES: dirname(realpathSync(cwd)) },
    path: shell?.path ?? [],
  };
}
