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
//
// In a project without git that the Owner opened for work, a crewmate works in the project's folder itself, one at a
// time. A start that finds the folder taken records its task as `open` and puts it in a queue (`folderQueue.ts`);
// `startQueued` starts the first of each project once its folder is free. One start in a folder is looked at after
// another, so two never find the same folder free.

import { randomBytes } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { join, relative } from "node:path";

import { WORKSPACE_OWNER_ID } from "pomade-kit/cards";
import type { AgentTabInfo, ProjectListResult } from "pomade-kit/protocol";
import { type HostClient, HostError } from "pomade-kit/sdk";

import { deliverableFor, parseSpawnIntent, type SpawnIntent } from "../process/ported/core/orchestrator/intentBrief.ts";
import { NOTHING_SPAWNED } from "../process/ported/core/pi/crewTools.ts";
import { resultSchemaRefusal } from "../process/ported/core/tasks/taskResult.ts";
import { taskBranchStem } from "../process/ported/core/workspace/taskBranches.ts";
import { shortTaskTitle, taskTitleRefusal } from "../process/ported/shared/taskTitle.ts";
import type { StartAnswer, StartParams } from "../tasks/api.ts";
import { topGroupOf } from "../groups/tree.ts";
import { folderTexts } from "../tasks/folderTexts.ts";
import { crewmateBrief, crewmateInstructions, launchPrompt } from "../tasks/crewmateTexts.ts";
import { mainTexts } from "../tasks/mainTexts.ts";
import { modelTexts, type RunsOn } from "../tasks/modelTexts.ts";
import { TASK_FILE, TASK_FORMAT, type TaskAgent, taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import { DEFAULT_LEVEL, type Level } from "../tasks/models.ts";
import { TASK_COMMAND } from "../tasks/taskCall.ts";
import { tabOfAgent } from "./cardAgents.ts";
import { type ChooseHost, chooseModel, levelOf } from "./chooseModel.ts";
import { crewSettings } from "./crewFolder.ts";
import { BRIEF_FILE, foundIn, putFiledBrief, startRefusal } from "./filedTasks.ts";
import { type FolderQueue, folderQueue, folderTaken, type Queued } from "./folderQueue.ts";
import type { BroughtBack } from "./bringBack.ts";
import type { Git } from "./git.ts";
import { groupDocuments } from "./groupDocuments.ts";
import { accessOf } from "./projectAccess.ts";
import { NOT_DELIVERED, type PullRequests } from "./pullRequests.ts";
import { type TaskFiles, whenThere, writeWhole } from "./taskFiles.ts";
import { folderOfPath, type TaskIndex } from "./taskIndex.ts";
import { nextKey } from "./taskKeys.ts";
import { startWaits } from "./taskWaits.ts";

const RETRY_MS = 10_000;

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
  /** Whether an agent's call is closing the task in a folder: it does not start meanwhile. */
  isSettling?: (folder: string) => boolean;
  /** The standing directions a crewmate's brief has; undefined for none. */
  directionsFor?: (task: TaskRecord) => Promise<string | undefined>;
  /** A task began or ended to wait for its project's folder, or waits for something else there. */
  queueChanged?: (folder: string) => void;
  /** Tells the agent that started a task that the task could not start when its turn in the queue came. */
  notStarted?: (folder: string, text: string) => void;
  say: (words: string) => void;
  now?: () => number;
  /** How long after a look at the queue the next one is, while a task waits in it. */
  retryMs?: number;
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
  /**
   * Opens the session of a crewmate that works in its project's folder again, unless somebody else has the folder:
   * `open` runs alone, so nobody starts there meanwhile. One that has a tab, at work or not, has the folder itself.
   */
  intoFolder(task: TaskRecord, open: () => Promise<BroughtBack>): Promise<BroughtBack>;
  /** Starts what waits for a project's folder, where that is free now. */
  startQueued(): Promise<void>;
  /** Why a task waits for its project's folder, a sentence; undefined for one that does not. */
  queued(folder: string): string | undefined;
  /** The task waits for the folder no more: it closed, or it starts another way. */
  unqueue(folder: string): void;
  stop(): void;
};

