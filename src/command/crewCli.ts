// The `pomade-crew` command: how an agent in a Pomade terminal starts crewmates and follows them. It is a thin
// client of Crew's backend. `start` is Infinitary's `spawn_crewmate` as a command: its flags come from the
// call's schema, and its answers and most of its refusals are Infinitary's words; so are `create`, `update`,
// `link` and `settle`. The other verbs are Crew's own, in the same form.

import type { JsonValue } from "pomade-kit/protocol";

import { queuedWords, sentWords, startedWords } from "../tasks/answerWords.ts";
import { type ContinueAllAnswer, type ContinueAnswer, type ListedTask, type PauseAnswer, type SendAnswer, type StartAnswer, type StopAnswer, TASK_METHODS, type TaskEvent, type TaskList, type TaskReadAnswer } from "../tasks/api.ts";
import { LEVEL_NAMES } from "../tasks/models.ts";
import { effortName, modelName } from "../tasks/modelTexts.ts";
import { TASK_STATES } from "../tasks/record.ts";
import { START_CALL, TASK_COMMAND } from "../tasks/taskCall.ts";
import { taskTimeWords } from "../tasks/timeWords.ts";
import { AxiError } from "../process/local/axiSdk.ts";
import { appToolAxi, type AppToolConnection, type AppToolReply } from "../process/ported/core/axi/appToolCommands.ts";
import { appToolTable } from "../process/ported/core/axi/appToolRegistry.ts";
import type { AxiArguments, AxiCommand } from "../process/ported/core/axi/cli.ts";
import { callGroupLeaderTool, GROUP_LEADER_CALLS, GROUP_LEADER_VERBS, isGroupLeaderTool, notBuiltVerb, seatVerbsOf } from "./groupLeaderVerbs.ts";
import { shownId } from "../directions/texts.ts";
import { directionCommand } from "./directionVerbs.ts";
import { projectCommand } from "./projectVerbs.ts";
import { settingsCommand } from "./settingsVerbs.ts";
import { type Answer, answerLine, type CommandDeps, ownCommandOf, type Reached } from "./line.ts";

/** How many tasks an answer lists unless `--limit` says. */
const LISTED = 30;
/** A start makes a worktree and opens a tab, and waits for another start in the same repository: the longest Pomade lets a call take. */
const START_MS = 60_000;

type Connection = AppToolConnection & Reached;

const time = (at: number): string => new Date(at).toISOString();

async function start({ ask, caller }: Reached, params: Record<string, unknown>): Promise<AppToolReply> {
  const made = (await ask(TASK_METHODS.start, { caller, params } as JsonValue, {
    timeoutMs: START_MS,
    unanswered: `the start took longer than ${START_MS / 1000} seconds and may still come about: see \`${TASK_COMMAND} list\` before you start it again`,
  })) as StartAnswer;
  switch (made.status) {
    case "started":
      return { kind: "answer", answer: { text: startedWords(made) } };
    case "queued":
      return { kind: "answer", answer: { text: queuedWords(made) } };
    case "refused":
      return { kind: "answer", answer: { text: made.refusal, refused: "refused" } };
    case "invalid":
      return { kind: "answer", answer: { text: made.message, refused: "invalid" } };
  }
}

/** A task in a list. A file Crew cannot read says so where its title would be. */
const listed = (row: ListedTask): Record<string, unknown> =>
  row.status === "ok"
    ? { key: row.key, title: row.title, state: row.state, crewmate: row.held?.state ?? row.crewmate ?? (row.queued !== undefined ? "queued" : ""), branch: row.branch ?? "", created: time(row.createdAt) }
    : { key: row.key, title: row.reason, state: row.status, crewmate: "", branch: "", created: "" };

function listAnswer({ count, tasks }: TaskList, none: string): Record<string, unknown> {
  if (count === 0) return { count, tasks: none };
  return {
    count,
    tasks: tasks.map(listed),
    ...(tasks.length < count ? { help: [`${count - tasks.length} more: narrow with --state, or raise --limit`] } : {}),
  };
}

/** What the Owner added to a press, after what became of it. */
const saying = (words?: string): string => (words === undefined || words === "" ? "" : `; the captain said: ${words}`);

