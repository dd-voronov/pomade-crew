// What a crewmate's calls of `pomade-crew-task` do: a report, a progress note and a follow-up, each on the task
// of the crewmate that calls. The checks and their order are Infinitary's (upstream
// `src/core/orchestrator/reportIntake.ts`), and so are the words, but for the few that name what Crew does
// otherwise. Everything is checked before anything is written, so a refused call changes nothing.

import { randomBytes } from "node:crypto";

import type { AgentTabInfo } from "pomade-kit/protocol";

import type { Caller } from "../cards/api.ts";
import { shapeProblem } from "../cards/callShape.ts";
import { withAppToolWords } from "../process/ported/core/axi/appToolWords.ts";
import { renderFollowupBrief } from "../process/ported/core/orchestrator/intentBrief.ts";
import { checkBackReceipt } from "../process/ported/core/orchestrator/jobWakes.ts";
import { PORTED_WORDS as INTAKE, unknownWaitRefusal, wholeAsksReceipt } from "../process/ported/core/orchestrator/reportIntake.ts";
import { implausibleReport } from "../process/ported/core/orchestrator/reportPlausibility.ts";
import { normalizeTestPath, PORTED_WORDS as FILINGS } from "../process/ported/core/tasks/crewFilings.ts";
import { DELIVERED_ASK_LIMIT, type WholeAsks } from "../process/ported/core/tasks/reportEntry.ts";
import { resultRefusal } from "../process/ported/core/tasks/taskResult.ts";
import { waitCycleWords } from "../process/ported/core/tasks/waitCycles.ts";
import { savedShortTitle, shortTitleRefusal, taskTitleRefusal } from "../process/ported/shared/taskTitle.ts";
import type { Ratings } from "../directions/ratings.ts";
import { RISK_WHY_MAX } from "../process/ported/shared/risk.ts";
import { cutText } from "../process/ported/shared/textCut.ts";
import type { CrewmateAnswer, Declared, ReportEvent } from "../tasks/api.ts";
import { CREWMATE_COMMAND, FOLLOWUP_CALL, PROGRESS_CALL, REPORT_CALL } from "../tasks/crewmateCall.ts";
import { planCounts, readPlan } from "../tasks/plan.ts";
import { TASK_FILE, TASK_FORMAT, taskFolderOf, type TaskRecord, type TaskRigor } from "../tasks/record.ts";
import type { CrewmateCards, OpenCard } from "./crewmateCards.ts";
import type { CrewmateTurns } from "./crewmateTurns.ts";
import { type OwnTask, taskOfCaller } from "./ownTasks.ts";
import { BRIEF_FILE, type Starts } from "./startCrewmate.ts";
import type { TaskFiles } from "./taskFiles.ts";
import { folderOfPath, type TaskIndex } from "./taskIndex.ts";
import { nextKey } from "./taskKeys.ts";
import { allTasks, isOpen, waitCircle } from "./taskWaits.ts";

export type CrewmateCalls = Record<"report" | "progress" | "followup", (caller: Caller, params: unknown, tabs: readonly AgentTabInfo[]) => CrewmateAnswer | Promise<CrewmateAnswer>>;

export type CrewmateCallsOptions = {
  files: TaskFiles;
  index: TaskIndex;
  cards: CrewmateCards;
  turns: Pick<CrewmateTurns, "reported" | "filed">;
  starts: Pick<Starts, "taskFolders">;
  /** The rigor of the project of a task, for work that is filed with none named. */
  rigorOf: (task: TaskRecord) => TaskRigor;
  /** The commit the branch of a task is at; undefined when it has none. With no answer the report stands, and names none. */
  headOf: (task: TaskRecord) => Promise<string | undefined>;
  now?: () => number;
};

/** The longest line of a progress note; upstream's cut in `noteProgress`. */
const PROGRESS_MAX = 500;

/** Why a call records nothing, in words for the agent that made it. */
class Refused extends Error {}
const refuse = (words: string): never => {
  throw new Refused(words);
};

