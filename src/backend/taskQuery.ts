// The `tasks` query as an agent reads it, one task by key or a list by filters: Infinitary's rows and pages of
// text, with the fields Crew has something behind.

import { shapeProblem } from "../cards/callShape.ts";
import type { TaskQueryRow } from "../process/local/core/tasks/taskQuery.ts";
import { PORTED_WORDS, renderTaskOverview, renderTasksFieldPage, renderTasksList } from "../process/ported/core/pi/taskTools.ts";
import { TASK_QUERY_DEFAULT_LIMIT, TASK_QUERY_MAX_LIMIT } from "../process/ported/core/tasks/taskQuery.ts";
import type { CrewmateAnswer, ReportEvent, TaskEvent, TaskRow } from "../tasks/api.ts";
import { TASKS_CALL } from "../tasks/crewmateCall.ts";
import { planIn } from "../tasks/plan.ts";
import type { TaskRecord } from "../tasks/record.ts";
import { BRIEF_FILE } from "./startCrewmate.ts";
import type { TaskFiles } from "./taskFiles.ts";
import { folderOfPath, type TaskIndex } from "./taskIndex.ts";
import { allTasks, isOpen, openWaits } from "./taskWaits.ts";

type QueryParams = { key?: string; field?: string; offset?: number; project?: string; status?: string; text?: string; limit?: number };

const time = (at: number): string => new Date(at).toISOString();
const ofProject = (row: TaskRow, project: string): boolean => row.projectId === project || row.key.startsWith(`${project.toUpperCase()}-`);
const isReport = (event: TaskEvent): event is ReportEvent => event.kind === "report";

/** A report with its asks whole, under the names the crewmate gave them by. */
function reportRow({ at, text, summary, file, declared }: ReportEvent): Record<string, unknown> {
  const { waitingOnCaptain, checkBack, waitsOn, stop, finished, needsFirstmate, result } = declared;
  return {
    at: time(at),
    ...(summary !== undefined ? { summary } : {}),
    text,
    ...(needsFirstmate !== undefined ? { needs_firstmate: needsFirstmate } : {}),
    ...(waitingOnCaptain ? { waiting_on_captain: waitingOnCaptain.reason } : {}),
    ...(checkBack ? { check_back: { minutes: checkBack.minutes, waiting_for: checkBack.waitingFor } } : {}),
    ...(waitsOn ? { waits_on: waitsOn } : {}),
    ...(stop ? { stop } : {}),
    ...(finished ? { finished } : {}),
    ...(result ? { result } : {}),
    file,
  };
}

/** Why the task waits, by its record and the last thing said on it. */
function waitingLine(waits: readonly TaskRecord[], history: readonly TaskEvent[]): string | undefined {
  if (waits.length > 0) return `waits on ${waits.map(({ key }) => key).join(", ")}`;
  const last = history.at(-1);
  if (!last || !isReport(last)) return undefined;
  const { waitingOnCaptain, stop, checkBack } = last.declared;
  if (waitingOnCaptain) return `waits on the captain: ${waitingOnCaptain.reason}`;
  if (stop) return `stopped until ${stop.until}`;
  return checkBack ? `looks again ${checkBack.minutes} minutes after its report: ${checkBack.waitingFor}` : undefined;
}