/** Everything of a task that is about to start; the crewmate's tab is what it does not have yet. */
type Starting = Omit<TaskRecord, "crewmate"> &
  Required<Pick<TaskRecord, "repoDir">> & {
    agentId: string;
    /** The agents' tabs there were in the project's folder before the crewmate's: they tell it from the others. */
    tabsBefore?: string[];
  };

/** A start that is named and noted, with nothing made of it yet. */
type Prepared = { starting: Starting; projectName: string; mainBranch?: string; runsOn: RunsOn; pulled?: number };

type Project = ProjectListResult["workspace"] | ProjectListResult["projects"][number];
/** What was asked, checked, before anything of the project's was looked at but its access. */
type Asked = NewTask & { filed?: TaskRecord; level: Level; intent: SpawnIntent; project: Project; groupId: string | null; listed: ProjectListResult };

/** Why nothing was started, in words for the agent that asked. */
class NotStarted extends Error {}

const stop = (words: string): never => {
  throw new NotStarted(words);
};

const agentNamed = ({ agent }: StartParams): { agentId?: string } => (agent?.trim() ? { agentId: agent.trim() } : {});

const projectIn = ({ workspace, projects }: ProjectListResult, id: string): Project | undefined => (id === WORKSPACE_OWNER_ID ? workspace : projects.find((project) => project.id === id));

const wordsOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Of a task that works in the project's folder: the field says how work lands, and there is nothing to land. */
const IN_FOLDER = { delivery: "local-only", inFolder: true } as const;

const projectGroup = ({ groups, projects }: ProjectListResult, projectId: string): string | null => topGroupOf(groups, projects.find(({ id }) => id === projectId)?.groupId ?? null);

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

