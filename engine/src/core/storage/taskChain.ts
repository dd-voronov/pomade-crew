import type { AppDatabase } from "./db";
import { prepared } from "./statements";

/**
 * Who stands above a task, for a query that reads it as `t`: the crewmate's
 * task that started it for a program, else its parent. A follow-up a
 * crewmate files is found on its task by the same link and stands under
 * nobody. What a task costs, whom it reports to and whom a stop reaches all
 * follow this one step.
 */
// i18n-exempt: SQL, never shown to a person
export const STANDS_UNDER = `COALESCE(
  (SELECT link.to_id FROM task_links link JOIN task_programs p ON p.task_id = link.from_id
   WHERE link.from_id = t.id AND link.type = 'discovered-from' AND link.actor = 'crewmate'
     AND json_type(p.value_json, '$.program') = 'object'),
  t.parent_id)`;

/** The task this one stands under: the one that started it for a program, else its parent. */
export function taskAbove(db: AppDatabase, taskId: string): string | undefined {
  const row = prepared(db, `SELECT ${STANDS_UNDER} AS above FROM tasks t WHERE t.id = ?`).get(
    taskId,
  ) as { above: string | null } | undefined;
  return row?.above ?? undefined;
}

/** The tasks that stand under this one directly: its parts and the programs it started. */
export function tasksBelow(db: AppDatabase, taskId: string): string[] {
  const rows = prepared(
    db,
    `SELECT t.id FROM tasks t WHERE t.parent_id = @id AND ${STANDS_UNDER} = @id
     UNION SELECT t.id FROM tasks t WHERE t.id IN (
       SELECT from_id FROM task_links WHERE to_id = @id AND type = 'discovered-from'
     ) AND ${STANDS_UNDER} = @id`,
  ).all({ id: taskId }) as { id: string }[];
  return rows.map((row) => row.id);
}
