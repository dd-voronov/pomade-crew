// Crew's stand-in for the row of upstream `src/core/tasks/taskQuery.ts`: what the task query answers of a
// task, those of its fields Crew has something behind, under upstream's names.

type ClosingBody = { body?: string };

export type TaskQueryRow = {
  key: string;
  task_id: string;
  status: string;
  title: string;
  short_title?: string | null;
  project: string;
  ticket?: string;
  goal?: string;
  blocked_by?: string[];
  blocks?: string[];
  discovered_from?: string[];
  /** Follow-ups discovered from this task: "1 open of 3". */
  follow_ups?: string;
  /** Why it waits, in one line. */
  waiting?: string;
  hold?: string;
  closed_reason?: string;
  /** The latest report, whole, and its one sentence. */
  outcome?: string;
  outcome_summary?: string;
  reports?: Record<string, unknown>[];
  plan?: Record<string, unknown>[];
  brief?: string;
  branch?: string;
  result_schema?: Record<string, unknown>;
  result?: Record<string, unknown>;
  timeline?: Record<string, unknown>[];
  updated_at: string;
  /** Of a closed task's card; Crew keeps none on a task yet. */
  card?: string;
  resolution?: { offer?: ClosingBody };
};

/** What a list shows of a task. */
export type TaskListRow = Pick<TaskQueryRow, "key" | "status" | "title" | "waiting" | "hold" | "closed_reason">;

export function taskListRow({ key, status, title, waiting, hold, closed_reason }: TaskQueryRow): TaskListRow {
  return { key, status, title, ...(waiting ? { waiting } : {}), ...(hold ? { hold } : {}), ...(closed_reason ? { closed_reason } : {}) };
}
