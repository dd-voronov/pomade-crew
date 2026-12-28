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

/** Whose amount a task's cost is held to: a team lead's, for it and its whole crew, or one crewmate's task. */
export type CostOwner = "lead" | "task";

/** The tasks whose cost answers one follows, nearest first, and whose amount it has without any. */
export type CostLine = { ids: string[]; owner: CostOwner };

/** What a cost's owner is read from: the task above, whether this one leads a crew, and what else it is. */
export type CostStanding = {
  above: string | null;
  lead: number;
  /** For its superior's own work alone: a program, a part of one, or a review by the host. */
  helps: "program" | "part" | "review" | null;
};

/** `CostStanding`, as columns of a query that reads the task as `t`. */
// i18n-exempt: SQL, never shown to a person
export const COST_STANDING = `${STANDS_UNDER} AS above,
  EXISTS (SELECT 1 FROM task_contracts WHERE task_id = t.id
    AND json_extract(value_json, '$.role') = 'lead') AS lead,
  COALESCE(
    (SELECT CASE 'object' WHEN json_type(value_json, '$.program') THEN 'program'
       WHEN json_type(value_json, '$.program_part') THEN 'part' END
     FROM task_programs WHERE task_id = t.id),
    (SELECT 'review' FROM task_routing_requests WHERE task_id = t.id
       AND json_extract(value_json, '$.kind_source') LIKE 'host:%')) AS helps`;

/**
 * A team lead's amount is that of its crew as a whole, so the line of a
 * crewmate's task ends below its lead. What a lead starts for its own work,
 * a program with its parts or a review, has no amount apart from the lead's.
 */
export function costLineBy(
  standing: (id: string) => CostStanding | undefined,
  taskId: string,
): CostLine {
  const ids: string[] = [];
  let owner: CostOwner = "task";
  let isOwnWork = true;
  for (let id: string | null = taskId; id && !ids.includes(id); ) {
    const at = standing(id);
    if (at?.lead && !isOwnWork) break;
    if (at?.lead) owner = "lead";
    ids.push(id);
    if (!at?.helps && owner === "task") isOwnWork = false;
    id = at?.above ?? null;
  }
  return { ids, owner };
}

/** The line of one task, read from its record. */
export function costLine(db: AppDatabase, taskId: string): CostLine {
  return costLineBy(
    (id) =>
      prepared(db, `SELECT ${COST_STANDING} FROM tasks t WHERE t.id = ?`).get(id) as
        | CostStanding
        | undefined,
    taskId,
  );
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