type ReportParams = {
  text: string;
  summary?: string;
  waiting_on_captain?: { reason: string; card_id?: string };
  check_back?: { minutes: number; waiting_for: string };
  waits_on?: string[];
  stop?: { why: string; until: string; owner: string };
  finished?: boolean;
  needs_firstmate?: string;
  result?: Record<string, unknown>;
  risk?: Ratings;
};
type FollowupParams = { title: string; short_title?: string; goal: string; why: string; blocks_me?: boolean; test_failure?: boolean; test_path?: string };

const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

export function crewmateCalls({ files, index, cards, turns, starts, rigorOf, headOf, now = Date.now }: CrewmateCallsOptions): CrewmateCalls {
  const ownTask = (caller: Caller, tabs: readonly AgentTabInfo[]): OwnTask => {
    const own = taskOfCaller(files, index, caller, tabs);
    if (!own) return refuse(`Nothing was recorded. This terminal's agent is no task's crewmate, and \`${CREWMATE_COMMAND}\` records what a crewmate says of its own task.`);
    if ("broken" in own) return refuse(`Nothing was recorded. The file of task ${own.broken} cannot be read.`);
    if (own.task.status !== "active") return refuse(`Nothing was recorded. Your task ${own.task.key} is ${own.task.status}.`);
    return own;
  };

  const put = (task: TaskRecord): void => {
    files.put(task);
    index.follow(`${taskFolderOf(task)}/${TASK_FILE}`);
  };

  /** The open card a wait names; undefined for one that has closed while no other is open. */
  const waitCard = (task: TaskRecord, named: string, open: readonly OpenCard[]): string | undefined => {
    const found = cards.named(task, named, open);
    if (found) return found.id;
    if (open.length === 0 && cards.closed(task, named)) return undefined;
    const ids = open.map(({ id }) => id);
    return refuse(INTAKE.waitCardNotOpen({ open: ids, named, ids: ids.map((id) => `"${id}"`).join(", ") }));
  };

  const waitsNamed = (task: TaskRecord, { waits_on, finished }: ReportParams): TaskRecord[] => {
    const refs = (waits_on ?? []).map((ref) => ref.trim()).filter(Boolean);
    if (refs.length > 0 && finished) refuse(INTAKE.waitsOnFinished());
    const named = new Map<string, TaskRecord>();
    for (const ref of refs) {
      const near = index.named(ref, task.projectId);
      const rows = near.length > 0 ? near : index.named(ref);
      if (rows.length > 1) refuse(`Report refused: waits_on names ${ref}, and ${rows.length} tasks have that key. Name one by its id: ${rows.map(({ id }) => id).join(", ")}.`);
      const [row] = rows;
      const read = row && files.read(folderOfPath(row.path));
      if (read?.status !== "ok") return refuse(unknownWaitRefusal(ref));
      const { task: record } = read;
      if (record.id === task.id) refuse(INTAKE.waitsOnOwnTask({ ref }));
      if (!isOpen(record)) refuse(INTAKE.waitsOnClosed({ record }));
      named.set(record.id, record);
    }
    return [...named.values()];
  };

  const refuseCircle = (task: TaskRecord, waits: readonly TaskRecord[]): void => {
    for (const wait of waits) {
      const circle = waitCircle(files, index, task, wait);
      if (!circle) continue;
      const known = new Map(circle.map((each) => [each.id, each]));
      const message = waitCycleWords({ get: (id) => known.get(id) as never }, circle.map(({ id }) => id));
      refuse(INTAKE.waitsOnGraphRefused({ caught: { message } }));
    }
  };

  const checkResult = (task: TaskRecord, { result, waiting_on_captain, needs_firstmate, check_back }: ReportParams): void => {
    if (!task.resultSchema) return;
    if (result === undefined) {
      if (!waiting_on_captain && !needs_firstmate?.trim() && !check_back) refuse(INTAKE.resultMissing());
      return;
    }
    const refusal = resultRefusal(task.resultSchema, result);
    if (refusal !== undefined) refuse(INTAKE.resultRefused({ refusal }));
  };

  /** What the report declares, checked, in the order Infinitary checks it. */
  const declaredIn = (task: TaskRecord, params: ReportParams, open: readonly OpenCard[]): { declared: Declared; waits: TaskRecord[] } => {
    const { waiting_on_captain: wait, check_back: back, stop, finished, needs_firstmate: needs, result, risk } = params;
    if (wait && finished) refuse(INTAKE.reportWaitAndFinished());
    if (back && (wait || finished)) refuse(INTAKE.reportCheckBackBeside());
    if (risk && !finished) refuse("Report refused: risk rates finished work, so it goes with finished. Nothing was recorded.");
    const long = Object.entries(risk ?? {}).find(([, { why }]) => oneLine(why) === "" || oneLine(why).length > RISK_WHY_MAX);
    if (long) refuse(`Report refused: the why of ${long[0]} in risk is one line of 1 to ${RISK_WHY_MAX} characters. Nothing was recorded.`);
    const needsFirstmate = needs === undefined ? undefined : oneLine(needs);
    if (needsFirstmate === "") refuse(INTAKE.reportRelayNeedsReason());
    checkResult(task, params);
    if (back && back.minutes <= 0) refuse(INTAKE.checkBackMinutesRefusal());
    const waitingFor = oneLine(back?.waiting_for ?? "");
    if (back && waitingFor === "") refuse(INTAKE.checkBackWaitingForRefusal());
    const waits = waitsNamed(task, params);
    const stopped = stop && { why: oneLine(stop.why), until: oneLine(stop.until), owner: stop.owner };
    if (stopped) {
      if (stopped.why === "" || stopped.until === "") refuse(INTAKE.stopNeedsWhyUntil());
      if (finished || wait || back) refuse(INTAKE.stopBeside());
      if (stopped.owner === "task" && waits.length === 0) refuse(INTAKE.stopOwnerTaskNeedsWaitsOn());
    }
    const reason = oneLine(wait?.reason ?? "");
    if (wait && reason === "") refuse(INTAKE.reportWaitNeedsReason());
    const named = wait?.card_id?.trim();
    const cardId = named ? waitCard(task, named, open) : undefined;
    refuseCircle(task, waits);
    return {
      waits,
      declared: {
        ...(wait ? { waitingOnCaptain: { reason, ...(cardId !== undefined ? { cardId } : {}) } } : {}),
        ...(back ? { checkBack: { minutes: back.minutes, waitingFor } } : {}),
        ...(waits.length > 0 ? { waitsOn: waits.map(({ id }) => id) } : {}),
        ...(stopped ? { stop: stopped } : {}),
        ...(finished ? { finished } : {}),
        ...(needsFirstmate !== undefined ? { needsFirstmate } : {}),
        ...(result ? { result } : {}),
        ...(risk && Object.keys(risk).length > 0 ? { risk } : {}),
      },
    };
  };

  /** What the crewmate reads back of its report. */
  const receiptOf = (task: TaskRecord, params: ReportParams, declared: Declared, facts: { waits: TaskRecord[]; linked: string[]; open: readonly OpenCard[]; told: "told" | "already" | "held" }): string => {
    const { waitingOnCaptain, checkBack, stop, finished, needsFirstmate } = declared;
    const { waits, linked, open, told } = facts;
    const long = (words: string | undefined): string | undefined => (words !== undefined && words.length > DELIVERED_ASK_LIMIT ? words : undefined);
    const [needsLong, reasonLong, waitingLong] = [long(needsFirstmate), long(waitingOnCaptain?.reason), long(checkBack?.waitingFor)];
    const whole: WholeAsks = { ...(needsLong ? { needsFirstmate: needsLong } : {}), ...(reasonLong ? { waitReason: reasonLong } : {}), ...(waitingLong ? { waitingFor: waitingLong } : {}) };
    const receipt = INTAKE.reportReceiptStart();
    const cut = wholeAsksReceipt(whole, task.key);
    if (cut !== undefined) receipt.push(cut);
    if (waitingOnCaptain) {
      receipt.push(INTAKE.reportWaitsOnCaptain());
      const named = params.waiting_on_captain?.card_id?.trim();
      if (named && waitingOnCaptain.cardId === undefined) receipt.push(INTAKE.reportWaitCardClosed({ named }));
      if (open.length === 0) receipt.push(INTAKE.reportNoCardUp());
    }
    if (waits.length > 0) {
      receipt.push(
        INTAKE.waitsOnRecorded({ linked, waiter: INTAKE.waitsOnWaiter({ builder: undefined }), names: waits.map(({ key }) => key), closes: INTAKE.waitsOnCloses({ stop }) }),
      );
    }
    // Infinitary's receipt moves the task to a backlog, which Crew does not have.
    if (stop) receipt.push("Your stop is on your task's record. The first mate hears it when this turn ends, and you do nothing on this task until you are sent a message.");
    if (checkBack) receipt.push(checkBackReceipt(checkBack.minutes, false));
    if (needsFirstmate !== undefined) receipt.push(told === "told" ? INTAKE.relayWakesNow() : told === "already" ? INTAKE.relayAlreadyWoken() : "This task is paused, so the first mate hears of it once the task goes on.");
    else if (finished) receipt.push(open.length > 0 ? INTAKE.finishedCardStillOpen({ reviewers: false, decision: open.some(({ decides }) => decides) }) : INTAKE.finishedClosesTask());
    else if (!waitingOnCaptain && !stop) receipt.push(INTAKE.reportGoesOnRecord());
    return receipt.join(" ");
  };

  const report = ({ folder, task }: OwnTask, params: ReportParams, head: string | undefined): string => {
    const text = params.text.trim();
    if (text === "") refuse(INTAKE.reportTextRequired());
    const implausible = implausibleReport(text);
    if (implausible !== undefined) refuse(INTAKE.reportImplausibleRefused({ implausible }));
    const open = cards.open(task);
    const { declared, waits } = declaredIn(task, params, open);

    const at = now();
    const summary = oneLine(params.summary ?? "");
    const number = files.history(folder).filter(({ kind }) => kind === "report").length + 1;
    const event: ReportEvent = { at, kind: "report", text, ...(summary !== "" ? { summary } : {}), file: `report-${number}.md`, ...(head !== undefined ? { head } : {}), declared };
    files.putText(folder, event.file, reportFile(task, number, event));
    files.addEvent(folder, event);
    const linked = waits.map(({ id }) => id).filter((id) => !task.waitsOn?.includes(id));
    put({ ...task, ...(linked.length > 0 ? { waitsOn: [...(task.waitsOn ?? []), ...linked] } : {}), updatedAt: at });
    const told = turns.reported(folder, event);
    return receiptOf(task, params, declared, { waits, linked, open, told });
  };

  const progress = ({ folder, task }: OwnTask, params: { text: string; plan?: unknown }): string => {
    const text = oneLine(params.text);
    if (text === "") refuse(INTAKE.progressTextRequired());
    const plan = params.plan === undefined ? undefined : readPlan(params.plan);
    if (plan && "refusal" in plan) return refuse(plan.refusal);
    const at = now();
    files.addEvent(folder, { at, kind: "progress", text: cutText(text, PROGRESS_MAX), ...(plan ? { plan: plan.items } : {}) });
    put({ ...task, updatedAt: at });
    return plan ? INTAKE.progressNotedWithPlan(planCounts(plan.items)) : INTAKE.progressNoted();
  };

  const followup = ({ folder, task: origin }: OwnTask, params: FollowupParams): string => {
    const [title, goal, why] = [params.title.trim(), params.goal.trim(), params.why.trim()];
    if (title === "") refuse(INTAKE.followupTitleRequired());
    const titleRefused = taskTitleRefusal(title);
    if (titleRefused !== undefined) refuse(INTAKE.followupTitleRefused({ titleRefused }));
    const shortTitle = savedShortTitle(params.short_title);
    const shortRefused = shortTitle !== undefined ? shortTitleRefusal(shortTitle) : undefined;
    if (shortRefused !== undefined) refuse(INTAKE.followupShortTitleRefused({ shortRefused }));
    if (goal === "") refuse(INTAKE.followupGoalRequired());
    if (why === "") refuse(INTAKE.followupWhyRequired());
    const testPath = params.test_path === undefined ? undefined : normalizeTestPath(params.test_path);
    if (params.test_failure && testPath === undefined) refuse(FILINGS.testPathNeeded());
    const filedBefore =
      testPath === undefined ? undefined : allTasks(files, index).find((task) => task.projectId === origin.projectId && task.testPath === testPath && isOpen(task));
    if (filedBefore) return INTAKE.followupAlreadyFiled({ filed: { record: filedBefore }, input: { testPath: params.test_path ?? "" } });

    const at = now();
    const blocks = params.blocks_me === true;
    const record: TaskRecord = {
      format: TASK_FORMAT,
      id: randomBytes(4).toString("hex"),
      // The origin is a task of the project, so the project's letters are known.
      ...nextKey(starts.taskFolders(), { id: origin.projectId, name: origin.key }),
      projectId: origin.projectId,
      title,
      ...(shortTitle !== undefined ? { shortTitle } : {}),
      intent: { goal, userWords: "" },
      rigor: rigorOf(origin),
      delivery: origin.delivery,
      status: "open",
      ...(origin.repoDir !== undefined ? { repoDir: origin.repoDir } : {}),
      discoveredFrom: origin.id,
      ...(testPath !== undefined ? { testPath } : {}),
      createdAt: at,
      updatedAt: at,
    };
    const { key } = record;
    const filed = taskFolderOf(record);
    files.putText(
      filed,
      BRIEF_FILE,
      renderFollowupBrief({ goal, why, filedBy: "a crewmate", originTitle: origin.title, originKey: origin.key }, origin.inFolder ? undefined : origin.delivery),
    );
    put(record);
    files.addEvent(filed, { at, kind: "filed", origin: origin.key, why });
    files.addEvent(folder, { at, kind: "followup", key, title, blocks });
    put({ ...origin, ...(blocks ? { waitsOn: [...(origin.waitsOn ?? []), record.id] } : {}), updatedAt: at });
    turns.filed(folder, { key, title, blocks });
    return INTAKE.followupFiledReceipt({ record, title, input: { blocksMe: blocks } });
  };

  /** A call checked for its shape, then answered in the words of an agent whose tools are commands. */
  const answering =
    <Params>(verb: string, call: { parameters: typeof REPORT_CALL.parameters }, answer: (own: OwnTask, params: Params) => string, loose?: string) =>
    (caller: Caller, params: unknown, tabs: readonly AgentTabInfo[]): CrewmateAnswer => {
      // The field `loose` has a refusal of its own.
      const checked = loose !== undefined && typeof params === "object" && params !== null ? Object.fromEntries(Object.entries(params).filter(([name]) => name !== loose)) : params;
      const problem = shapeProblem(call.parameters, checked);
      if (problem !== undefined) return { status: "invalid", message: `${verb} refused: ${problem}` };
      try {
        return { status: "answered", text: withAppToolWords("commands", () => answer(ownTask(caller, tabs), params as Params)) };
      } catch (error) {
        if (error instanceof Refused) return { status: "refused", refusal: error.message };
        throw error;
      }
    };

  return {
    // The commit it speaks of is read first: from there on nothing waits, so a refused report leaves nothing.
    async report(caller, params, tabs) {
      const own = taskOfCaller(files, index, caller, tabs);
      const isFinished = (params as Partial<ReportParams> | null)?.finished === true;
      const head = isFinished && own && "task" in own ? await headOf(own.task).catch(() => undefined) : undefined;
      return answering("report", REPORT_CALL, (now: OwnTask, given: ReportParams) => report(now, given, head))(caller, params, tabs);
    },
    progress: answering("progress", PROGRESS_CALL, progress, "plan"),
    followup: answering("followup", FOLLOWUP_CALL, followup),
  };
}

/** The readable copy of a report: its words, then what it declares. */
function reportFile({ key, title }: TaskRecord, number: number, { at, text, summary, declared }: ReportEvent): string {
  const facts = Object.keys(declared).length > 0 ? ["## Declared", `\`\`\`json\n${JSON.stringify(declared, null, 2)}\n\`\`\``] : [];
  return `${[`# Report ${number} on ${key}, "${title}"`, new Date(at).toISOString(), ...(summary !== undefined ? [summary] : []), text, ...facts].join("\n\n")}\n`;
}