/** Answers one `tasks` call; `projectId` is where a key is looked for first. */
export function queryTasks({ files, index }: { files: TaskFiles; index: TaskIndex }, params: unknown, projectId: string | undefined): CrewmateAnswer {
  const problem = shapeProblem(TASKS_CALL.parameters, params);
  if (problem !== undefined) return { status: "invalid", message: `tasks refused: ${problem}` };
  const { key, field, offset, project, status, text, limit = TASK_QUERY_DEFAULT_LIMIT } = params as QueryParams;
  if (limit > TASK_QUERY_MAX_LIMIT) return { status: "invalid", message: `tasks refused: limit must be at most ${TASK_QUERY_MAX_LIMIT}` };
  const refused = (refusal: string): CrewmateAnswer => ({ status: "refused", refusal });
  const answered = (words: string): CrewmateAnswer => ({ status: "answered", text: words });

  const shortRow = (row: TaskRow): TaskQueryRow => {
    const file = { key: row.key, task_id: row.id, project: row.key.replace(/-\d+$/, "") };
    // A file nobody can read is a row too, with the reason for its title.
    if (row.status !== "ok") return { ...file, status: row.status, title: row.reason, updated_at: "" };
    const folder = folderOfPath(row.path);
    const read = row.state === "open" || row.state === "active" ? files.read(folder) : undefined;
    const waiting = read?.status === "ok" ? waitingLine(openWaits(files, index, read.task), files.history(folder)) : undefined;
    return { ...file, status: row.state, title: row.title, ...(waiting !== undefined ? { waiting } : {}), updated_at: time(row.updatedAt) };
  };

  const wholeRow = (row: TaskRow, task: TaskRecord): TaskQueryRow => {
    const folder = folderOfPath(row.path);
    const history = files.history(folder);
    const reports = history.filter(isReport);
    const last = reports.at(-1);
    const all = allTasks(files, index);
    const keysOf = (tasks: readonly TaskRecord[]): string[] => tasks.map((each) => each.key);
    const [waits, blocks, found] = [openWaits(files, index, task), all.filter((each) => isOpen(each) && each.waitsOn?.includes(task.id)), all.filter((each) => each.discoveredFrom === task.id)];
    const origin = all.find(({ id }) => id === task.discoveredFrom);
    const related = all.filter((each) => task.relatedTo?.includes(each.id) || each.relatedTo?.includes(task.id));
    const carrier = all.find(({ id }) => id === task.replacedBy);
    const plan = planIn(history);
    const brief = files.text(`${folder}/${BRIEF_FILE}`);
    return {
      ...shortRow(row),
      ...(task.shortTitle !== undefined ? { short_title: task.shortTitle } : {}),
      ...(task.ticket !== undefined ? { ticket: task.ticket } : {}),
      goal: task.intent.goal,
      ...(waits.length > 0 ? { blocked_by: keysOf(waits) } : {}),
      ...(blocks.length > 0 ? { blocks: keysOf(blocks) } : {}),
      ...(origin ? { discovered_from: [origin.key] } : {}),
      ...(related.length > 0 ? { related: keysOf(related) } : {}),
      ...(carrier ? { replaced_by: [carrier.key] } : {}),
      ...(found.length > 0 ? { follow_ups: `${found.filter(isOpen).length} open of ${found.length}: ${keysOf(found).join(", ")}` } : {}),
      ...(last ? { outcome: last.text, reports: reports.map(reportRow) } : {}),
      ...(last?.summary !== undefined ? { outcome_summary: last.summary } : {}),
      ...(last?.declared.result ? { result: last.declared.result } : {}),
      ...(plan ? { plan } : {}),
      ...(task.branch !== undefined ? { branch: task.branch } : {}),
      ...(task.resultSchema ? { result_schema: task.resultSchema } : {}),
      ...(brief !== undefined ? { brief } : {}),
      ...(field === "timeline" ? { timeline: history.map((event) => ({ ...event, at: time(event.at) })) } : {}),
    };
  };

  if (key !== undefined) {
    const near = projectId === undefined ? [] : index.named(key.trim(), projectId);
    const rows = near.length > 0 ? near : index.named(key.trim());
    if (rows.length > 1) return refused(`${rows.length} tasks are called ${key}: two computers gave the key at once. Name one by its id: ${rows.map(({ id }) => id).join(", ")}.`);
    if (offset !== undefined && field === undefined) return refused(PORTED_WORDS.offsetNeedsField());
    const [row] = rows;
    if (!row) return answered(renderTaskOverview({ rows: [], total: 0 }));
    const read = files.read(folderOfPath(row.path));
    const whole = read.status === "ok" ? wholeRow(row, read.task) : shortRow(row);
    return answered(field === undefined ? renderTaskOverview({ rows: [whole], total: 1 }) : renderTasksFieldPage(whole, field, offset ?? 1));
  }
  if (field !== undefined || offset !== undefined) return refused(PORTED_WORDS.fieldNeedsKey());

  const wanted = text?.trim().toLowerCase();
  const states = status === "live" ? ["open", "active"] : status === "closed" ? ["done", "dropped"] : status !== undefined ? [status] : undefined;
  const found = index.list({}).tasks.filter((row) => {
    if (project !== undefined && !ofProject(row, project.trim())) return false;
    if (row.status !== "ok") return wanted === undefined;
    return (!states || states.includes(row.state)) && (wanted === undefined || `${row.title}\n${row.goal}`.toLowerCase().includes(wanted));
  });
  return answered(renderTasksList({ rows: found.slice(0, limit).map(shortRow), total: found.length }));
}
