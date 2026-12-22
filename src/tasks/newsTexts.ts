// The texts Crew types into agents about a task by itself: a crewmate's report for the agent that started it, a
// crewmate that has gone quiet, and Crew's own wake-ups of a crewmate. The body is Infinitary's wake; the first
// line is Crew's, since an agent may take a pasted text for one that came from elsewhere.

import { AGENT_PROMPT_MAX } from "pomade-kit/protocol";

import { withAppToolWords, withSeatWords } from "../process/ported/core/axi/appToolWords.ts";
import { deliverableFor } from "../process/ported/core/orchestrator/intentBrief.ts";
import { renderWake, type WakeFacts } from "../process/ported/core/orchestrator/wakes.ts";
import { PORTED_WORDS as OVERFLOW } from "../process/ported/core/overflow.ts";
import { deliveredAsk } from "../process/ported/core/tasks/reportEntry.ts";
import { ratingsLine } from "../directions/ratings.ts";
import type { Declared, ReportEvent } from "./api.ts";
import type { TaskRecord } from "./record.ts";
import { TASK_COMMAND } from "./taskCall.ts";

type Named = Pick<TaskRecord, "key" | "title">;
/** A follow-up filed since the last text, and whether the task waits on it. */
export type FiledFollowup = Named & { blocks: boolean };

export type ReportNews = {
  task: Named;
  report: ReportEvent;
  /** Its readable copy, absolute. */
  file: string;
  filed: readonly FiledFollowup[];
  /** The tasks it waits on that nobody has started. */
  unstarted: readonly Named[];
  /** The tasks at work that wait on it. */
  held: readonly Named[];
  /** An open card of the crewmate's, when it has one. */
  card: boolean;
  /** The crewmate's turn goes on. */
  midTurn: boolean;
};

/** The longest report a text holds whole; upstream's `MESSAGE_EXCERPT_LIMIT`. */
const EXCERPT_MAX = 10_000;
/** Room for the note on what was cut, beside the file's path. */
const CUT_NOTE = 200;

const wake = (facts: WakeFacts): string => withAppToolWords("commands", () => renderWake({ facts }));
const named = ({ key, title }: Named): Named => ({ key, title });
const cut = (words: string, field: string, key: string): string => withAppToolWords("commands", () => deliveredAsk(words, field, key).delivered);

export const starterLine = (key: string): string => `This is Crew's news of task ${key}. You started its crewmate, so you are its first mate.`;
export const crewmateLine = (key: string): string => `This is Crew's message on your task ${key}.`;

function stopLine(stop: NonNullable<Declared["stop"]>, key: string): string {
  return `The crewmate stopped its work and does nothing until it gets a message (\`${TASK_COMMAND} send ${key} "..."\`). Why: ${cut(stop.why, "stop why", key)} What starts it again: ${cut(stop.until, "stop until", key)} Who ends the wait: ${stop.owner}.`;
}

/** What the agent that started a crewmate reads of its report; `result` is left to the file when it does not fit. */
export function reportNewsText(news: ReportNews): string {
  const { task, report, file, filed, unstarted, held, card, midTurn } = news;
  const { declared, text } = report;
  const { needsFirstmate, waitingOnCaptain, finished, result, stop, risk } = declared;
  const render = (excerpt: string, withResult: boolean): string =>
    [
      [
        starterLine(task.key),
        ...(stop ? [stopLine(stop, task.key)] : []),
        ...(risk ? [`It rated its change: ${ratingsLine(risk)}.`] : []),
        ...(held.length > 0 ? [`In Crew \`steer_crewmate\` is \`${TASK_COMMAND} send\`, \`settle_task\` is \`${TASK_COMMAND} settle\` and \`link_tasks\` is \`${TASK_COMMAND} link\`.`] : []),
        ...(result && !withResult ? [`Its result is too long for this text; it is in ${file}.`] : []),
      ].join("\n"),
      wake({
        kind: "report",
        task: { id: task.key, title: task.title },
        crewmate: "The crewmate",
        excerpt,
        filed: filed.map(({ key, title, blocks }) => ({ key, title, blocks })),
        cards: [],
        ...(unstarted.length > 0 ? { waits: unstarted.map((wait) => ({ ...named(wait), state: "not-started" as const })) } : {}),
        ...(held.length > 0 ? { waiting: held.map((waiter) => ({ ...named(waiter), id: waiter.key })) } : {}),
        ...(waitingOnCaptain && !card ? { captainWait: cut(waitingOnCaptain.reason, "waiting_on_captain reason", task.key) } : {}),
        ...(finished ? { finished } : {}),
        ...(finished && card ? { answerUp: "card" as const } : {}),
        ...(needsFirstmate !== undefined ? { needsFirstmate: cut(needsFirstmate, "needs_firstmate", task.key) } : {}),
        ...(midTurn ? { midTurn } : {}),
        ...(result && withResult ? { result } : {}),
      }),
    ].join("\n\n");
  for (const withResult of [true, false]) {
    const whole = render(text, withResult);
    if (text.length <= EXCERPT_MAX && whole.length <= AGENT_PROMPT_MAX) return whole;
    const limit = Math.min(EXCERPT_MAX, AGENT_PROMPT_MAX - (whole.length - text.length) - file.length - CUT_NOTE);
    // A report cut to almost nothing says less than a result left out.
    if (limit >= Math.min(1000, text.length)) return render(OVERFLOW.truncatedText({ keep: "head", omitted: text.length - limit, file, text, limit }), withResult);
  }
  return `${starterLine(task.key)}\n\nThe crewmate reported on task ${task.key}, and the report with what it declares is too long for one message. Read it whole: ${file}`;
}

/** The crewmate's tab, when it holds no agent at work: said in the first line, since Infinitary's words are on one that sits idle. */
export type Gone = "closed" | "exited";

/** What the agent that started a crewmate reads when it has been quiet: `nudged` when Crew asked it first. */
export function stallText(task: Named, { idleMs, nudged, last, gone }: { idleMs: number; nudged: boolean; last: string | undefined; gone: Gone | undefined }): string {
  const state = gone === "closed" ? " Its session is open in no tab." : gone === "exited" ? " Its agent is not running." : "";
  return `${starterLine(task.key)}${state}\n\n${wake({
    kind: "idle-stall",
    task: { id: task.key, title: task.title },
    key: task.key,
    crewmate: "The crewmate",
    idleMs,
    thread: false,
    nudged,
    wakes: 1,
    ...(last !== undefined ? { last: { kind: "report" as const, excerpt: last } } : {}),
  })}`;
}

/** What the agent that had a task start by itself reads when it did not. */
export const notStartedText = ({ key, title }: Named, reason: string): string =>
  `This is Crew's news of task ${key}. You had it start by itself, so you are its first mate.\n\n${withSeatWords(() => true, () => renderWake({ facts: { kind: "queued-start-failed", task: { id: key, title }, error: reason, asked: true, open: true } }))}`;

/** Asks a crewmate that ended its turn with no report for one. */
export function nudgeText({ key, intent }: Pick<TaskRecord, "key" | "intent">): string {
  const answer = deliverableFor(intent, undefined) === "answer";
  return `${crewmateLine(key)}\n\n${wake({ kind: "idle-nudge", thread: false, ...(answer ? { answer } : {}) })}`;
}

/** Wakes a crewmate at the time its report's `check_back` named. */
export const checkBackText = ({ key }: Pick<TaskRecord, "key">, waitingFor: string): string =>
  `${crewmateLine(key)}\n\n${wake({ kind: "timed-wait-over", reason: cut(waitingFor, "check_back waiting_for", key) })}`;
