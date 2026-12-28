// What the Group Leader's calls on tasks do: `create`, `update` and `link` here, `settle` in `settleTask.ts`. A
// crewmate may not make them, and a group's leader only on its group's tasks (`whoCalls.ts`). The checks and the words are Infinitary's (upstream
// `src/core/orchestrator/intake.ts` and `firstmateTaskTools.ts`), but for the few that name what Crew does
// otherwise. Everything is checked before anything is written, so a refused call changes nothing.

import { randomBytes } from "node:crypto";
import { join } from "node:path";

import { WORKSPACE_OWNER_ID } from "pomade-kit/cards";
import type { AgentTabInfo } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";

import type { Caller } from "../cards/api.ts";
import { shapeProblem } from "../cards/callShape.ts";
import { withSeatWords } from "../process/ported/core/axi/appToolWords.ts";
import { PORTED_WORDS as ANSWER } from "../process/ported/core/orchestrator/firstmateTaskTools.ts";
import { blockedText, PORTED_WORDS as INTAKE } from "../process/ported/core/orchestrator/intake.ts";
import { parseSpawnIntent, type SpawnIntent } from "../process/ported/core/orchestrator/intentBrief.ts";
import { PORTED_WORDS as TOOLS } from "../process/ported/core/pi/taskTools.ts";
import { resultSchemaRefusal } from "../process/ported/core/tasks/taskResult.ts";
import { savedShortTitle, shortTitleRefusal, taskTitleRefusal } from "../process/ported/shared/taskTitle.ts";
import { topGroupOf } from "../groups/tree.ts";
import { queuedWords, startedWords } from "../tasks/answerWords.ts";
import type { CrewmateAnswer } from "../tasks/api.ts";
import { CREATE_CALL, type CreateParams, LINK_CALL, type LinkParams, SETTLE_CALL, type SettleParams, UPDATE_CALL, type UpdateParams } from "../tasks/groupLeaderCall.ts";
import { folderTexts } from "../tasks/folderTexts.ts";
import { modelTexts } from "../tasks/modelTexts.ts";
import { TASK_FORMAT, type TaskAgent, taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import { TASK_COMMAND } from "../tasks/taskCall.ts";
import { levelOf } from "./chooseModel.ts";
import { crewSettings } from "./crewFolder.ts";
import { handleOf, putFiledBrief, saidOf } from "./filedTasks.ts";
import type { DirectionMerges } from "./directionMerges.ts";
import type { Git } from "./git.ts";
import { accessOf } from "./projectAccess.ts";
import type { QueuedStarts } from "./queuedStarts.ts";
import type { SettleTask } from "./settleTask.ts";
import type { Starts } from "./startCrewmate.ts";
import { crewmateTitle, nameSession } from "./tabNames.ts";
import { refuse, Refused, type TaskEdits } from "./taskEdits.ts";
import type { TaskFiles } from "./taskFiles.ts";
import type { TaskIndex } from "./taskIndex.ts";
import { nextKey } from "./taskKeys.ts";
import { openWaits, startWaits, waitCircle } from "./taskWaits.ts";
import type { WhoCalls } from "./whoCalls.ts";

export type GroupLeaderHost = Pick<HostClient, "apps"> & { project: Pick<HostClient["project"], "list">; agentTabs: Pick<HostClient["agentTabs"], "list" | "setTitle"> };

export type GroupLeaderCalls = Record<"create" | "update" | "link" | "settle", (caller: Caller, params: unknown) => Promise<CrewmateAnswer>>;

export type GroupLeaderCallsOptions = {
  files: TaskFiles;
  index: TaskIndex;
  edits: TaskEdits;
  settling: SettleTask;
  underDirections: Pick<DirectionMerges, "merge">;
  starts: Pick<Starts, "startFiled" | "taskFolders" | "queued" | "unqueue">;
  queued: Pick<QueuedStarts, "sweep">;
  /** The caller is the agent that has the task started, whoever was before. */
  startedAnew: (taskId: string) => void;
  /** Whether the caller may make the call, and from which project. */
  admit: WhoCalls["admit"];
  /** The workspace's folder, with no symlink in it. */
  workspace: string;
  git: Pick<Git, "repoProblem">;
  /** Pomade; undefined while it is away. */
  host: () => GroupLeaderHost | undefined;
  say: (words: string) => void;
  now?: () => number;
};

/** Who calls, from which project. */
type Asker = { caller: Caller; agent: TaskAgent; projectId: string; pomade: GroupLeaderHost; tabs: readonly AgentTabInfo[] };

/** What `update_task` changes only before a crewmate works on the task. */
const BEFORE_START = ["start_policy", "result_schema", "intelligence", "premium_ask", "rigor", "delivery"] as const;

export function groupLeaderCalls({ files, index, edits, settling, underDirections, starts, queued, startedAnew, admit, workspace, git, host, say, now = Date.now }: GroupLeaderCallsOptions): GroupLeaderCalls {
  const intentOf = ({ goal, user_words, constraints, delivery_note }: CreateParams): SpawnIntent => {
    try {
      return parseSpawnIntent({ goal, ...(user_words !== undefined ? { user_words } : {}), ...(constraints ? { constraints } : {}), ...(delivery_note !== undefined ? { delivery_note } : {}) });
    } catch (error) {
      return refuse(`Nothing was filed. ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  const levelIn = (params: Pick<CreateParams, "intelligence" | "premium_ask">, verb: string) => levelOf(params) ?? refuse(`Nothing was ${verb}. ${modelTexts.premiumNotAsked}`);
  const checkTitles = (title: string | undefined, short: string | undefined, verb: string): void => {
    const refused = (title === undefined ? undefined : taskTitleRefusal(title)) ?? (short === undefined ? undefined : shortTitleRefusal(short));
    if (refused !== undefined) refuse(`Nothing was ${verb}. ${refused}`);
  };
  const checkSchema = (schema: Record<string, unknown> | undefined, verb: string): void => {
    const refused = schema && Object.keys(schema).length > 0 ? resultSchemaRefusal(schema) : undefined;
    if (refused !== undefined) refuse(`Nothing was ${verb}. ${refused}`);
  };
  const blockersIn = (refs: readonly string[] = [], projectId: string): TaskRecord[] => [...new Map(refs.map((ref) => edits.named(ref, "blocked_by", projectId)).map((task) => [task.id, task])).values()];

  /** How a filed task waits, for the end of an answer. */
  const waitingWords = (task: TaskRecord): string => {
    const waits = startWaits(files, index, task);
    if (task.startPolicy === undefined) return `${waits.length > 0 ? `waits on ${waits.map(({ key }) => key).join(" and ")}, and ` : ""}nobody works on it until an agent starts it`;
    return waits.length > 0 ? blockedText(waits.map(saidOf)) : ANSWER.startsNow();
  };

  const create = async (params: CreateParams, { caller, agent, projectId, pomade }: Asker): Promise<string> => {
    const title = params.title.trim();
    const shortTitle = savedShortTitle(params.short_title);
    checkTitles(title, shortTitle, "filed");
    if (title === "") refuse("Nothing was filed. title is required.");
    const queues = params.start_policy === "when-ready";
    if (queues && !params.blocked_by) refuse(TOOLS.waitsUndeclared({ verb: "filed" }));
    const level = levelIn(params, "filed");
    const intent = intentOf(params);
    checkSchema(params.result_schema, "filed");
    const { workspace: whole, projects, groups } = await pomade.project.list();
    const project = projectId === WORKSPACE_OWNER_ID ? whole : (projects.find(({ id }) => id === projectId) ?? refuse(`Nothing was filed. Pomade knows no project ${projectId}.`));
    // Work in a project without git ships nothing, and nothing is made there before the Owner opened it.
    const inFolder = (await accessOf({ workspace, git }, project)).worksIn === "folder";
    if (inFolder && params.delivery === "direct-pr") refuse(`Nothing was filed. ${folderTexts.noPullRequest}`);
    const settings = inFolder ? { ok: true as const, settings: { delivery: "local-only" as const, rigor: "standard" as const } } : crewSettings(join(workspace, project.root));
    if (!settings.ok) return refuse(`Nothing was filed. ${settings.reason}`);
    // Nothing waits between here and the record, so two filings never take the same number.
    const waitsOn = blockersIn(params.blocked_by, projectId).map(({ id }) => id);
    const ticket = params.ticket?.trim();
    const at = now();
    const task: TaskRecord = {
      format: TASK_FORMAT,
      id: randomBytes(4).toString("hex"),
      ...nextKey(starts.taskFolders(), project),
      projectId,
      groupId: topGroupOf(groups, projects.find(({ id }) => id === projectId)?.groupId ?? null),
      title,
      ...(shortTitle !== undefined ? { shortTitle } : {}),
      intent,
      ...(ticket ? { ticket } : {}),
      ...(params.result_schema && Object.keys(params.result_schema).length > 0 ? { resultSchema: params.result_schema } : {}),
      rigor: params.rigor ?? settings.settings.rigor,
      level,
      delivery: params.delivery ?? settings.settings.delivery,
      status: "open",
      repoDir: project.root,
      ...(inFolder ? { inFolder } : {}),
      ...(waitsOn.length > 0 ? { waitsOn } : {}),
      ...(queues ? { startPolicy: "when-ready" as const, startedBy: agent } : {}),
      createdAt: at,
      updatedAt: at,
    };
    putFiledBrief(files, index, task);
    edits.put(task);
    files.addEvent(taskFolderOf(task), { at, by: caller.tabId, kind: "created" });
    const answer = ANSWER.planned({ record: task, waiting: waitingWords(task), watched: undefined, stop: undefined });
    queued.sweep();
    return answer;
  };

  const drop = (task: TaskRecord, { reason, replaced_by }: UpdateParams, { caller, projectId }: Asker): string => {
    const words = reason?.trim() ?? "";
    if (words === "") refuse(TOOLS.dropNeedsReason());
    const carrier = replaced_by?.trim() ? edits.named(replaced_by, "replaced_by", projectId) : undefined;
    const handle = handleOf(task);
    if (task.status === "active") {
      const { key } = task;
      const lead = INTAKE.dropHeldLead({ handle });
      const carried = (who: string, by = "that task"): string => INTAKE.dropCarriedWay({ who, key, by });
      const discard = INTAKE.dropDiscardWay();
      const waits = openWaits(files, index, task);
      if (waits.length === 0) refuse(INTAKE.dropHeld({ lead, carried, discard }));
      refuse(INTAKE.dropHeldWaits({ lead, names: waits.map((each) => each.key).join(", "), key, one: waits.length === 1, carried, discard }));
    }
    const text = settling.drop(caller, task, words, carrier);
    queued.sweep();
    return text;
  };

  /** The record with the edits and a few words on each; nothing is written. */
  const edited = (task: TaskRecord, params: UpdateParams, { agent, projectId }: Asker): { next: TaskRecord; changes: string[] } => {
    const { goal, blocked_by, start_policy: policy, result_schema: schema, rigor, delivery } = params;
    const title = params.title?.trim();
    const short = savedShortTitle(params.short_title);
    if (title === "") refuse("Nothing was changed. title is blank.");
    if (goal?.trim() === "") refuse("Nothing was changed. goal is blank.");
    checkTitles(title, short, "changed");
    checkSchema(schema, "changed");
    if (policy === "when-ready" && !blocked_by) refuse(TOOLS.waitsUndeclared({ verb: "changed" }));
    const early = BEFORE_START.filter((name) => params[name] !== undefined);
    if (task.status === "active" && early.length > 0) refuse(`Nothing was changed. ${early.join(", ")} can only change on open work that has not started, and ${task.key} has a crewmate.`);
    const level = params.intelligence !== undefined || params.premium_ask !== undefined ? levelIn(params, "changed") : undefined;
    const added = blockersIn(blocked_by, projectId).filter(({ id }) => !task.waitsOn?.includes(id));
    for (const blocker of added) if (blocker.id === task.id || waitCircle(files, index, task, blocker)) edits.link(blocker, task, "blocks");

    const changes: string[] = [];
    let next = task;
    const change = (fields: Partial<TaskRecord>, words: string): void => {
      next = { ...next, ...fields };
      changes.push(words);
    };
    const lose = (name: "shortTitle" | "startPolicy" | "resultSchema" | "startedBy"): void => {
      next = { ...next };
      delete next[name];
    };
    if (title !== undefined && title !== task.title) {
      change({ title }, `title "${title}"`);
      if (params.short_title === undefined && task.shortTitle !== undefined) {
        lose("shortTitle");
        changes.push("short title cleared");
      }
    }
    if (short !== undefined && short !== task.shortTitle) change({ shortTitle: short }, `short title "${short}"`);
    if (params.short_title !== undefined && short === undefined && task.shortTitle !== undefined) {
      lose("shortTitle");
      changes.push("short title cleared");
    }
    if (goal !== undefined && goal.trim() !== task.intent.goal) change({ intent: { ...task.intent, goal: goal.trim() } }, `goal "${goal.trim()}"`);
    if (added.length > 0) change({ waitsOn: [...(task.waitsOn ?? []), ...added.map(({ id }) => id)] }, `waits for ${added.map(({ key }) => key).join(", ")}`);
    if (policy === "when-ready" && task.startPolicy === undefined) change({ startPolicy: policy, startedBy: agent }, "start policy when-ready");
    if (policy === "on-request" && (task.startPolicy !== undefined || starts.queued(taskFolderOf(task)) !== undefined)) {
      lose("startPolicy");
      lose("startedBy");
      changes.push("start policy on-request");
    }
    if (schema && Object.keys(schema).length > 0) change({ resultSchema: schema }, "result shape set");
    if (schema && Object.keys(schema).length === 0 && task.resultSchema) {
      lose("resultSchema");
      changes.push("result shape cleared");
    }
    if (level !== undefined && level !== task.level) change({ level }, `level ${level}`);
    if (rigor !== undefined && rigor !== task.rigor) change({ rigor }, `rigor ${rigor}`);
    if (delivery !== undefined && delivery !== task.delivery) change({ delivery }, `delivery ${delivery}`);
    return { next, changes };
  };

  const update = async (params: UpdateParams, asker: Asker): Promise<string> => {
    const task = edits.named(params.task, "task", asker.projectId);
    const handle = handleOf(task);
    if (task.status !== "open" && task.status !== "active") refuse(INTAKE.alreadyClosed({ handle, record: saidOf(task) }));
    edits.refuseStarting([task]);
    if (settling.isSettling(taskFolderOf(task))) refuse(`Nothing was changed. An agent is closing ${handle} now.`);
    if (params.drop) return drop(task, params, asker);
    if (params.reason !== undefined || params.replaced_by !== undefined) refuse("Nothing was changed. reason and replaced_by go with drop.");
    if (!params.start_now && (params.agent !== undefined || params.main !== undefined)) refuse("Nothing was changed. agent and main go with start_now.");
    const { next, changes } = edited(task, params, asker);
    let text = ANSWER.unchanged({ record: task });
    if (changes.length > 0) {
      // What says how it starts is one of the two: its place in the queue for its project's folder, or its policy.
      if (params.start_policy !== undefined) starts.unqueue(taskFolderOf(task));
      if (next.startedBy === asker.agent) startedAnew(task.id);
      edits.put(next);
      files.addEvent(taskFolderOf(task), { at: now(), by: asker.caller.tabId, kind: "changed", changes });
      if (next.status === "open") putFiledBrief(files, index, next);
      else if (next.title !== task.title && next.crewmate) await nameSession(asker.pomade, next.crewmate, crewmateTitle(next), say);
      text = `${ANSWER.updated({ now: next, record: next, changes, policyNote: "", wrote: [], repositoryMove: undefined, move: undefined, backlog: undefined, stopText: undefined })}${next.status === "active" ? notHeard(next) : ""}`;
    }
    if (!params.start_now) {
      queued.sweep();
      return text;
    }
    const before = changes.length > 0 ? `${text}\n` : "";
    const { agent, main } = params;
    const made = await starts.startFiled({ task: edits.current(next), startedBy: asker.agent, ...(agent !== undefined ? { agent } : {}), ...(main !== undefined ? { main } : {}) });
    if (made.status === "started" || made.status === "queued") startedAnew(task.id);
    if (made.status === "started") return `${before}${startedWords(made)}`;
    if (made.status === "queued") return `${before}${queuedWords(made)}`;
    return refuse(`${before}${made.status === "refused" ? made.refusal : made.message}`);
  };

  /** A crewmate at work reads its task's record only when it is told to. */
  const notHeard = ({ key }: TaskRecord): string => ` Its crewmate is not told: say what it has to know with \`${TASK_COMMAND} send ${key} "..."\`.`;

  const link = ({ from: fromRef, to: toRef, type, remove }: LinkParams, { projectId, caller }: Asker): string => {
    const from = edits.named(fromRef, "from", projectId);
    const to = edits.named(toRef, "to", projectId);
    const words = { a: from.key, b: to.key };
    const phrase = { blocks: INTAKE.linkBlocks, related: INTAKE.linkRelated, "discovered-from": INTAKE.linkDiscovered, "replaced-by": INTAKE.linkReplaced }[type](words);
    const did = remove ? edits.unlink(from, to, type) : edits.link(from, to, type);
    if (!did) return remove ? INTAKE.linkMissing({ phrase }) : INTAKE.linkKnown({ phrase });
    const text = remove ? INTAKE.linkRemoved({ phrase }) : INTAKE.linkRecorded({ phrase });
    for (const task of [from, to]) files.addEvent(taskFolderOf(task), { at: now(), by: caller.tabId, kind: "changed", changes: [text.replace(/\.$/, "")] });
    queued.sweep();
    return `${text}${type === "blocks" && to.status === "active" ? notHeard(to) : ""}`;
  };

  const settle = async (params: SettleParams, { caller, agent, projectId, tabs }: Asker): Promise<string> => {
    const { mode, direction, task_id, ...rest } = params;
    const merges = mode === "merge-pr" || mode === "land";
    if (direction !== undefined && !merges) refuse("Nothing was changed. direction goes with merge-pr or land.");
    if (direction !== undefined) {
      const groupId = agent.mateOf;
      if (groupId === undefined) return refuse("Nothing was merged. Only a group's first mate merges under a standing direction. Here the captain merges, on the crewmate's merge card.");
      const [other] = Object.keys(rest).filter((name) => name !== "closing_sentence");
      if (other !== undefined) refuse(`Nothing was merged. ${other} does not go with direction.`);
      const text = await underDirections.merge({ task: edits.named(task_id, "task_id", projectId), direction, groupId, tabs });
      queued.sweep();
      return text;
    }
    const text = await settling.settle(caller, params, projectId, tabs);
    queued.sweep();
    return text;
  };

  /** A call checked for its shape, then answered in the words of a Group Leader whose tools are commands. */
  const answering =
    <Params>(verb: string, call: { parameters: typeof CREATE_CALL.parameters }, answer: (params: Params, asker: Asker) => string | Promise<string>) =>
    async (caller: Caller, params: unknown): Promise<CrewmateAnswer> => {
      const problem = shapeProblem(call.parameters, params);
      if (problem !== undefined) return { status: "invalid", message: `${verb} refused: ${problem}` };
      const pomade = host();
      if (!pomade) return { status: "refused", refusal: "Nothing was changed. Crew is not connected to Pomade." };
      const tabs = await pomade.agentTabs.list();
      const admitted = await admit(caller, tabs, params as Record<string, unknown>, call === CREATE_CALL);
      if (!admitted.ok) return { status: "refused", refusal: admitted.refusal };
      const { agent, projectId } = admitted;
      try {
        const text = await withSeatWords(
          () => true,
          async () => answer(admitted.params as Params, { caller, agent, projectId, pomade, tabs }),
        );
        return { status: "answered", text };
      } catch (error) {
        if (error instanceof Refused) return { status: "refused", refusal: error.message };
        throw error;
      }
    };

  return {
    create: answering("create", CREATE_CALL, create),
    update: answering("update", UPDATE_CALL, update),
    link: answering("link", LINK_CALL, link),
    settle: answering("settle", SETTLE_CALL, settle),
  };
}
