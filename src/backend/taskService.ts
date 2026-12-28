// What the backend answers about tasks, a method each of the manifest's `api` (`src/tasks/api.ts`): the
// command calls them through Pomade. Other apps may call the reads alone.

import { join } from "node:path";

import type { AgentTabInfo, JsonValue } from "pomade-kit/protocol";
import type { ApiHandler, HostClient } from "pomade-kit/sdk";

import type { Caller } from "../cards/api.ts";
import { shapeProblem } from "../cards/callShape.ts";
import {
  type ContinueAllAnswer,
  type ContinueAnswer,
  type CrewmateAnswer,
  type CrewmateNow,
  type ListedTask,
  type PauseAnswer,
  type SendAnswer,
  type StartAnswer,
  type StartParams,
  type StopAnswer,
  TASK_METHODS,
  type TaskList,
  type TaskReadAnswer,
  type TaskRow,
} from "../tasks/api.ts";
import { messageText, ownersMessageText } from "../tasks/crewmateTexts.ts";
import { MESSAGE_WAIT_WORDS } from "../tasks/deliveryWords.ts";
import { TASK_STATES, type TaskAgent, type TaskRecord } from "../tasks/record.ts";
import type { TaskTimes } from "../tasks/times.ts";
import { START_CALL } from "../tasks/taskCall.ts";
import { projectOf } from "./caller.ts";
import { tabOfAgent } from "./cardAgents.ts";
import { closedToOthers } from "./closedToOthers.ts";
import type { CrewmateCalls } from "./crewmateCalls.ts";
import type { GroupLeaderCalls } from "./groupLeaderCalls.ts";
import { agentTextProblem, type KeptTexts } from "./keptTexts.ts";
import { asJson, callerOf, invalid, limitOf, neededText, type Params, paramsOf, textOf } from "./params.ts";
import type { OwnTask } from "./ownTasks.ts";
import type { Starts } from "./startCrewmate.ts";
import type { SteerCrewmates } from "./steerCrewmates.ts";
import type { TaskFiles } from "./taskFiles.ts";
import { folderOfPath, type TaskIndex } from "./taskIndex.ts";
import { queryTasks } from "./taskQuery.ts";
import { CALLER_REFUSALS, type Who, type WhoCalls } from "./whoCalls.ts";

export type TaskServiceOptions = {
  files: TaskFiles;
  index: TaskIndex;
  /** The workspace's folder, with no symlink in it. */
  workspace: string;
  starts: Pick<Starts, "start" | "queued">;
  /** The top-level group whose work a task is; null for none. */
  groupOfTask: (row: TaskRow) => string | null;
  /** What a crewmate says of its own task. */
  crewmateCalls: CrewmateCalls;
  /** The answer to a crewmate's call, with what else the crewmate is to be told. */
  answered?: (caller: Caller, tabs: readonly AgentTabInfo[], made: CrewmateAnswer) => Promise<CrewmateAnswer>;
  groupLeaderCalls: GroupLeaderCalls;
  callers: WhoCalls;
  /** The Owner did something in a group, by its id, or in all of them. */
  ownerActed: (groupId: string | null | undefined) => void;
  /** Sends on the leader of a group, or every one, that was cut off; why one has not gone on yet, a sentence each. */
  matesSentOn?: (groupId: string | undefined) => Promise<string[]>;
  /** The texts on their way to crewmates, by the task's folder. */
  messages: Pick<KeptTexts, "deliver" | "settled" | "of">;
  /** Pauses, stops and sends on the crewmate of a task. */
  steering: Pick<SteerCrewmates, "heldOf" | "pause" | "stop" | "sendOn" | "sendAllOn" | "ownersWords">;
  timesOf: (task: TaskRecord) => TaskTimes | null;
  /** Pomade's agent tabs; undefined while Pomade is away. */
  agentTabs: () => Pick<HostClient["agentTabs"], "list"> | undefined;
  now?: () => number;
  /** How long an answer to `send` waits for the first try. */
  firstTryMs?: number;
};

/** The methods that change nothing, open to every app. */
const READS: readonly string[] = [TASK_METHODS.list, TASK_METHODS.read, TASK_METHODS.query];