function eventLine(event: TaskEvent, inFolder: boolean): Record<string, unknown> {
  switch (event.kind) {
    case "started":
      return { at: time(event.at), event: "started", text: `${event.agentId} ${event.branch === undefined ? "in the project's folder" : `on ${event.branch}`}` };
    case "queued":
      return { at: time(event.at), event: "queued", text: event.reason };
    case "message":
      return { at: time(event.at), event: "message", text: event.text };
    case "report":
      return { at: time(event.at), event: "report", text: `${event.summary ?? event.text} (whole: ${event.file})` };
    case "progress":
      return { at: time(event.at), event: "progress", text: event.text };
    case "followup":
      return { at: time(event.at), event: "follow-up filed", text: `${event.key} ${event.title}${event.blocks ? " (this task waits on it)" : ""}` };
    case "landed":
      return { at: time(event.at), event: "landed", text: `${event.commit === null ? "nothing was left to merge" : `${event.pullRequest === undefined ? "on main" : `pull request #${event.pullRequest}, on GitHub`} as ${event.commit.slice(0, 7)}: ${event.subject}`}${event.under ? `; the first mate merged it with no card, under ${shownId(event.under.id)}: "${event.under.text}"` : saying(event.words)}` };
    case "discarded":
      return { at: time(event.at), event: "discarded", text: `${event.branch}${event.tip === null ? "" : ` at ${event.tip.slice(0, 7)}`}${event.pullRequest === undefined ? "" : `; pull request #${event.pullRequest} ${event.open ? "is still open" : "is closed"}`}${saying(event.words)}` };
    case "closed":
      return { at: time(event.at), event: "closed", text: `${event.pullRequest === undefined ? (inFolder ? "its work was read" : "its answer was read") : "its work is delivered"}${event.branch === undefined ? "" : `; ${event.branch} stays, with work that is not on main`}${event.pullRequest === undefined ? "" : `; pull request #${event.pullRequest} is its maintainer's to merge`}${saying(event.words)}` };
    case "stopped":
      return { at: time(event.at), event: "stopped", text: "its crewmate's session was ended" };
    case "created":
      return { at: time(event.at), event: "filed", text: "nobody has started it" };
    case "changed":
      return { at: time(event.at), event: "changed", text: event.changes.join(", ") };
    case "not-started":
      return { at: time(event.at), event: "not started", text: event.reason };
    case "settled":
      return {
        at: time(event.at),
        event: event.outcome,
        text: [event.sentence, event.why, ...(event.facts ?? []), event.captainWords && `the captain said: ${event.captainWords}`].filter(Boolean).join("; "),
      };
    case "paused":
      return { at: time(event.at), event: "paused", text: "its crewmate was told to pause" };
    case "continued":
      return { at: time(event.at), event: "continued", text: "its crewmate was sent on" };
    case "broken":
      return { at: time(event.at), event: "broken", text: "its crewmate's session ended by an error" };
    case "cut-off":
      return { at: time(event.at), event: "cut off", text: "Pomade quit while its crewmate was at work" };
    case "filed":
      return { at: time(event.at), event: "filed", text: `found in ${event.origin}: ${event.why}` };
  }
}

/** Refuses a name that stands for no one task. */
function named<T extends { status: string }>(task: string, read: T | Extract<TaskReadAnswer, { status: "missing" | "several" }>): T {
  if (read.status === "missing") throw new AxiError(`There is no task ${task}`, "NOT_FOUND", [`Run \`${TASK_COMMAND} list --all\` for the tasks there are`]);
  if (read.status === "several") {
    const { ids } = read as Extract<TaskReadAnswer, { status: "several" }>;
    throw new AxiError(`${ids.length} tasks are called ${task}: two computers gave the key at once`, "VALIDATION_ERROR", [`Name one by its id: ${ids.join(", ")}`]);
  }
  return read as T;
}

function shown(name: string, answer: TaskReadAnswer): Record<string, unknown> {
  const read = named<Extract<TaskReadAnswer, { status: "ok" | "newer" | "broken" }>>(name, answer);
  if (read.status !== "ok") return { key: name, state: read.status, reason: read.reason };
  const { task, folder, worktree, crewmate, held, queued, history, times, delivery } = read;
  const { intent } = task;
  return {
    key: task.key,
    id: task.id,
    title: task.title,
    state: task.status,
    ...(crewmate !== undefined ? { crewmate: held?.state ?? crewmate } : {}),
    ...(held?.waits !== undefined ? { not_told_yet: held.waits } : {}),
    ...(queued !== undefined ? { queued: `starts by itself when the project's folder is free. ${queued}` } : {}),
    ...(task.level !== undefined ? { level: LEVEL_NAMES[task.level] } : {}),
    ...(task.crewmate ? { agent: task.crewmate.agentId, tab: task.crewmate.tabId, session: task.crewmate.sessionId ?? "" } : {}),
    ...(task.model !== undefined ? { model: modelName(task.model) } : {}),
    ...(task.effort !== undefined ? { effort: effortName(task.effort) } : {}),
    ...(task.ticket !== undefined ? { ticket: task.ticket } : {}),
    goal: intent.goal,
    ...(intent.userWords !== "" ? { user_words: intent.userWords } : {}),
    ...(intent.constraints ? { constraints: intent.constraints.map(({ kind, text }) => ({ kind, text: text ?? "" })) } : {}),
    ...(intent.deliveryNote !== undefined ? { delivery_note: intent.deliveryNote } : {}),
    rigor: task.rigor,
    ...(task.inFolder ? { works_in: "the project's folder itself" } : { delivery: task.delivery }),
    ...(task.startPolicy !== undefined ? { start_policy: task.startPolicy } : {}),
    ...(task.branch !== undefined ? { branch: task.branch } : {}),
    ...(worktree !== undefined ? { worktree } : {}),
    ...(task.pullRequest ? { pull_request: task.pullRequest.url } : {}),
    folder,
    created: time(task.createdAt),
    ...(task.startedAt !== undefined ? { started: time(task.startedAt) } : {}),
    ...(task.closedAt !== undefined ? { closed: time(task.closedAt) } : {}),
    ...(times ? { times: taskTimeWords(times) } : {}),
    ...(delivery ? { last_message: delivery.status === "delivered" ? `delivered ${time(delivery.at)}` : `waiting: ${delivery.reason}` } : {}),
    ...(history.length > 0 ? { history: history.map((event) => eventLine(event, task.inFolder === true)) } : {}),
  };
}

const atWork = async ({ ask, caller }: Reached): Promise<Record<string, unknown>> =>
  listAnswer((await ask(TASK_METHODS.list, { caller, state: "active", limit: LISTED })) as TaskList, "0 tasks at work");
const showTask = async ({ ask, caller }: Reached, task: string): Promise<Record<string, unknown>> => shown(task, (await ask(TASK_METHODS.read, { task, caller })) as TaskReadAnswer);

const LIST_FLAGS = {
  "--state": { kind: "value", help: `${TASK_STATES.join("|")}; every state unless given` },
  "--all": { kind: "switch", help: "the tasks of every project, not this one's alone" },
  "--limit": { kind: "value", help: `how many tasks to list, ${LISTED} unless given` },
} as const;

const LIST = "list [--state <state>] [--all] [--limit <n>]";
const SHOW = "show <task>";
const STATUS = "status [<task>]";
const STATUS_FLAGS = { "--task-id": { kind: "value", help: "the task, as the argument names it" } } as const;
const SEND = "send <task> <text>";

const STOP = "stop <task>";
const PAUSE = "pause <task>";
const CONTINUE = "continue <task> | --all [--group <group>]";
const CONTINUE_FLAGS = {
  "--all": { kind: "switch", help: "every crewmate that was cut off when Pomade quit; those paused or stopped stay as they are" },
  "--group": { kind: "value", help: "with --all: only in the projects of this group, by its name or id" },
} as const;

/** What a crewmate that has not been told yet waits for. */
const untold = (waits: string | undefined): string => (waits === undefined ? "" : ` It has not been told yet. ${waits} Crew tries again.`);

const refuseList = (message: string): never => {
  throw new AxiError(message, "VALIDATION_ERROR", [`${TASK_COMMAND} ${LIST}`, ...Object.entries(LIST_FLAGS).map(([flag, { help }]) => `${flag}: ${help}`)]);
};

function listParams({ positional, flags }: AxiArguments, { caller }: Reached): JsonValue {
  if (positional.length > 0) refuseList("list takes flags only");
  const given = flags["--state"];
  const state = TASK_STATES.find((known) => known === given);
  if (given !== undefined && !state) refuseList(`--state is one of ${TASK_STATES.join(", ")}`);
  const limit = Number(flags["--limit"] ?? LISTED);
  if (!Number.isInteger(limit) || limit < 1) refuseList("--limit is a whole number above 0");
  return { ...(state ? { state } : {}), limit, ...(flags["--all"] ? {} : { caller }) };
}

const ownCommand = ownCommandOf<Connection>(TASK_COMMAND);

const OWN_COMMANDS: Record<string, AxiCommand<Connection>> = {
  list: ownCommand(LIST, "List this project's tasks, those at work first, and what each crewmate does now.", LIST_FLAGS, async (args, reached) =>
    listAnswer((await reached.ask(TASK_METHODS.list, listParams(args, reached))) as TaskList, "0 tasks"),
  ),
  show: ownCommand(SHOW, "Read one task, by its key or id: what was asked, its crewmate, its worktree and its history.", {}, async ({ positional }, reached) => {
    const [task, ...more] = positional;
    if (task === undefined || more.length > 0) throw new AxiError("show takes one task's key or id", "VALIDATION_ERROR", [`${TASK_COMMAND} ${SHOW}`]);
    return showTask(reached, task);
  }),
  status: ownCommand(STATUS, "Read this project's tasks at work, or one task: the names the instructions give `list` and `show`.", STATUS_FLAGS, async ({ positional, flags }, reached) => {
    const named = flags["--task-id"];
    const [task = typeof named === "string" ? named : undefined, ...more] = positional;
    if (more.length > 0) throw new AxiError("status takes one task's key or id, or none", "VALIDATION_ERROR", [`${TASK_COMMAND} ${STATUS}`]);
    return task === undefined ? atWork(reached) : showTask(reached, task);
  }),
  send: ownCommand(SEND, "Send a text to a task's crewmate. It reads the text as its next message, also in the middle of a turn.", {}, async ({ positional }, { ask, caller }) => {
    const [task, ...words] = positional;
    const text = words.join(" ");
    if (task === undefined || text.trim() === "") throw new AxiError("send takes a task's key or id and the text", "VALIDATION_ERROR", [`${TASK_COMMAND} ${SEND}`]);
    const sent = named<Exclude<SendAnswer, { status: "missing" | "several" }>>(task, (await ask(TASK_METHODS.send, { task, text, caller })) as SendAnswer);
    if (sent.status === "delivered" || sent.status === "waiting") return { result: sentWords(sent) };
    throw new AxiError(sent.status === "refused" ? sent.refusal : `Nothing was sent. The task's file cannot be read: ${sent.reason}`, "REFUSED");
  }),
  stop: ownCommand(STOP, "End a crewmate's session at once, also in the middle of a turn, and close its tab. The task, its branch and its worktree stay, and `continue` brings the crewmate back.", {}, async ({ positional }, { ask, caller }) => {
    const [task, ...more] = positional;
    if (task === undefined || more.length > 0) throw new AxiError("stop takes one task's key or id", "VALIDATION_ERROR", [`${TASK_COMMAND} ${STOP}`]);
    const made = named<Exclude<StopAnswer, { status: "missing" | "several" }>>(task, (await ask(TASK_METHODS.stop, { task, caller }, { timeoutMs: START_MS, unanswered: `it was not stopped after ${START_MS / 1000} seconds: see \`${TASK_COMMAND} show ${task}\`` })) as StopAnswer);
    if (made.status === "stopped") return { result: made.already ? `The crewmate of ${made.key} was not running.` : `Stopped the crewmate of ${made.key}. ${made.inFolder ? "Its task stays open, and what it changed in the project's folder stays. The next task in the queue may start there now." : "Its task, branch and worktree stay."}` };
    throw refusedWords(made);
  }),
  pause: ownCommand(PAUSE, "Have a task's crewmate finish the step it is on and wait. It does nothing more until it is sent on.", {}, async ({ positional }, { ask, caller }) => {
    const [task, ...more] = positional;
    if (task === undefined || more.length > 0) throw new AxiError("pause takes one task's key or id", "VALIDATION_ERROR", [`${TASK_COMMAND} ${PAUSE}`]);
    const made = named<Exclude<PauseAnswer, { status: "missing" | "several" }>>(task, (await ask(TASK_METHODS.pause, { task, caller })) as PauseAnswer);
    if (made.status === "paused") return { result: `The crewmate of ${made.key} is paused.` };
    if (made.status === "pausing") return { result: `The crewmate of ${made.key} is pausing: it ends its turn after the step it is on.${untold(made.waits)}` };
    throw refusedWords(made);
  }),
  continue: ownCommand(CONTINUE, "Send on a crewmate that is paused, stopped, broken or cut off. A session that ended is opened again.", CONTINUE_FLAGS, async ({ positional, flags }, { ask, caller }) => {
    const [task, ...more] = positional;
    const group = flags["--group"];
    if (flags["--all"] ? task !== undefined : task === undefined || more.length > 0 || group !== undefined) throw new AxiError("continue takes one task's key or id, or --all", "VALIDATION_ERROR", [`${TASK_COMMAND} ${CONTINUE}`]);
    if (task === undefined) {
      const made = (await ask(TASK_METHODS.continueAll, { caller, ...(typeof group === "string" ? { group } : {}) }, { timeoutMs: START_MS, unanswered: `not every session was open again after ${START_MS / 1000} seconds: see \`${TASK_COMMAND} list --all\`` })) as ContinueAllAnswer;
      if (made.status === "refused") throw refusedWords(made);
      const { sentOn, left } = made;
      return { result: sentOn.length === 0 && left.length === 0 ? "No crewmate was cut off." : `Sent on: ${sentOn.join(", ") || "none"}.`, ...(left.length > 0 ? { left } : {}) };
    }
    const made = named<Exclude<ContinueAnswer, { status: "missing" | "several" }>>(task, (await ask(TASK_METHODS.continue, { task, caller }, { timeoutMs: START_MS, unanswered: `its session was not open again after ${START_MS / 1000} seconds: see \`${TASK_COMMAND} show ${task}\`` })) as ContinueAnswer);
    if (made.status === "sent-on") return { result: `The crewmate of ${made.key} goes on.${untold(made.waits)}` };
    throw refusedWords(made);
  }),
  direction: directionCommand(),
  settings: settingsCommand(),
  project: projectCommand(),
};

/** The words of a call that did nothing. */
function refusedWords(made: { status: "refused"; refusal: string } | { status: "newer" | "broken"; reason: string }): AxiError {
  return new AxiError(made.status === "refused" ? made.refusal : `Nothing was changed. The task's file cannot be read: ${made.reason}`, "REFUSED");
}

const TABLE = appToolTable(
  [
    {
      command: TASK_COMMAND,
      description: "File, start, change, link and close tasks, list and read them, send crewmates messages, pause them, send them on, or stop them, keep the standing directions, change settings the captain asked for, and prepare new projects.",
      verbs: [{ verb: "start", tool: START_CALL.name, does: "start a crewmate" }, ...GROUP_LEADER_VERBS],
    },
  ],
  true,
);

/** Answers one command line: what it prints and its exit code. */
export async function answerCrewCommand(argv: string[], deps: CommandDeps): Promise<Answer> {
  const { cwd, version } = deps;
  const built = [...GROUP_LEADER_VERBS.map(({ verb }) => verb), "start", ...Object.keys(OWN_COMMANDS)];
  const missing = seatVerbsOf(TASK_COMMAND).find((verb) => verb === argv[0] && !built.includes(verb));
  return answerLine<Connection>(TASK_COMMAND, deps, missing === undefined ? argv : [missing], (reach) => {
    const connection = async (): Promise<Connection> => {
      const reached = await reach();
      return {
        ...reached,
        call: async (_command, _op, input) => {
          const { tool, params } = input as { tool: string; params: Record<string, unknown> };
          return isGroupLeaderTool(tool) ? callGroupLeaderTool(reached, tool, params) : start(reached, params);
        },
      };
    };
    const ported = appToolAxi(TASK_COMMAND, [START_CALL, ...GROUP_LEADER_CALLS], version, connection, cwd, TABLE);
    return {
      ...ported,
      // An unbuilt verb answers without the backend.
      connect: missing === undefined ? connection : () => Promise.resolve({} as Connection),
      commands: { ...ported.commands, ...OWN_COMMANDS, ...(missing !== undefined ? { [missing]: notBuiltVerb<Connection>(TASK_COMMAND, missing) } : {}) },
      bare: "this project's tasks at work",
      home: async (reached) => ({
        ...(await atWork(reached)),
        help: [`Run \`${TASK_COMMAND} --help\` for its commands`],
      }),
    };
  });
}
