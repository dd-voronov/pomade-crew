import type { Core } from "@core/index";
import { type CostLimitScope, followedLimit } from "@core/storage/costLimitStore";
import type { AppDatabase } from "@core/storage/db";
import { prepared } from "@core/storage/statements";
import {
  COST_STANDING,
  type CostStanding,
  costLineBy,
  STANDS_UNDER,
} from "@core/storage/taskChain";
import { type CostLimit, costLimitSchema, limitUsd } from "@shared/costLimit";
import { OWNER_TESTED_OP } from "@shared/hostOps";
import { planCounts, planOf } from "@shared/taskPlan";
import { BOARD_RECENT_MS } from "@shared/tasks";
import type { EngineCrewFacts, EngineTask } from "../../../src/engine/contract";

/**
 * What was read is given again for this long while nothing was written: a
 * session's last words and the host's limits are no rows.
 */
const HOLDS_MS = 1000;

type Row = CostStanding & {
  id: string;
  key: string;
  title: string;
  kind: string;
  status: EngineTask["status"];
  repo: string | null;
  createdAt: number;
  startedAt: number | null;
  usd: number;
  specialist: string | null;
  /** The newest note of its progress that has a plan. */
  noteKind: string | null;
  noteAt: number | null;
  noteData: string | null;
};

const isClosed = ({ status }: Row): boolean => status === "done" || status === "dropped";

/**
 * Every task that is not closed or closed after `since`, `also` whenever it
 * closed, all that stands above these and all that ever stood under any of
 * them, in one read.
 */
function rowsOf(db: AppDatabase, also: string | undefined, since: number): Row[] {
  return prepared(
    db,
    `WITH RECURSIVE up(id) AS (
       SELECT id FROM tasks WHERE status IN ('open', 'active') OR id = @also
         OR (status IN ('done', 'dropped') AND closed_at >= @since)
       UNION SELECT ${STANDS_UNDER} FROM up JOIN tasks t ON t.id = up.id
     ), family(id) AS (
       SELECT id FROM up
       UNION SELECT t.id FROM family JOIN tasks t ON t.id IN (
         SELECT id FROM tasks WHERE parent_id = family.id
         UNION SELECT from_id FROM task_links WHERE to_id = family.id AND type = 'discovered-from'
       ) AND ${STANDS_UNDER} = family.id
     ), note(task, event) AS (
       SELECT id, (SELECT e.id FROM task_events e
         WHERE e.task_id = family.id AND e.kind IN ('progress', 'compacted')
           AND json_type(e.data_json, '$.plan') = 'array'
         ORDER BY e.at DESC, e.id DESC LIMIT 1)
       FROM family
     )
     SELECT t.id, t.key, t.title, t.kind, t.status, t.repo_id AS repo, t.created_at AS createdAt,
            t.started_at AS startedAt, ${COST_STANDING},
            (SELECT COALESCE(SUM(CASE WHEN cost > 0 THEN cost END), 0)
             FROM usage_events WHERE task_id = t.id) AS usd,
            (SELECT json_extract(value_json, '$.specialist') FROM task_contracts
             WHERE task_id = t.id) AS specialist,
            e.kind AS noteKind, e.at AS noteAt, e.data_json AS noteData
     FROM note JOIN tasks t ON t.id = note.task LEFT JOIN task_events e ON e.id = note.event
     ORDER BY COALESCE(t.started_at, t.created_at), t.created_at, t.id`,
  ).all({ also: also ?? null, since }) as Row[];
}

function planIn({ noteKind, noteAt, noteData }: Row): EngineCrewFacts["plan"] {
  if (noteKind === null || noteAt === null || noteData === null) return undefined;
  const plan = planOf([{ kind: noteKind, at: noteAt, data: JSON.parse(noteData) }]);
  if (!plan) return undefined;
  const { done, total, current } = planCounts(plan.items);
  return { done, of: total, ...(current ? { now: current.short } : {}) };
}

/** The answers the captain gave for these tasks and their projects. */
function answersFor(
  db: AppDatabase,
  owners: Readonly<Record<CostLimitScope, readonly string[]>>,
): (scope: CostLimitScope, id: string) => CostLimit | undefined {
  const rows = prepared(
    db,
    `SELECT scope, owner_id AS id, limit_json AS value FROM cost_limits
     WHERE scope = 'task' AND owner_id IN (SELECT value FROM json_each(@task))
     UNION ALL SELECT scope, owner_id, limit_json FROM cost_limits
     WHERE scope = 'project' AND owner_id IN (SELECT value FROM json_each(@project))`,
  ).all({ task: JSON.stringify(owners.task), project: JSON.stringify(owners.project) });
  const kept = new Map<string, CostLimit>();
  for (const { scope, id, value } of rows as { scope: string; id: string; value: string }[]) {
    const limit = costLimitSchema.safeParse(JSON.parse(value));
    if (limit.success) kept.set(`${scope} ${id}`, limit.data);
  }
  return (scope, id) => kept.get(`${scope} ${id}`);
}

