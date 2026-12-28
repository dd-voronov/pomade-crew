import { prepareComposerTurn, WHOLE_FILE_CHARS } from "@core/composerTurn";
import type { Core } from "@core/index";
import { prepared } from "@core/storage/statements";
import { startedBy } from "@core/tasks/taskOrigin";
import type { EnginePassed, EngineRequest, EngineTask } from "../../../src/engine/contract";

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
  }: Pick<Core["services"], "firstmate" | "tasks" | "captainPlaces" | "recordDatabase">,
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

  return {
    take: ({ id, text }) =>
      new Promise<void>((resolve, reject) => {
        if (has(id)) return resolve();
        const turn = prepareComposerTurn(
          { text },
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
      const state =
        ask.turnState === "open"
          ? unended?.waits
            ? "waiting"
            : "heard"
          : ask.turnState === "failed"
            ? "failed"
            : "ended";
      return { state, tasks: workOf(id) };
    },
  };
}