const answer = (value: StartAnswer | TaskList | TaskReadAnswer | SendAnswer | StopAnswer | PauseAnswer | ContinueAnswer | ContinueAllAnswer | CrewmateAnswer): JsonValue => asJson(value);

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms).unref());

export function taskService({ files, index, workspace, starts, groupOfTask, crewmateCalls, answered = (_caller, _tabs, made) => Promise.resolve(made), groupLeaderCalls, callers, ownerActed, matesSentOn = () => Promise.resolve([]), messages, steering, timesOf, agentTabs, now = Date.now, firstTryMs = 5000 }: TaskServiceOptions): Record<string, ApiHandler> {
  /** Pomade's tabs, for an answer that can do without them. */
  const tabsNow = async (): Promise<readonly AgentTabInfo[] | undefined> => agentTabs()?.list().catch(() => undefined);

  /** Who calls; without a caller it is Crew's own screen, the Owner. An answer that says who may do what never does without Pomade's tabs. */
  const whoIs = async (caller: Caller | undefined): Promise<{ who: Who; isAgent: boolean }> => {
    if (!caller) return { who: { is: "other" }, isAgent: false };
    const tabs = (await agentTabs()?.list()) ?? [];
    return { who: callers.of(caller, tabs), isAgent: tabs.some(({ tabId, state }) => tabId === caller.tabId && state !== "exited") };
  };
  /** The group whose Group Leader asks, for a read: its terminal is in no project. */
  const mateGroup = async (params: Params): Promise<string | undefined> => {
    const caller = callerOf(params);
    const who = caller && callers.of(caller, (await tabsNow()) ?? []);
    return who?.is === "mate" ? who.groupId : undefined;
  };

  const scopeOf = async (params: Params): Promise<string | undefined> => {
    const projectId = textOf(params, "projectId");
    if (projectId !== undefined) return projectId;
    const caller = callerOf(params);
    return caller && projectOf(caller, (await tabsNow())?.find(({ tabId }) => tabId === caller.tabId));
  };

  const crewmateNow = ({ tabId, sessionId }: TaskAgent, tabs: readonly AgentTabInfo[] | undefined): CrewmateNow =>
    tabs ? (tabOfAgent({ tabId, sessionId: sessionId ?? null }, tabs)?.state ?? "closed") : "unknown";

  const heldIn = (folder: string): Pick<ListedTask, "held"> => {
    const held = steering.heldOf(folder);
    return held ? { held } : {};
  };
  const listed = (row: TaskRow, tabs: readonly AgentTabInfo[] | undefined): ListedTask => {
    if (row.status !== "ok") return row;
    const folder = folderOfPath(row.path);
    const queued = row.state === "open" ? starts.queued(folder) : undefined;
    return {
      ...row,
      groupId: groupOfTask(row),
      ...(row.state === "active" && row.tabId !== null ? { crewmate: crewmateNow({ tabId: row.tabId, ...(row.sessionId !== null ? { sessionId: row.sessionId } : {}) }, tabs), ...heldIn(folder) } : {}),
      ...(queued !== undefined ? { queued } : {}),
    };
  };

  /** The task a call names: its folder, or why there is not one. */
  const folderFor = async (params: Params): Promise<string | Extract<TaskReadAnswer, { status: "missing" | "several" }>> => {
    const name = neededText(params, "task").trim();
    const scope = await scopeOf(params);
    const mate = await mateGroup(params);
    const near = mate !== undefined ? index.named(name).filter((row) => groupOfTask(row) === mate) : scope === undefined ? [] : index.named(name, scope);
    const found = near.length > 0 ? near : index.named(name);
    const [only] = found;
    if (!only) return { status: "missing" };
    return found.length > 1 ? { status: "several", ids: found.map(({ id }) => id) } : folderOfPath(only.path);
  };

  const readTask = async (folder: string): Promise<TaskReadAnswer> => {
    const read = files.read(folder);
    if (read.status === "newer") return { status: "newer", reason: `It is in format ${read.format}, which a newer version of Crew writes.` };
    if (read.status !== "ok") return read;
    const { task } = read;
    const delivery = messages.of(folder);
    const queued = starts.queued(folder);
    return {
      status: "ok",
      task,
      folder: join(files.folder, folder),
      ...(task.worktreeDir !== undefined ? { worktree: join(workspace, task.worktreeDir) } : {}),
      ...(queued !== undefined ? { queued } : {}),
      ...(task.status === "active" && task.crewmate ? { crewmate: crewmateNow(task.crewmate, await tabsNow()), ...heldIn(folder) } : {}),
      history: files.history(folder),
      times: timesOf(task),
      delivery: delivery?.status === "waiting" ? { status: "waiting", reason: MESSAGE_WAIT_WORDS[delivery.why] } : delivery,
    };
  };

  const rowOf = (folder: string): TaskRow | undefined => {
    const read = files.read(folder);
    return read.status === "ok" ? index.named(read.task.id).find(({ path }) => folderOfPath(path) === folder) : undefined;
  };
  const groupOf = (folder: string): string | null => {
    const row = rowOf(folder);
    return row ? groupOfTask(row) : null;
  };

  /** A call that names a task, and what is done with it; `from` is the tab of the agent that asks. */
  const onTask =
    (act: (own: OwnTask, from: string | undefined) => Promise<StopAnswer | PauseAnswer | ContinueAnswer>): ApiHandler =>
    async (raw) => {
      const params = paramsOf(raw);
      const caller = callerOf(params);
      const { who, isAgent } = await whoIs(caller);
      const folder = await folderFor(params);
      if (typeof folder !== "string") return answer(folder);
      const refusal = callers.steerRefusal(who, rowOf(folder));
      if (refusal !== undefined) return answer({ status: "refused", refusal });
      const read = files.read(folder);
      if (read.status !== "ok") return answer(await readTask(folder));
      const made = await act({ folder, task: read.task }, isAgent ? caller?.tabId : undefined);
      if (!isAgent) ownerActed(groupOf(folder));
      return answer(made);
    };

  /** A call a crewmate makes on its own task. Who calls is told by its tab, so without Pomade's tabs it fails. */
  const byCrewmate =
    (verb: keyof CrewmateCalls): ApiHandler =>
    async (raw) => {
      const request = paramsOf(raw);
      const caller = callerOf(request) ?? invalid("caller is missing.");
      const tabs = (await agentTabs()?.list()) ?? [];
      return answer(await answered(caller, tabs, await crewmateCalls[verb](caller, request.params, tabs)));
    };

  /** A call on any task, by a Group Leader or whoever else may make it. */
  const byGroupLeader =
    (verb: keyof GroupLeaderCalls): ApiHandler =>
    async (raw) => {
      const request = paramsOf(raw);
      return answer(await groupLeaderCalls[verb](callerOf(request) ?? invalid("caller is missing."), request.params));
    };

  const handlers: Record<string, ApiHandler> = {
    [TASK_METHODS.start]: async (raw) => {
      const request = paramsOf(raw);
      const caller = callerOf(request) ?? invalid("caller is missing.");
      const problem = shapeProblem(START_CALL.parameters, request.params);
      if (problem) return answer({ status: "invalid", message: `start refused: ${problem}` });
      const admitted = await callers.admit(caller, (await agentTabs()?.list()) ?? [], request.params as Record<string, unknown>, true);
      if (!admitted.ok) return answer({ status: "refused", refusal: admitted.refusal });
      return answer(await starts.start({ projectId: admitted.projectId, params: admitted.params as StartParams, startedBy: admitted.agent }));
    },

    [TASK_METHODS.list]: async (raw) => {
      const params = paramsOf(raw);
      const projectId = await scopeOf(params);
      const asked = textOf(params, "state");
      const state = TASK_STATES.find((known) => known === asked) ?? (asked === undefined ? undefined : invalid(`state is one of ${TASK_STATES.join(", ")}.`));
      // A Group Leader's own project is its group.
      const groupId = textOf(params, "groupId") ?? (textOf(params, "projectId") === undefined ? await mateGroup(params) : undefined);
      const { limit } = limitOf(params);
      const found = index.list({ ...(projectId !== undefined && groupId === undefined ? { projectId } : {}), ...(state ? { state } : {}), ...(limit !== undefined && groupId === undefined ? { limit } : {}) });
      const ofGroup = groupId === undefined ? undefined : found.tasks.filter((row) => groupOfTask(row) === groupId);
      const { count, tasks } = ofGroup ? { count: ofGroup.length, tasks: ofGroup.slice(0, limit) } : found;
      const tabs = await tabsNow();
      return answer({ count, tasks: tasks.map((row) => listed(row, tabs)) });
    },

    [TASK_METHODS.read]: async (raw) => {
      const folder = await folderFor(paramsOf(raw));
      return answer(typeof folder === "string" ? await readTask(folder) : folder);
    },

    [TASK_METHODS.report]: byCrewmate("report"),
    [TASK_METHODS.progress]: byCrewmate("progress"),
    [TASK_METHODS.followup]: byCrewmate("followup"),
    [TASK_METHODS.create]: byGroupLeader("create"),
    [TASK_METHODS.update]: byGroupLeader("update"),
    [TASK_METHODS.link]: byGroupLeader("link"),
    [TASK_METHODS.settle]: byGroupLeader("settle"),

    [TASK_METHODS.query]: async (raw) => {
      const request = paramsOf(raw);
      return answer(queryTasks({ files, index }, request.params, await scopeOf(request)));
    },

    [TASK_METHODS.send]: async (raw) => {
      const params = paramsOf(raw);
      const text = neededText(params, "text");
      const caller = callerOf(params);
      const { who, isAgent } = await whoIs(caller);
      const folder = await folderFor(params);
      if (typeof folder !== "string") return answer(folder);
      const refusal = callers.steerRefusal(who, rowOf(folder));
      if (refusal !== undefined) return answer({ status: "refused", refusal });
      const read = files.read(folder);
      if (read.status !== "ok") return answer(await readTask(folder));
      const { task } = read;
      if (task.status !== "active" || !task.crewmate) return answer({ status: "refused", refusal: `Nothing was sent. Task ${task.key} is ${task.status} and has no crewmate at work.` });
      const whole = (isAgent ? messageText : ownersMessageText)(task, text);
      const problem = text.trim() === "" ? "The message is blank." : agentTextProblem(whole, "The message");
      if (problem) return answer({ status: "refused", refusal: `Nothing was sent. ${problem}` });
      // An agent's text waits for a held crewmate to go on; the Owner's own words send it on.
      const before = isAgent ? undefined : steering.ownersWords(folder);
      if (before !== undefined) messages.deliver(folder, before);
      messages.deliver(folder, whole);
      files.addEvent(folder, { at: now(), kind: "message", text: text.trim(), ...(isAgent && caller ? { from: caller.tabId } : {}) });
      if (!isAgent) ownerActed(groupOf(folder));
      await Promise.race([messages.settled(folder), pause(firstTryMs)]);
      const delivery = messages.of(folder);
      return answer(delivery?.status === "waiting" ? { status: "waiting", key: task.key, reason: MESSAGE_WAIT_WORDS[delivery.why] } : { status: "delivered", key: task.key });
    },

    [TASK_METHODS.stop]: onTask(steering.stop),
    [TASK_METHODS.pause]: onTask(steering.pause),
    [TASK_METHODS.continue]: onTask(steering.sendOn),
    [TASK_METHODS.continueAll]: async (raw) => {
      const params = paramsOf(raw);
      const caller = callerOf(params);
      const { who, isAgent } = await whoIs(caller);
      const group = textOf(params, "group");
      if (who.is === "crewmate") return answer({ status: "refused", refusal: CALLER_REFUSALS.crewmate });
      if (who.is === "mate" && group !== undefined && group !== who.groupId) return answer({ status: "refused", refusal: CALLER_REFUSALS.otherGroupsCrew });
      const [made, matesLeft] = await Promise.all([
        steering.sendAllOn(who.is === "mate" ? who.groupId : group, isAgent ? caller?.tabId : undefined),
        // The button is on the Group Leader's screen; the command speaks of crewmates.
        caller ? [] : matesSentOn(group),
      ]);
      if (!isAgent) ownerActed(group);
      if (made.status === "done") made.left.push(...matesLeft.map((reason) => ({ key: "first mate", reason })));
      return answer(made);
    },
  };
  return closedToOthers(handlers, READS);
}