function readAll(
  { recordDatabase: db, tasks, taskProtocol, settings }: Services,
  also: string | undefined,
  since: number,
): Map<string, EngineCrewFacts> {
  const rows = new Map(rowsOf(db, also, since).map((row) => [row.id, row]));
  const ids = [...rows.keys()];
  const project = [...new Set([...rows.values()].flatMap(({ repo }) => repo ?? []))];
  const answerOf = answersFor(db, { task: ids, project });
  const holds = new Set(
    prepared(db, "SELECT task_id FROM cost_holds WHERE task_id IN (SELECT value FROM json_each(?))")
      .pluck()
      .all(JSON.stringify(ids)) as string[],
  );
  // A card the captain wrote under is its lead's to answer, and nothing to test meanwhile.
  const tested = new Set(
    prepared(
      db,
      `SELECT c.task_id FROM cards c, json_each(c.actions_json) a
       WHERE c.resolved_at IS NULL AND c.awaiting IS NOT 'answer'
         AND json_extract(a.value, '$.effect.op') = '${OWNER_TESTED_OP}'`,
    )
      .pluck()
      .all() as string[],
  );
  const app = { task: settings.getTaskCostLimit(), lead: settings.getTaskCostLimit("lead") };
  const below = new Map<string, Row[]>();
  for (const row of rows.values())
    if (row.above) below.set(row.above, [...(below.get(row.above) ?? []), row]);

  /** The row and those above it, nearest first. */
  const upFrom = (row: Row): Row[] => {
    const found: Row[] = [];
    for (let at: Row | undefined = row; at && !found.includes(at); at = rows.get(at.above ?? ""))
      found.push(at);
    return found;
  };
  /** The row and all under it. */
  const familyOf = (row: Row): Row[] => {
    const found = new Set([row]);
    for (const each of found) for (const next of below.get(each.id) ?? []) found.add(next);
    return [...found];
  };
  /** As `leadOf`: a review stands with the work it reads. */
  const leadOver = (row: Row): string | undefined =>
    upFrom(row)
      .slice(row.helps === "review" ? 2 : 1)
      .find((each) => each.lead && !isClosed(each))?.id;
  /** As `CostLimits.limitFor`. */
  const limitOf = (row: Row): number | null => {
    const { ids, owner } = costLineBy((id) => rows.get(id), row.id);
    const answer = ids.flatMap((id) => answerOf("task", id) ?? [])[0];
    const project = row.repo ? answerOf("project", row.repo) : undefined;
    return limitUsd(followedLimit(owner, answer, { project, app: (of) => app[of] }).limit);
  };
  const programsOf = (row: Row): NonNullable<EngineCrewFacts["programs"]> =>
    (below.get(row.id) ?? [])
      .filter((each) => each.helps === "program" && !isClosed(each))
      .map(({ id, title }) => {
        const parts = (below.get(id) ?? []).filter(({ helps }) => helps === "part");
        const done = parts.filter(({ status }) => status === "done").length;
        return { id, name: title, parts: parts.length, done };
      });

  const factsOf = (row: Row): EngineCrewFacts => {
    const { id, key, title, status, createdAt, startedAt, helps, usd, specialist } = row;
    const up = upFrom(row);
    const lead = leadOver(row);
    const worksFor = up.find((each) => !each.helps);
    const heldBy = up.find((each) => !isClosed(each) && holds.has(each.id))?.id;
    const plan = planIn(row);
    const programs = programsOf(row);
    const crew = row.lead
      ? familyOf(row).filter((each) => each !== row && !each.helps && each.kind === "work")
      : undefined;
    const record = lead && !helps && !isClosed(row) ? tasks.get(id) : undefined;
    const said = record && taskProtocol.saidOf(record)?.text;
    return {
      id,
      key,
      title,
      status,
      createdAt,
      startedAt,
      ...(lead ? { lead } : {}),
      ...(specialist ? { specialist } : {}),
      ...(helps && worksFor ? { helps: { task: worksFor.id, as: helps } } : {}),
      ...(plan ? { plan } : {}),
      ...(crew
        ? {
            crew: crew
              .sort(
                (a, b) =>
                  (a.startedAt ?? Infinity) - (b.startedAt ?? Infinity) ||
                  a.createdAt - b.createdAt,
              )
              .map((each) => each.id),
          }
        : {}),
      ...(programs.length > 0 ? { programs } : {}),
      ...(row.lead && !isClosed(row) && tested.has(id) ? { waitsForTest: true as const } : {}),
      ...(said ? { said } : {}),
      cost: {
        ownUsd: usd,
        totalUsd: familyOf(row).reduce((sum, each) => sum + each.usd, 0),
        limitUsd: limitOf(row),
        ...(heldBy ? { heldBy } : {}),
      },
    };
  };
  const work = [...rows.values()].filter(({ kind }) => kind === "work");
  return new Map(work.map((row) => [row.id, factsOf(row)]));
}

type Services = Pick<Core["services"], "recordDatabase" | "tasks" | "settings"> & {
  taskProtocol: Pick<Core["services"]["taskProtocol"], "saidOf">;
};

/**
 * How the group's tasks stand to each other: leads and their crews, programs,
 * plans and what each costs with all under it. The screens ask for each task
 * they draw, so all of it is read at once and given again until something is
 * written.
 */
export function crewFacts(
  services: Services,
  now: () => number = Date.now,
): (also?: string) => ReadonlyMap<string, EngineCrewFacts> {
  const { recordDatabase } = services;
  let kept: { at: number; writes: number; facts: Map<string, EngineCrewFacts> } | undefined;
  return (also) => {
    const since = now() - BOARD_RECENT_MS;
    const writes = prepared(recordDatabase, "SELECT total_changes()").pluck().get() as number;
    if (!kept || kept.writes !== writes || now() - kept.at >= HOLDS_MS)
      kept = { at: now(), writes, facts: readAll(services, undefined, since) };
    if (also === undefined || kept.facts.has(also)) return kept.facts;
    return readAll(services, also, since);
  };
}