export function crewmateStarts({ files, index, state, workspace, git, pullRequests, host, started = () => {}, isSettling = () => false, directionsFor = () => Promise.resolve(undefined), queueChanged = () => {}, notStarted = () => {}, say, now = Date.now, retryMs = RETRY_MS }: StartsOptions): Starts {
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
  const queue: FolderQueue = folderQueue({ state, changed: queueChanged, say });
  const documents = groupDocuments(workspace);
  const absolute = (path: string): string => join(workspace, path);

  /** The record of a task that was filed before its start, which has not come about. */
  const filedOf = (starting: Starting): TaskRecord | undefined => {
    const read = files.read(taskFolderOf(starting));
    return read.status === "ok" && read.task.status === "open" ? read.task : undefined;
  };

  const taskFolders = (): string[] => [...files.folders(), ...[...pending.values()].map(taskFolderOf)];

  /** The tab is open: the task is there from here on. */
  const finish = (starting: Starting, tab: TaskAgent): TaskRecord => {
    const { agentId, tabsBefore: _before, ...rest } = starting;
    const at = now();
    const task: TaskRecord = { ...rest, crewmate: { agentId, ...tab }, startedAt: at, updatedAt: at };
    const folder = taskFolderOf(task);
    files.put(task);
    forget(starting);
    files.addEvent(folder, { at, kind: "started", agentId, tabId: tab.tabId, ...(starting.branch !== undefined ? { branch: starting.branch } : {}) });
    index.follow(`${folder}/${TASK_FILE}`);
    queue.remove(folder);
    started(folder, at);
    return task;
  };

  /** Takes away what a start made. The words say what stayed; undefined when nothing did. */
  const undo = async (starting: Starting): Promise<string | undefined> => {
    const { branch } = starting;
    const removed = branch === undefined ? { ok: true as const } : await git.remove(absolute(starting.repoDir), branch).catch((error: unknown) => ({ ok: false as const, reason: wordsOf(error) }));
    if (!removed.ok) {
      say(`the start of ${starting.key} is not undone: ${removed.reason}`);
      return `The branch ${branch} and its worktree are still there: ${removed.reason} Crew tries again when Pomade starts.`;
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

  const launch = async (pomade: StartHost, starting: Starting, prompt: string): Promise<string> => {
    const { agentId, projectId, branch, worktreeDir: cwd, model, effort } = starting;
    try {
      return (await pomade.agentTabs.launch({ agentId, projectId, ...(cwd !== undefined ? { cwd } : {}), mode: CREWMATE_MODE, ...(model !== undefined ? { model } : {}), ...(effort !== undefined ? { effort } : {}), prompt, background: true, crewmate: true })).tabId;
    } catch (error) {
      if (!(error instanceof HostError)) {
        // Pomade went away while it answered: the tab may be open. `recover` finds out.
        throw new NotStarted(`Pomade closed while the crewmate's tab was being opened. ${branch === undefined ? "Nobody else starts in the project's folder" : `The branch ${branch} stays`} until Pomade is back; then Crew finishes the start or undoes it. See \`${TASK_COMMAND} list\` before you start it again.`, { cause: "unknown" });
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

  /** What is asked, checked, with the project's access; nothing is made. */
  const check = async (pomade: StartHost, asked: NewTask | FiledTask): Promise<{ asked: Asked; inFolder: boolean }> => {
    const filed = "task" in asked ? asked.task : undefined;
    const { startedBy } = asked;
    const { projectId, params } = "task" in asked ? { projectId: asked.task.projectId, params: paramsOfFiled(asked) } : asked;
    const refused = taskTitleRefusal(params.title);
    if (refused !== undefined) stop(refused);
    // A filed task's premium was asked for when it was filed.
    const level = filed ? (filed.level ?? DEFAULT_LEVEL) : (levelOf(params) ?? stop(modelTexts.premiumNotAsked));
    const intent = filed?.intent ?? intentOf(params);
    const schemaRefused = params.result_schema && resultSchemaRefusal(params.result_schema);
    if (schemaRefused !== undefined) stop(schemaRefused);
    const listed = await pomade.project.list();
    const project = projectIn(listed, projectId) ?? stop(`Pomade knows no project ${projectId}.`);
    const access = await accessOf({ workspace, git }, project);
    if (access.access === "read-only") stop(folderTexts.readOnly(project.name, access));
    return { asked: { projectId, params, ...(startedBy ? { startedBy } : {}), ...(filed ? { filed } : {}), level, intent, project, groupId: projectGroup(listed, projectId), listed }, inFolder: access.worksIn === "folder" };
  };

  /**
   * The record of what is asked: a filed task's own, or one named as the project's next task. Nothing may wait between
   * here and its being kept, so two never take the same number.
   */
  const recordOf = ({ params, startedBy, filed, projectId, level, intent, project, groupId }: Asked): Omit<TaskRecord, "status" | "delivery"> & Required<Pick<TaskRecord, "repoDir">> => {
    if (filed) {
      // What it waits on may have changed since the start was asked for.
      const held = startRefusal(files, index, filed, false);
      if (held !== undefined) stop(held);
      const { startPolicy: _started, ...kept } = filed;
      return { ...kept, groupId, level, repoDir: project.root, ...(startedBy ? { startedBy } : {}), updatedAt: now() };
    }
    const { key, seq } = nextKey(taskFolders(), project);
    const ticket = params.ticket?.trim();
    const at = now();
    return {
      format: TASK_FORMAT,
      id: randomBytes(4).toString("hex"),
      key,
      title: params.title.trim() || shortTaskTitle(intent.goal),
      seq,
      projectId,
      groupId,
      intent,
      ...(ticket ? { ticket } : {}),
      ...(params.result_schema ? { resultSchema: params.result_schema } : {}),
      rigor: params.rigor ?? "standard",
      level,
      repoDir: project.root,
      ...(startedBy ? { startedBy } : {}),
      createdAt: at,
      updatedAt: at,
    };
  };
  const modelIn = ({ model, effort, agentId }: RunsOn): Pick<Starting, "model" | "effort" | "agentId"> => ({ ...(model !== undefined ? { model } : {}), ...(effort !== undefined ? { effort } : {}), agentId });
  const note = (starting: Starting): void => {
    writeWhole(noteOf(starting.id), `${JSON.stringify(starting)}\n`);
    pending.set(starting.id, starting);
  };
  const choose = async (pomade: StartHost, { projectId, level, agentId }: { projectId: string; level: Level; agentId?: string }): Promise<RunsOn> => {
    const chosen = await chooseModel({ host: pomade, say, now }, { projectId, level, ...(agentId ? { agentId } : {}) });
    return chosen.ok ? chosen.runsOn : stop(chosen.reason);
  };

  /** Checks what a worktree needs, and names the start: nothing is made yet but the project's `.crew/`, and main pulled when the Owner chose that. */
  const prepare = async (pomade: StartHost, asked: Asked): Promise<Prepared> => {
    const { params, projectId, level, intent, project } = asked;
    const folder = absolute(project.root);
    const read = crewSettings(folder);
    if (!read.ok) return stop(read.reason);
    const delivery = params.delivery ?? read.settings.delivery;
    const runsOn = await choose(pomade, { projectId, level, ...agentNamed(params) });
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
    const record = recordOf(asked);
    const { inFolder: _filedFor, ...rest } = record;
    const starting: Starting = { ...rest, delivery, status: "active", branch: branchName(record, branches), ...modelIn(runsOn) };
    note(starting);
    return { starting, projectName: project.name, mainBranch: branches.includes("main") ? "main" : "master", runsOn, ...(pulled !== undefined ? { pulled } : {}) };
  };

  /** What has the project's folder now, a sentence; undefined when it is free. The task `except` is not looked at. */
  const takenBy = async (pomade: StartHost, project: Project, { projects, workspace: whole }: ProjectListResult, except?: string): Promise<string | undefined> => {
    if ([...pending.values()].some(({ id, projectId, inFolder }) => inFolder && projectId === project.id && id !== except)) return folderTexts.cutShort;
    const tasks = index.list({ projectId: project.id, state: "active" }).tasks.flatMap((row) => {
      const read = files.read(folderOfPath(row.path));
      return read.status === "ok" && read.task.id !== except ? [read.task] : [];
    });
    return folderTaken({ workspace, project, projects: [whole, ...projects], tasks, tabs: await pomade.agentTabs.list() });
  };

  /** Names the start of a task in the project's folder, which is free. */
  const noteInFolder = async (pomade: StartHost, asked: Asked): Promise<Prepared> => {
    const { params, projectId, level, project } = asked;
    const runsOn = await choose(pomade, { projectId, level, ...agentNamed(params) });
    const starting: Starting = { ...recordOf(asked), ...IN_FOLDER, status: "active", ...modelIn(runsOn) };
    note(starting);
    return { starting, projectName: project.name, runsOn };
  };

  /** The start of a task that works in the project's folder itself: prepared when the folder is free, else in the queue. */
  const prepareInFolder = async (pomade: StartHost, asked: Asked): Promise<Prepared | Extract<StartAnswer, { status: "queued" }>> => {
    const { params, filed, projectId, project, listed } = asked;
    if (params.delivery === "direct-pr" || params.main === "pull") stop(filed ? folderTexts.filedPullRequest(filed) : folderTexts.noPullRequest);
    const last = queue.all().flatMap((each) => (each.projectId === projectId ? (nextOf(each) ?? []) : [])).at(-1);
    const reason = last ? folderTexts.behind(last) : await takenBy(pomade, project, listed);
    if (reason === undefined) return noteInFolder(pomade, asked);
    const task: TaskRecord = { ...recordOf(asked), ...IN_FOLDER, status: "open" };
    const folder = taskFolderOf(task);
    // In the queue first: a stop in between leaves an entry without a waiting task, and that one is dropped.
    queue.add({ folder, projectId, ...agentNamed(params) }, reason);
    files.put(task);
    index.follow(`${folder}/${TASK_FILE}`);
    putFiledBrief(files, index, task);
    files.addEvent(folder, { at: now(), kind: "queued", reason });
    return { status: "queued", id: task.id, key: task.key, title: task.title, folder: absolute(project.root), reason };
  };

  const carryOut = async (pomade: StartHost, { starting, projectName, mainBranch, runsOn }: Prepared): Promise<StartAnswer> => {
    const project = absolute(starting.repoDir);
    const { branch, groupId } = starting;
    let worktree: string | undefined;
    if (branch !== undefined) {
      const made = await git.worktree(project, branch);
      if (!made.ok) return stop(made.reason);
      ({ worktree } = made);
      starting.worktreeDir = relative(workspace, worktree);
    }
    const folder = taskFolderOf(starting);
    const document = groupId ? documents.fileOf(groupId) : undefined;
    const directions = await directionsFor(starting);
    const places = { ...(directions !== undefined ? { directions } : {}), project, projectName, ...(worktree !== undefined && branch !== undefined ? { worktree: { folder: worktree, branch } } : {}), ...(document !== undefined ? { group: { document } } : {}) };
    const prompt = launchPrompt(starting, {
      instructions: files.putText(folder, INSTRUCTIONS_FILE, crewmateInstructions(starting, mainBranch)),
      brief: files.putText(folder, BRIEF_FILE, crewmateBrief(starting, places, foundIn(files, index, starting))),
    });
    if (worktree === undefined) starting.tabsBefore = (await pomade.agentTabs.list()).map(({ tabId }) => tabId);
    // With its worktree, or the tabs there are, so a start cut short from here on is told by its tab.
    note(starting);
    const tabId = await launch(pomade, starting, prompt);
    let task: TaskRecord;
    try {
      task = finish(starting, { tabId });
    } catch (error) {
      say(`the record of ${starting.key} was not written: ${wordsOf(error)}`);
      throw new NotStarted(`The crewmate of ${starting.key} runs in a tab, and its record could not be written: ${wordsOf(error)}. Crew tries again when Pomade starts.`, { cause: "unknown" });
    }
    await nameTab(pomade, tabId, task, say);
    const { id, key, title } = starting;
    return { status: "started", id, key, title, ...(branch !== undefined ? { branch } : {}), worktree: worktree ?? project, runsOn };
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
    const { worktreeDir, tabsBefore, repoDir, agentId, projectId } = starting;
    const cwd = worktreeDir ?? (tabsBefore && repoDir);
    const place = cwd === undefined ? undefined : whenThere(() => realpathSync(absolute(cwd)));
    // Its worktree is a crewmate's alone. In the project's folder it is told by the tabs that were there before.
    const isIts = (tab: AgentTabInfo): boolean => worktreeDir !== undefined || (tab.projectId === projectId && tab.agentId === agentId && tabsBefore?.includes(tab.tabId) === false);
    const tab = place === undefined ? undefined : tabs.find((each) => each.cwd !== null && whenThere(() => realpathSync(each.cwd ?? "")) === place && isIts(each));
    if (!tab) {
      if ((await undo(starting)) === undefined) say(`the start of ${starting.key} was cut short and is undone`);
      return;
    }
    const task = finish(starting, { tabId: tab.tabId, ...(tab.sessionId !== null ? { sessionId: tab.sessionId } : {}) });
    await nameTab(pomade, tab.tabId, task, say);
    say(`the start of ${starting.key} was cut short and is finished: its crewmate is in a tab`);
  };

  /** Work on projects' folders, one after another. */
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const mine = last.then(work);
    last = mine.catch(() => undefined);
    return mine;
  };

  /** Carries a start out, or undoes it. `prepare` answers with what a refusal has to know of it. */
  const run = async (pomade: StartHost, prepare: () => Promise<Prepared | Extract<StartAnswer, { status: "queued" }>>): Promise<StartAnswer> => {
    let starting: Starting | undefined;
    let pulled: number | undefined;
    try {
      const prepared = await prepare();
      if ("status" in prepared) return prepared;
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

  let timer: NodeJS.Timeout | undefined;
  let stopped = false;
  const lookAgain = (): void => {
    clearTimeout(timer);
    if (!stopped && queue.all().length > 0) timer = setTimeout(() => void startQueued(), retryMs).unref();
  };

  /** The task of a place in the queue; undefined for one that waits on another task and lets those behind it go first. */
  const nextOf = ({ folder }: Queued): TaskRecord | undefined => {
    const read = files.read(folder);
    return read.status === "ok" && read.task.status === "open" && startWaits(files, index, read.task).length === 0 ? read.task : undefined;
  };

  /** Starts one task whose turn it is, or says why it still waits. */
  const startNext = async (pomade: StartHost, queued: Queued, task: TaskRecord): Promise<void> => {
    const { folder, projectId, agentId } = queued;
    const giveUp = (why: string): void => {
      // Out of the queue last: a stop in between tells it twice, and never leaves a task nobody knows of.
      notStarted(folder, folderTexts.notStarted(task, why));
      queue.remove(folder);
      say(`${task.key} could not be started from the queue: ${why}`);
    };
    const listed = await pomade.project.list();
    const project = projectIn(listed, projectId);
    if (!project) return giveUp(folderTexts.projectGone);
    const access = await accessOf({ workspace, git }, project);
    if (access.access === "read-only") return queue.waits(folder, folderTexts.closedAgain);
    if (access.worksIn === "worktree") return giveUp(folderTexts.hasGitNow);
    const taken = await takenBy(pomade, project, listed);
    if (taken !== undefined) return queue.waits(folder, taken);
    // As it is now: an agent may have changed it, closed it or taken it out of the queue meanwhile.
    const filed = nextOf(queued);
    if (!filed || queue.why(folder) === undefined || isSettling(folder)) return;
    if (filed.delivery === "direct-pr") return giveUp(folderTexts.filedPullRequest(filed));
    asking.add(filed.id);
    try {
      const params = paramsOfFiled({ task: filed, ...(agentId !== undefined ? { agent: agentId } : {}) });
      const answer = await run(pomade, () => noteInFolder(pomade, { projectId, params, filed, level: filed.level ?? DEFAULT_LEVEL, intent: filed.intent, project, groupId: projectGroup(listed, projectId), listed }));
      // A start whose end is not known keeps its note, and its place in the queue until that is; so does one Pomade went away from.
      if (answer.status === "refused" && !pending.has(filed.id) && host() === pomade) giveUp(answer.refusal.replace(NOTHING_SPAWNED, "").trim());
    } finally {
      asking.delete(filed.id);
    }
  };

  const lookOnce = async (): Promise<void> => {
    const pomade = host();
    const seen = new Set<string>();
    for (const queued of pomade && !stopped ? queue.all() : []) {
      const read = files.read(queued.folder);
      if (read.status === "missing" || (read.status === "ok" && read.task.status !== "open")) {
        queue.remove(queued.folder);
        continue;
      }
      if (read.status !== "ok" || !pomade) continue;
      const task = nextOf(queued);
      if (!task) {
        queue.waits(queued.folder, folderTexts.waitsOn(startWaits(files, index, read.task)));
        continue;
      }
      const before = seen.has(queued.projectId);
      seen.add(queued.projectId);
      if (!before) await startNext(pomade, queued, task);
    }
  };
  let looking: Promise<void> | undefined;
  const startQueued = (): Promise<void> => {
    if (queue.all().length === 0) return Promise.resolve();
    // One that has not begun yet sees what this one would.
    return (looking ??= inTurn(async () => {
      looking = undefined;
      await lookOnce().catch((error: unknown) => say(`the queue could not be looked at: ${wordsOf(error)}`));
      lookAgain();
    }));
  };

  const isStarting = (id: string): boolean => asking.has(id) || pending.has(id);

  const start = async (asked: NewTask | FiledTask): Promise<StartAnswer> => {
    const pomade = host();
    if (!pomade) return { status: "refused", refusal: `${NOTHING_SPAWNED} Crew is not connected to Pomade.` };
    let checked: Awaited<ReturnType<typeof check>>;
    try {
      checked = await check(pomade, asked);
    } catch (error) {
      return refusalOf(error, undefined, undefined);
    }
    if (!checked.inFolder) return run(pomade, () => prepare(pomade, checked.asked));
    const answer = await inTurn(() => run(pomade, () => prepareInFolder(pomade, checked.asked)));
    lookAgain();
    return answer;
  };

  return {
    taskFolders,
    start,
    isStarting,
    async startFiled(asked) {
      const { task } = asked;
      const waits = queue.why(taskFolderOf(task));
      const refusal = startRefusal(files, index, task, isStarting(task.id)) ?? (waits === undefined ? undefined : folderTexts.queuedAlready(task, waits));
      if (refusal !== undefined) return { status: "refused", refusal };
      asking.add(task.id);
      try {
        return await start(asked);
      } finally {
        asking.delete(task.id);
      }
    },
    async intoFolder({ id, projectId, crewmate }, open) {
      const pomade = host();
      if (!pomade) return open();
      return inTurn(async () => {
        const listed = await pomade.project.list();
        const project = projectIn(listed, projectId);
        const hasTab = crewmate && tabOfAgent({ tabId: crewmate.tabId, sessionId: crewmate.sessionId ?? null }, await pomade.agentTabs.list());
        const taken = project && !hasTab && (await takenBy(pomade, project, listed, id));
        return !taken ? open() : { ok: false, gone: false, reason: folderTexts.takenMeanwhile(taken) };
      });
    },
    startQueued,
    queued: queue.why,
    unqueue: queue.remove,
    stop() {
      stopped = true;
      clearTimeout(timer);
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
