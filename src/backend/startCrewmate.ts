// Starts a crewmate: the one function that does, whoever asks. A start records the task, makes its branch and
// worktree, writes its texts and opens its agent in a background tab. A task that is filed already starts the same
// way, from its record.
//
// The record is written last, once the tab is open: before that there is no task, or the filed one as it was,
// whatever stops the start.
// What a start makes on the way is named beforehand in the app's machine-local state, `starts/<id>.json`,
// and that file goes when the start has come about or was undone. One that is still there when Pomade is
// ready belongs to a start the backend's stop cut short, or one that could not be undone: `recover` finishes
// it when its agent is in a tab, and undoes it otherwise.

import { randomBytes } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { join, relative } from "node:path";

import { WORKSPACE_OWNER_ID } from "pomade-kit/cards";
import type { AgentTabInfo } from "pomade-kit/protocol";
import { type HostClient, HostError } from "pomade-kit/sdk";

import { deliverableFor, parseSpawnIntent, type SpawnIntent } from "../process/ported/core/orchestrator/intentBrief.ts";
import { NOTHING_SPAWNED } from "../process/ported/core/pi/crewTools.ts";
import { resultSchemaRefusal } from "../process/ported/core/tasks/taskResult.ts";
import { taskBranchStem } from "../process/ported/core/workspace/taskBranches.ts";
import { shortTaskTitle, taskTitleRefusal } from "../process/ported/shared/taskTitle.ts";
import type { StartAnswer, StartParams } from "../tasks/api.ts";
import { crewmateBrief, crewmateInstructions, launchPrompt } from "../tasks/crewmateTexts.ts";
import { mainTexts } from "../tasks/mainTexts.ts";
import { DEFAULT_LEVEL } from "../tasks/models.ts";
import { modelTexts, type RunsOn } from "../tasks/modelTexts.ts";
import { TASK_FILE, TASK_FORMAT, type TaskAgent, taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import { TASK_COMMAND } from "../tasks/taskCall.ts";
import { type ChooseHost, chooseModel, levelOf } from "./chooseModel.ts";
import { crewSettings } from "./crewFolder.ts";
import { BRIEF_FILE, foundIn, putFiledBrief, startRefusal } from "./filedTasks.ts";
import type { Git } from "./git.ts";
import { NOT_DELIVERED, type PullRequests } from "./pullRequests.ts";
import { type TaskFiles, whenThere, writeWhole } from "./taskFiles.ts";
import type { TaskIndex } from "./taskIndex.ts";
import { nextKey } from "./taskKeys.ts";

/** The mode a crewmate runs in: nobody sits at its terminal to answer a permission prompt. */
export const CREWMATE_MODE = "full-autonomy";

export const INSTRUCTIONS_FILE = "crewmate.md";
export { BRIEF_FILE };

/** Puts the task's key and title on its crewmate's tab. A tab without them is no reason to stop. */
export async function nameTab({ agentTabs }: { agentTabs: Pick<HostClient["agentTabs"], "setTitle"> }, tabId: string, task: Pick<TaskRecord, "key" | "title">, say: (words: string) => void): Promise<void> {
  await agentTabs.setTitle(tabId, `${task.key} ${task.title}`).catch((error: unknown) => say(`the tab of ${task.key} was not named: ${wordsOf(error)}`));
}

export type StartHost = ChooseHost & {
  project: Pick<HostClient["project"], "list">;
  agentTabs: Pick<HostClient["agentTabs"], "list" | "launch" | "setTitle">;
};

export type StartsOptions = {
  files: TaskFiles;
  index: TaskIndex;
  /** The app's machine-local state. */
  state: string;
  /** The workspace's folder, with no symlink in it. */
  workspace: string;
  git: Git;
  /** For work that is delivered as pull requests; without it such a start is refused. */
  pullRequests?: Pick<PullRequests, "ready">;
  /** Pomade; undefined while it is away. */
  host: () => StartHost | undefined;
  /** A task has started, after its record says so. */
  started?: (folder: string, at: number) => void;
  say: (words: string) => void;
  now?: () => number;
};

export type NewTask = { projectId: string; params: StartParams; startedBy?: TaskAgent };
/** A task on record that nobody has started; `agent` and `main` are what a start of it still chooses. */
export type FiledTask = { task: TaskRecord; startedBy?: TaskAgent } & Pick<StartParams, "agent" | "main">;

export type Starts = {
  start(asked: NewTask): Promise<StartAnswer>;
  /** Starts a task that is filed: it keeps its key, its words and its links. */
  startFiled(asked: FiledTask): Promise<StartAnswer>;
  /** Whether a start of this task is on its way: until it has come about or is undone nothing changes the task. */
  isStarting(id: string): boolean;
  /** The folder of every task and of every start on its way: a new task's number is taken among them. */
  taskFolders(): string[];
  /** Finishes or undoes every start that was cut short. */
  recover(): Promise<void>;
};

/** Everything of a task that is about to start; the crewmate's tab is what it does not have yet. */
type Starting = Omit<TaskRecord, "crewmate"> & Required<Pick<TaskRecord, "repoDir" | "branch">> & { agentId: string };

/** A start that is named and noted, with nothing made of it yet. */
type Prepared = { starting: Starting; mainBranch: string; runsOn: RunsOn; pulled?: number };

/** Why nothing was started, in words for the agent that asked. */
class NotStarted extends Error {}

const stop = (words: string): never => {
  throw new NotStarted(words);
};

const wordsOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** What a filed task's record says of its start. */
const paramsOfFiled = ({ task, agent, main }: FiledTask): StartParams => ({
  title: task.title,
  goal: task.intent.goal,
  rigor: task.rigor,
  delivery: task.delivery,
  ...(task.ticket !== undefined ? { ticket: task.ticket } : {}),
  ...(task.resultSchema ? { result_schema: task.resultSchema } : {}),
  ...(agent !== undefined ? { agent } : {}),
  ...(main !== undefined ? { main } : {}),
});

/** The branch's name: Infinitary's stem and a code from the task's id, longer while the name is taken. */
export function branchName(task: Pick<TaskRecord, "id" | "key" | "title">, taken: readonly string[]): string {
  const stem = taskBranchStem(task);
  for (let length = 4; length <= task.id.length; length += 1) {
    const name = `${stem}-${task.id.slice(0, length)}`;
    // Git keeps no branch under a name another branch has as its folder.
    if (!taken.some((other) => other === name || other.startsWith(`${name}/`) || name.startsWith(`${other}/`))) return name;
  }
  return stop(`Every branch name for "${task.title}" is taken.`);
}

export function crewmateStarts({ files, index, state, workspace, git, pullRequests, host, started = () => {}, say, now = Date.now }: StartsOptions): Starts {
  const startsFolder = join(state, "starts");
  mkdirSync(startsFolder, { recursive: true });
  const noteOf = (id: string): string => join(startsFolder, `${id}.json`);
  /** The starts that have not come about and are not undone, this process's and those of one before it. */
  const pending = new Map<string, Starting>();
  /** Those a call or a recovery works on now. */
  const busy = new Set<string>();
  /** The filed tasks a start was asked for, from the asking on. */
  const asking = new Set<string>();
  for (const name of readdirSync(startsFolder).filter((each) => each.endsWith(".json"))) {
    try {
      const starting = JSON.parse(readFileSync(join(startsFolder, name), "utf8")) as Starting;
      pending.set(starting.id, starting);
    } catch (error) {
      say(`the start kept in ${name} cannot be read: ${wordsOf(error)}`);
    }
  }
  const forget = ({ id }: Starting): void => {
    rmSync(noteOf(id), { force: true });
    pending.delete(id);
  };
  const absolute = (path: string): string => join(workspace, path);

  /** The record of a task that was filed before its start, which has not come about. */
  const filedOf = (starting: Starting): TaskRecord | undefined => {
    const read = files.read(taskFolderOf(starting));
    return read.status === "ok" && read.task.status === "open" ? read.task : undefined;
  };

  const taskFolders = (): string[] => [...files.folders(), ...[...pending.values()].map(taskFolderOf)];

  /** The tab is open: the task is there from here on. */
  const finish = (starting: Starting, tab: TaskAgent): TaskRecord => {
    const { agentId, ...rest } = starting;
    const at = now();
    const task: TaskRecord = { ...rest, crewmate: { agentId, ...tab }, startedAt: at, updatedAt: at };
    const folder = taskFolderOf(task);
    files.put(task);
    forget(starting);
    files.addEvent(folder, { at, kind: "started", agentId, tabId: tab.tabId, branch: starting.branch });
    index.follow(`${folder}/${TASK_FILE}`);
    started(folder, at);
    return task;
  };

  /** Takes away what a start made. The words say what stayed; undefined when nothing did. */
  const undo = async (starting: Starting): Promise<string | undefined> => {
    const removed = await git.remove(absolute(starting.repoDir), starting.branch).catch((error: unknown) => ({ ok: false as const, reason: wordsOf(error) }));
    if (!removed.ok) {
      say(`the start of ${starting.key} is not undone: ${removed.reason}`);
      return `The branch ${starting.branch} and its worktree are still there: ${removed.reason} Crew tries again when Pomade starts.`;
    }
    const folder = taskFolderOf(starting);
    const filed = filedOf(starting);
    if (filed) {
      files.removeText(folder, INSTRUCTIONS_FILE);
      putFiledBrief(files, index, filed);
    } else files.remove(folder);
    forget(starting);
    return undefined;
  };

  const launch = async (pomade: StartHost, starting: Starting, cwd: string, prompt: string): Promise<string> => {
    const { agentId, projectId, branch, model, effort } = starting;
    try {
      return (await pomade.agentTabs.launch({ agentId, projectId, cwd, mode: CREWMATE_MODE, ...(model !== undefined ? { model } : {}), ...(effort !== undefined ? { effort } : {}), prompt, background: true })).tabId;
    } catch (error) {
      if (!(error instanceof HostError)) {
        // Pomade went away while it answered: the tab may be open. `recover` finds out.
        throw new NotStarted(`Pomade closed while the crewmate's tab was being opened. The branch ${branch} stays until Pomade is back; then Crew finishes the start or undoes it. See \`${TASK_COMMAND} list\` before you start it again.`, { cause: "unknown" });
      }
      if (error.code === "invalid-params") return stop(`The agent "${agentId}" cannot run a crewmate: Full autonomy is off in its profile. Turn it on there, or name another agent. (Pomade: ${error.message})`);
      if (error.code === "not-found") return stop(`Pomade cannot start the agent "${agentId}": ${error.message}. Name an agent of Pomade's roster whose command is installed.`);
      if (error.code === "capability-denied") return stop(`This project does not offer the agent "${agentId}", so Pomade did not start it. Name an agent the project offers, or tell the captain to add this one to the project in Pomade. (Pomade: ${error.message})`);
      return stop(`Pomade did not open the crewmate's tab: ${error.message}`);
    }
  };

  const intentOf = ({ goal, user_words, constraints, delivery_note }: StartParams): SpawnIntent => {
    try {
      return parseSpawnIntent({ goal, ...(user_words !== undefined ? { user_words } : {}), ...(constraints ? { constraints } : {}), ...(delivery_note !== undefined ? { delivery_note } : {}) });
    } catch (error) {
      return stop(wordsOf(error));
    }
  };

  /** What is asked, checked, and named: nothing is made yet but the project's `.crew/`, and main pulled when the Owner chose that. */
  const prepare = async (pomade: StartHost, asked: NewTask | FiledTask): Promise<Prepared> => {
    const filed = "task" in asked ? asked.task : undefined;
    const { startedBy } = asked;
    const { projectId, params } = "task" in asked ? { projectId: asked.task.projectId, params: paramsOfFiled(asked) } : asked;
    const refused = taskTitleRefusal(params.title);
    if (refused !== undefined) stop(refused);
    // A filed task's premium was asked for when it was filed.
    const level = filed ? (filed.level ?? DEFAULT_LEVEL) : (levelOf(params) ?? stop(modelTexts.premiumNotAsked));
    const intent = filed?.intent ?? intentOf(params);
    const resultSchema = params.result_schema;
    const schemaRefused = resultSchema && resultSchemaRefusal(resultSchema);
    if (schemaRefused !== undefined) stop(schemaRefused);
    const { workspace: whole, projects } = await pomade.project.list();
    const project = projectId === WORKSPACE_OWNER_ID ? whole : (projects.find(({ id }) => id === projectId) ?? stop(`Pomade knows no project ${projectId}.`));
    const folder = absolute(project.root);
    const problem = await git.repoProblem(folder);
    if (problem !== undefined) stop(`A crewmate works in a git worktree of its project, and ${problem}`);
    const read = crewSettings(folder);
    if (!read.ok) return stop(read.reason);
    const delivery = params.delivery ?? read.settings.delivery;
    const named = params.agent?.trim();
    const chosen = await chooseModel({ host: pomade, say, now }, { projectId, level, ...(named ? { agentId: named } : {}) });
    if (!chosen.ok) return stop(chosen.reason);
    const { runsOn } = chosen;
    let pulled: number | undefined;
    if (delivery === "direct-pr" && deliverableFor(intent, undefined) === "change") {
      // Said before the work, and not once it is done. The last check, since it may move main.
      const ready = pullRequests ? await pullRequests.ready(folder, params.main) : { ok: false as const, reason: `${NOT_DELIVERED} Crew cannot open pull requests here.` };
      if (!ready.ok) return stop(ready.reason);
      ({ pulled } = ready);
    } else if (params.main === "pull") {
      stop(mainTexts.nothingToPull);
    }
    const branches = await git.branches(folder);
    // Nothing waits between here and the start being kept, so two starts never take the same number.
    // What a filed task waits on may have changed since the start was asked for.
    const held = filed && startRefusal(files, index, filed, false);
    if (held !== undefined) stop(held);
    const id = filed?.id ?? randomBytes(4).toString("hex");
    const { key, seq } = filed ?? nextKey(taskFolders(), project);
    const names = { id, key, title: params.title.trim() || shortTaskTitle(intent.goal) };
    const ticket = params.ticket?.trim();
    const at = now();
    const { startPolicy: _started, ...kept } = filed ?? {};
    const starting: Starting = {
      ...kept,
      format: TASK_FORMAT,
      ...names,
      seq,
      projectId,
      intent,
      ...(ticket ? { ticket } : {}),
      ...(resultSchema ? { resultSchema } : {}),
      rigor: params.rigor ?? "standard",
      level,
      ...(runsOn.model !== undefined ? { model: runsOn.model } : {}),
      ...(runsOn.effort !== undefined ? { effort: runsOn.effort } : {}),
      delivery,
      status: "active",
      repoDir: project.root,
      branch: branchName(names, branches),
      ...(startedBy ? { startedBy } : {}),
      createdAt: filed?.createdAt ?? at,
      updatedAt: at,
      agentId: runsOn.agentId,
    };
    writeWhole(noteOf(id), `${JSON.stringify(starting)}\n`);
    pending.set(id, starting);
    return { starting, mainBranch: branches.includes("main") ? "main" : "master", runsOn, ...(pulled !== undefined ? { pulled } : {}) };
  };

  const carryOut = async (pomade: StartHost, { starting, mainBranch, runsOn }: Prepared): Promise<StartAnswer> => {
    const project = absolute(starting.repoDir);
    const made = await git.worktree(project, starting.branch);
    if (!made.ok) return stop(made.reason);
    const { worktree } = made;
    starting.worktreeDir = relative(workspace, worktree);
    const folder = taskFolderOf(starting);
    const prompt = launchPrompt(starting, {
      instructions: files.putText(folder, INSTRUCTIONS_FILE, crewmateInstructions(starting, mainBranch)),
      brief: files.putText(folder, BRIEF_FILE, crewmateBrief(starting, { project, worktree, branch: starting.branch }, foundIn(files, index, starting))),
    });
    // With its worktree, so a start cut short from here on is told by its tab.
    writeWhole(noteOf(starting.id), `${JSON.stringify(starting)}\n`);
    const tabId = await launch(pomade, starting, starting.worktreeDir, prompt);
    let task: TaskRecord;
    try {
      task = finish(starting, { tabId });
    } catch (error) {
      say(`the record of ${starting.key} was not written: ${wordsOf(error)}`);
      throw new NotStarted(`The crewmate of ${starting.key} runs in a tab, and its record could not be written: ${wordsOf(error)}. Crew tries again when Pomade starts.`, { cause: "unknown" });
    }
    await nameTab(pomade, tabId, task, say);
    const { id, key, title: name, branch } = starting;
    return { status: "started", id, key, title: name, branch, worktree, runsOn };
  };

  /** What `error` says to the agent that asked, once what the start made is gone again. */
  const refusalOf = async (error: unknown, starting: Starting | undefined, pulled: number | undefined): Promise<StartAnswer> => {
    if (!(error instanceof NotStarted)) say(`a start failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
    const before = pulled === undefined ? [] : [mainTexts.pulled(pulled)];
    if (error instanceof NotStarted && error.cause === "unknown") return { status: "refused", refusal: [error.message, ...before].join(" ") };
    const stayed = starting && (await undo(starting));
    return { status: "refused", refusal: [NOTHING_SPAWNED, wordsOf(error), ...(stayed !== undefined ? [stayed] : []), ...before].join(" ") };
  };

  const recoverOne = async (pomade: StartHost, starting: Starting, tabs: readonly AgentTabInfo[]): Promise<void> => {
    const read = files.read(taskFolderOf(starting));
    if (read.status !== "missing" && !filedOf(starting)) {
      // The stop came after the record and before the note went.
      forget(starting);
      return;
    }
    const worktree = starting.worktreeDir === undefined ? undefined : absolute(starting.worktreeDir);
    const tab = worktree === undefined ? undefined : tabs.find(({ cwd }) => cwd !== null && whenThere(() => realpathSync(cwd)) === worktree);
    if (!tab) {
      if ((await undo(starting)) === undefined) say(`the start of ${starting.key} was cut short and is undone`);
      return;
    }
    const task = finish(starting, { tabId: tab.tabId, ...(tab.sessionId !== null ? { sessionId: tab.sessionId } : {}) });
    await nameTab(pomade, tab.tabId, task, say);
    say(`the start of ${starting.key} was cut short and is finished: its crewmate is in a tab`);
  };

  const start = async (asked: NewTask | FiledTask): Promise<StartAnswer> => {
    const pomade = host();
    if (!pomade) return { status: "refused", refusal: `${NOTHING_SPAWNED} Crew is not connected to Pomade.` };
    let starting: Starting | undefined;
    let pulled: number | undefined;
    try {
      const prepared = await prepare(pomade, asked);
      ({ starting, pulled } = prepared);
      busy.add(starting.id);
      const answer = await carryOut(pomade, prepared);
      return answer.status === "started" && pulled !== undefined ? { ...answer, pulled } : answer;
    } catch (error) {
      return await refusalOf(error, starting, pulled);
    } finally {
      if (starting) busy.delete(starting.id);
    }
  };
  const isStarting = (id: string): boolean => asking.has(id) || pending.has(id);

  return {
    taskFolders,
    start,
    isStarting,
    async startFiled(asked) {
      const { id } = asked.task;
      const refusal = startRefusal(files, index, asked.task, isStarting(id));
      if (refusal !== undefined) return { status: "refused", refusal };
      asking.add(id);
      try {
        return await start(asked);
      } finally {
        asking.delete(id);
      }
    },
    async recover() {
      const pomade = host();
      const left = [...pending.values()].filter(({ id }) => !busy.has(id));
      if (!pomade || left.length === 0) return;
      for (const { id } of left) busy.add(id);
      try {
        const tabs = await pomade.agentTabs.list();
        for (const starting of left) {
          await recoverOne(pomade, starting, tabs).catch((error: unknown) => say(`the start of ${starting.key} could not be recovered: ${wordsOf(error)}`));
        }
      } catch (error) {
        say(`the starts cut short are not recovered yet: ${wordsOf(error)}`);
      } finally {
        for (const { id } of left) busy.delete(id);
      }
    },
  };
}
