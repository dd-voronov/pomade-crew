// How a request reaches the leader of a group, and what became of it there. The group's engine is behind it.

import type { EngineState } from "../../engine/api.ts";
import type { Engine, EngineCalledBackTask, EngineRequest } from "../../engine/contract.ts";
import { GROUP_LEADER } from "../engine/cardShapes.ts";
import type { EngineTaskWhole } from "../engine/taskShapes.ts";
import type { ToHand } from "./files.ts";
import type { GroupName } from "./shapes.ts";

/**
 * `askId` names the message in that engine for good: handed over again under the same one, it is not a second message.
 * `files` reads them, once they are to go. `isLeft`: the Owner wrote it before this start of Crew, and nothing to this group since.
 */
export type Handover = { askId: string; group: GroupName; text: string; files: () => ToHand; isLeft: boolean };
/** `waits`: the engine did not get it yet, a sentence for the Owner. `gone`: it does not get it, for the copies of these files are not there. */
export type HandedOver = "there" | { waits: string } | Extract<ToHand, { gone: unknown }>;

export type Delivery = {
  handOver: (message: Handover) => Promise<HandedOver>;
  /** What became of a message that is there; `gone`: the Owner cancelled it in the group. Undefined while its engine does not run. */
  became: (askId: string, groupId: string) => EngineRequest | "gone" | undefined;
  /** How a closed task ended, in the crew's words, "" without any; undefined while its engine does not run. */
  outcomeOf: (taskId: string, groupId: string) => Promise<string | undefined>;
  /** What calling a message back makes of each task it is about; undefined while its engine does not run. */
  tasksOf: (askId: string, groupId: string) => EngineCalledBackTask[] | undefined;
  /**
   * Takes it from its leader, and with `stopWork` closes the tasks it began; harmless any number of times. `isOver`: no turn runs any more
   * that could begin another, so `tasks` are all. Undefined while its engine does not run.
   */
  callBack: (askId: string, groupId: string, stopWork: boolean) => Promise<{ isOver: boolean; tasks: EngineCalledBackTask[] } | undefined>;
};

export type DeliveryOptions = {
  states: () => readonly EngineState[];
  engineOf: (groupId: string) => { engine: Pick<Engine, "ask"> & { sessions: { mate: Pick<Engine["sessions"]["mate"], "take" | "request" | "present" | "callBack" | "calledBack" | "stopWork"> } } } | undefined;
};

export function deliveryTo({ states, engineOf }: DeliveryOptions): Delivery {
  /** A message frees a leader that a restart holds, so one from before the restart waits as the leader does. A new leader has nothing to go on with. */
  const isHeld = (groupId: string): boolean => {
    const state = states().find((each) => each.groupId === groupId);
    return state?.status === "running" && state.waiting.some(({ lane }) => lane === GROUP_LEADER) && engineOf(groupId)?.engine.sessions.mate.present() !== undefined;
  };
  const mateOf = (groupId: string) => engineOf(groupId)?.engine.sessions.mate;
  return {
    async handOver({ askId, group, text, files, isLeft }) {
      const mate = mateOf(group.id);
      if (!mate) {
        const state = states().find(({ groupId }) => groupId === group.id);
        return { waits: state?.status === "failed" ? `The sessions of ${group.name} did not start: ${state.reason}` : `The sessions of ${group.name} are starting.` };
      }
      if (mate.request(askId)) return "there";
      if (isLeft && isHeld(group.id)) return { waits: `The Group Leader of ${group.name} waits for your Continue.` };
      const given = files();
      if ("gone" in given) return given;
      await mate.take({ id: askId, text, ...given.files });
      return "there";
    },
    became(askId, groupId) {
      const mate = mateOf(groupId);
      return mate && (mate.request(askId) ?? "gone");
    },
    async outcomeOf(taskId, groupId) {
      const engine = engineOf(groupId)?.engine;
      return engine && (((await engine.ask("inf:tasks:detail", [taskId])) as Pick<EngineTaskWhole, "outcomeSummary"> | null)?.outcomeSummary ?? "");
    },
    tasksOf: (askId, groupId) => mateOf(groupId)?.calledBack(askId),
    async callBack(askId, groupId, stopWork) {
      const mate = mateOf(groupId);
      if (!mate) return undefined;
      if ((await mate.callBack(askId)) === "cancelled") return { isOver: true, tasks: [] };
      if (stopWork) await mate.stopWork(askId);
      const state = mate.request(askId)?.state;
      const isOver = state !== "waiting" && state !== "heard";
      // One may have come while the others were closed.
      if (isOver && stopWork) await mate.stopWork(askId);
      return { isOver, tasks: mate.calledBack(askId) };
    },
  };
}
