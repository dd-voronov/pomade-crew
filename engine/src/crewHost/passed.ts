import { prepareComposerTurn, WHOLE_FILE_CHARS } from "@core/composerTurn";
import type { Core } from "@core/index";
import { onStage } from "@shared/cards";
import { crewOf, isLead } from "@core/orchestrator/chain";
import { deliverableOf } from "@core/orchestrator/workShape";
import { prepared } from "@core/storage/statements";
import type { AskRecord } from "@core/storage/askStore";
import type { TaskRecord } from "@core/storage/taskRecords";
import { startedBy } from "@core/tasks/taskOrigin";
import { TaskService } from "@core/tasks/taskService";
import { isFolderWork } from "@shared/routingPolicy";
import type {
  EngineCalledBackTask,
  EnginePassed,
  EngineRequest,
  EngineTask,
} from "../../../src/engine/contract";

type Row = {
  id: string;
  key: string;
  title: string;
  status: EngineTask["status"];
  data: string | null;
};

/** The captain's messages that Crew brings under an id of its own, and what became of each. */
export function passedMessages(
  {
    firstmate,
    tasks,
    captainPlaces,
    recordDatabase,
    supervisor,
  }: Pick<
    Core["services"],
    "firstmate" | "tasks" | "captainPlaces" | "recordDatabase" | "supervisor"
  >,
  say: (words: string) => void,
): EnginePassed {
  const has = (id: string) => tasks.capture.getAsk(id) !== undefined;

  /** The work it is about, and whether it began it. */
  const workOf = (id: string): EngineRequest["tasks"] =>
    (
      prepared(
        recordDatabase,
        `SELECT t.id, t.key, t.title, t.status, e.data_json AS data
         FROM task_events e JOIN tasks t ON t.id = e.task_id
         WHERE e.kind = 'ask' AND e.ref = ? AND t.kind = 'work' ORDER BY e.id`,
      ).all(id) as Row[]
    ).flatMap(({ data: saved, key, ...task }) => {
      const data = saved === null ? {} : (JSON.parse(saved) as Record<string, unknown>);
      return data.tie === true ? [] : [{ ...task, key: key || task.id, began: startedBy({ data }) }];
    });

  /**
   * The open cards that are about it, by what the record ties to it and never by words or times alone: a card shown for it, one of its
   * work, one that came of its work's report or of the captain's choice on such a card, and the notice that it has no answer.
   */
  const cardsOf = (ask: AskRecord, work: EngineRequest["tasks"]): string[] => {
    const shown = new Map(
      ask.deliveryFacts.entries.flatMap((entry) =>
        entry.outcome === "action" && entry.kind === "card" && entry.ref ? [[entry.ref, entry.at] as const] : [],
      ),
    );
    const isWork = (taskId: string | undefined) => work.some(({ id }) => id === taskId);
    const cameOf = (cardId: string, seen: ReadonlySet<string>): boolean => {
      const filed = tasks.capture.taskForCard(cardId);
      const origin = filed && tasks.capture.savedOrigin(filed.id);
      if (origin?.kind === "report") return isWork(origin.taskId);
      if (origin?.kind !== "chose" || seen.has(origin.cardId)) return false;
      return shown.has(origin.cardId) || isWork(tasks.capture.taskForCard(origin.cardId)?.id) || cameOf(origin.cardId, new Set([...seen, origin.cardId]));
    };
    return supervisor.cards
      .snapshot()
      .filter(onStage)
      .filter(
        ({ id, taskId, createdAt }) =>
          // Its id may have been that of an earlier card, which is closed.
          (shown.get(id) ?? 0) >= createdAt || isWork(taskId) || id === ask.noticeCardId || cameOf(id, new Set([id])),
      )
      .map(({ id }) => id);
  };

  /** Something of it is on the main branch. A merge that leaves its task open writes no event of its own, but its change has a receipt. */
  const isLanded = ({ id, shape, delivery, closedReason }: TaskRecord): boolean =>
    shape?.lead_end?.merged !== undefined ||
    ["landed", "merged", "released"].includes(closedReason ?? "") ||
    delivery?.ci === "merged" ||
    delivery?.landedMode !== undefined ||
    (delivery?.mergeReviews ?? []).some(({ receipt }) => receipt !== undefined) ||
    tasks.changesFor(id).some(({ receipt }) => receipt?.outcome === "merged") ||
    tasks.timeline(id).some(({ kind }) => kind === "landed" || kind === "merged");
  const isMerging = ({ id, pendingSettle, delivery }: TaskRecord): boolean =>
    ["merge-pr", "land"].includes(supervisor.settling.locks.holder(id) ?? "") ||
    Boolean(pendingSettle) ||
    delivery?.mergeAuthorization?.status === "standing";
  /** Whether another message of the captain's, not taken back, is about it too. */
  const isShared = (taskId: string, askId: string): boolean =>
    tasks
      .timeline(taskId)
      .some(
        ({ kind, ref, data }) =>
          kind === "ask" &&
          ref !== null &&
          ref !== askId &&
          data?.tie !== true &&
          tasks.capture.getAsk(ref)?.takenBackAt === undefined,
      );

  const whatOf = (askId: string, record: TaskRecord, began: boolean): EngineCalledBackTask["is"] => {
    const isClosed = TaskService.isClosed(record);
    const ask = tasks.capture.getAsk(askId);
    // One from the backlog that the message only started is not its own.
    if (!began || !ask || record.createdAt < ask.at) return isClosed ? "over" : "before";
    if (isLanded(record)) return "landed";
    if (isClosed) return record.status === "done" ? "finished" : "over";
    if (isShared(record.id, askId)) return "shared";
    // Its crew closes with a lead, and one of them may be writing to its branch.
    if ([record, ...(isLead(record) ? crewOf(tasks, record.id) : [])].some(isMerging)) return "merging";
    if (
      isFolderWork(record.shape?.in_place) &&
      record.startedAt != null &&
      deliverableOf(record) !== "answer"
    )
      return "in-folder";
    return "stops";
  };
  const calledBack = (askId: string): EngineCalledBackTask[] =>
    workOf(askId).flatMap(({ id, key, title, began }) => {
      const record = tasks.get(id);
      return record ? [{ id, key, title, is: whatOf(askId, record, began) }] : [];
    });

  return {
    callBack: (id) =>
      has(id) ? firstmate.callBackMessage(id) : Promise.resolve("cancelled" as const),
    calledBack,
    async stopWork(askId) {
      const stopping: Promise<void>[] = [];
      for (const { id } of calledBack(askId)) {
        // Read again at the very moment: a discard of a closed task can remove what it could not save.
        const now = calledBack(askId).find((task) => task.id === id);
        if (now?.is === "stops") stopping.push(supervisor.settling.settle.requestDiscard(id));
      }
      await Promise.all(stopping);
    },
    take: ({ id, ...message }) =>
      new Promise<void>((resolve, reject) => {
        if (has(id)) return resolve();
        const turn = prepareComposerTurn(
          message,
          captainPlaces.sourceComputer(),
          WHOLE_FILE_CHARS,
        );
        // It is taken once it is saved; the turn that reads it can begin much later.
        firstmate.converse({ ...turn, askId: id, onAsk: () => resolve() }).then(
          () => (has(id) ? resolve() : reject(new Error("The first mate did not take the message."))),
          (error: unknown) => {
            if (!has(id)) return reject(error);
            say(`a message the first mate has was not begun: ${String(error)}`);
          },
        );
      }),
    request(id) {
      const ask = tasks.capture.getAsk(id);
      if (!ask) return undefined;
      const unended = firstmate.unendedMessages().find((message) => message.ask.id === id);
      const isOpen = ask.turnState === "open" || firstmate.holdsCalledBack(id);
      const ended = ask.turnState === "failed" ? "failed" : "ended";
      const state = !isOpen ? ended : unended?.waits ? "waiting" : "heard";
      const work = workOf(id);
      return { state, tasks: work, cards: cardsOf(ask, work) };
    },
  };
}
