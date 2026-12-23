import type { Core } from "@core/index";
import { prepared } from "@core/storage/statements";
import type { TaskRecord } from "@core/storage/taskRecords";
import { TaskSessionStore } from "@core/storage/taskSessionStore";
import { reasoningSchema } from "@shared/reasoning";
import type { EngineRecords, EngineTaskRecord } from "../../../src/engine/contract";

/** The core's empty text for a field that is not set. */
const orNone = (text: string | null | undefined): string | undefined => text || undefined;

/** A record's fields that have a value. */
function set<Fields extends object>(fields: Fields): { [Name in keyof Fields]?: NonNullable<Fields[Name]> } {
  return Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined && value !== null),
  ) as { [Name in keyof Fields]?: NonNullable<Fields[Name]> };
}

/** Each task and card as the host writes it into files, read from the saved record; and word of each change once it is saved. */
export function crewRecords({
  tasks,
  recordDatabase,
}: Pick<Core["services"], "tasks" | "recordDatabase">): EngineRecords {
  const sessions = new TaskSessionStore(recordDatabase);

  const whole = (record: TaskRecord): EngineTaskRecord => {
    const { id, delivery } = record;
    const policies = tasks.policiesOf(record);
    const events = tasks.timeline(id);
    const to = tasks.graph.linksTo(id);
    const from = tasks.graph.linksFrom(id);
    const effort = reasoningSchema.safeParse(
      events.findLast(({ kind }) => kind === "dispatched")?.data?.reasoning,
    );
    return {
      id,
      key: record.key,
      seq: record.seq,
      title: record.title,
      goal: record.goal ?? record.intent?.goal ?? "",
      userWords: record.intent?.userWords ?? "",
      prompt: record.prompt,
      status: record.status,
      startsByItself: record.startPolicy === "when-ready",
      rigor: policies?.rigor.value ?? "standard",
      delivery: policies?.delivery.value ?? "local-only",
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      ...set({
        shortTitle: orNone(record.shortTitle),
        constraints: record.intent?.constraints,
        deliveryNote: record.intent?.deliveryNote,
        project: orNone(record.repoId),
        level: record.difficulty,
        model: orNone(record.model),
        effort: effort.success ? effort.data.level : undefined,
        repoDir: orNone(record.repoDir),
        worktreeDir: orNone(record.worktreeDir),
        branch: orNone(record.branch),
        testPath: orNone(record.testPath),
        pullRequest:
          delivery?.prNumber !== undefined && delivery.prUrl
            ? { number: delivery.prNumber, url: delivery.prUrl }
            : undefined,
        startedAt: record.startedAt,
        closedAt: record.closedAt,
        discoveredFrom: from.find(({ type }) => type === "discovered-from")?.toId,
        replacedBy: from.find(({ type }) => type === "replaced-by")?.toId,
      }),
      waitsOn: to.filter(({ type }) => type === "blocks").map(({ fromId }) => fromId),
      relatedTo: [
        ...to.filter(({ type }) => type === "related").map(({ fromId }) => fromId),
        ...from.filter(({ type }) => type === "related").map(({ toId }) => toId),
      ],
      sessions: sessions.list(id).map(({ conversation }) => conversation),
      events: events.map(({ at, actor, kind, text, data }) => ({ at, actor, kind, text, data })),
    };
  };

  return {
    tasks: () => [...tasks.statuses().keys()],
    task(id) {
      const record = tasks.get(id);
      // The captain's questions and the core's own steps are rows of the same table.
      return record?.kind === "work" ? whole(record) : undefined;
    },
    cards: () =>
      (
        prepared(
          recordDatabase,
          "SELECT id, task_id AS task, resolved_at AS at, ended_json IS NOT NULL AS ended FROM cards",
        ).all() as { id: string; task: string | null; at: number | null; ended: number }[]
      ).map(({ id, task, at, ended }) => ({
        id,
        ...(task === null ? {} : { task }),
        ...(at === null || ended ? {} : { closedAt: at }),
      })),
    onChange: (hear) =>
      tasks.onChange(({ taskIds, removed, reset }) => hear({ tasks: taskIds, removed, all: reset })),
  };
}
