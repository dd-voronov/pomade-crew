// The crew's tasks for the screens, from every engine that runs: which there are, one of them whole, and the Owner's
// Pause, Stop and Continue. A task is found by its id in any group, by its key in the project that asks first.

import type { JsonValue } from "pomade-kit/protocol";
import { type ApiHandler, HostError } from "pomade-kit/sdk";

import type { LaneHeld } from "../../engine/contract.ts";
import { SCREEN_METHODS, type ScreenContinue, type ScreenContinueAll, type ScreenPause, type ScreenStop, type ScreenTaskList, type ScreenTaskRead, type TaskStatus } from "../../tasks/onScreen.ts";
import { GROUP_LEADER } from "./cardShapes.ts";
import type { RunningGroup } from "./engines.ts";
import { crewShown } from "./leadShapes.ts";
import { type EngineTask, type EngineTaskWhole, screenRead } from "./taskShapes.ts";

const STATES: readonly unknown[] = ["open", "active", "done", "dropped"] satisfies TaskStatus[];

type Params = { groupId?: string; group?: string; projectId?: string; state?: TaskStatus; task?: string };
function paramsOf(given: JsonValue): Params {
  const { state, ...rest } = (given ?? {}) as Record<string, unknown>;
  const names = ["groupId", "group", "projectId", "task"] as const;
  for (const name of names) if (rest[name] !== undefined && (typeof rest[name] !== "string" || rest[name] === "")) throw new HostError("invalid-params", `\`${name}\` is a text.`);
  if (state !== undefined && !STATES.includes(state)) throw new HostError("invalid-params", "`state` is open, active, done or dropped.");
  return { ...rest, ...(state === undefined ? {} : { state }) } as Params;
}

type Found = { group: RunningGroup; task: EngineTask; projectId: string };

export function taskMethods({ running, now = Date.now }: { running: () => readonly RunningGroup[]; now?: () => number }): Record<(typeof SCREEN_METHODS)[keyof typeof SCREEN_METHODS], ApiHandler> {
  /** The board has a closed task for a week. */
  const boardOf = async (group: RunningGroup): Promise<Found[]> =>
    ((await group.engine.ask("inf:tasks:board", [])) as { tasks: EngineTask[] }).tasks.map((task) => ({ group, task, projectId: projectIdOf(group, task.id) }));
  /** Empty for work that belongs to no project; a project that is gone keeps the engine's own id, which is nobody's. */
  const projectIdOf = ({ engine, projectOf }: RunningGroup, taskId: string): string => {
    const project = engine.cards.taskOf(taskId)?.project;
    return project === undefined ? "" : (projectOf(project) ?? project);
  };
  const wholeOf = async ({ engine }: RunningGroup, id: string): Promise<EngineTaskWhole | null> => (await engine.ask("inf:tasks:detail", [id])) as EngineTaskWhole | null;

  const find = async ({ task: named, projectId }: Params): Promise<Found | { status: "missing" }> => {
    if (named === undefined) throw new HostError("invalid-params", "Name a `task`.");
    for (const group of running()) {
      if (group.engine.cards.taskOf(named) === undefined) continue;
      const task = await wholeOf(group, named);
      if (task) return { group, task, projectId: projectIdOf(group, named) };
    }
    const byKey = (await Promise.all(running().map(boardOf))).flat().filter(({ task }) => task.key.toLowerCase() === named.toLowerCase());
    return byKey.find((each) => each.projectId === projectId) ?? byKey[0] ?? { status: "missing" };
  };
  const answer = (value: unknown): JsonValue => value as JsonValue;

  const halted = (as: LaneHeld) => async (given: JsonValue): Promise<JsonValue> => {
    const found = await find(paramsOf(given));
    if (!("task" in found)) return answer(found);
    const { group, task } = found;
    if (task.status !== "active" || !group.halt(as, task.id)) return answer({ status: "refused", refusal: `${task.key} has no crewmate at work.` } satisfies ScreenStop);
    if (as === "stopped") return answer({ status: "stopped" } satisfies ScreenStop);
    return answer({ status: group.waiting().find(({ lane }) => lane === task.id)?.ending ? "pausing" : "paused" } satisfies ScreenPause);
  };

  return {
    async [SCREEN_METHODS.list](given) {
      const { groupId, projectId, state } = paramsOf(given);
      const groups = running().filter(({ group }) => groupId === undefined || group.id === groupId);
      const tasks = (await Promise.all(groups.map(boardOf))).flat().filter((each) => each.task.kind === "work" && (state === undefined || each.task.status === state) && (groupId !== undefined || projectId === undefined || each.projectId === projectId));
      return answer({ tasks: tasks.map(({ task }) => ({ id: task.id, status: "ok" })) } satisfies ScreenTaskList);
    },
    async [SCREEN_METHODS.read](given) {
      const found = await find(paramsOf(given));
      if (!("task" in found)) return answer(found);
      const { group, projectId } = found;
      const whole = await wholeOf(group, found.task.id);
      if (!whole) return answer({ status: "missing" });
      const facts = group.engine.crew(whole.id);
      const waiting = group.waiting();
      const at = now();
      const shown = await crewShown(facts.get(whole.id), async () => ({ facts, waiting, now: at, board: (await boardOf(group)).map(({ task }) => task) }), (id) => projectIdOf(group, id));
      return answer(screenRead(whole, projectId, waiting.find(({ lane }) => lane === whole.id), at, shown) satisfies ScreenTaskRead);
    },
    [SCREEN_METHODS.pause]: halted("paused"),
    [SCREEN_METHODS.stop]: halted("stopped"),
    async [SCREEN_METHODS.continue](given) {
      const found = await find(paramsOf(given));
      if (!("task" in found)) return answer(found);
      const { group, task } = found;
      if (task.status !== "active") return answer({ status: "refused", refusal: `${task.key} is not at work, so there is nothing to send on.` } satisfies ScreenContinue);
      group.goOn(task.id);
      return answer({ status: "sent-on" } satisfies ScreenContinue);
    },
    async [SCREEN_METHODS.continueAll](given) {
      const { group: named } = paramsOf(given);
      const groups = running().filter(({ group }) => named === undefined || group.id === named || group.name === named);
      if (named !== undefined && groups.length === 0) return answer({ status: "refused", refusal: "The engine of this group does not run." } satisfies ScreenContinueAll);
      const left = groups.flatMap((group) => {
        group.goOn();
        return group.waiting().flatMap(({ lane, crashed, held }) => {
          if (!crashed || held !== undefined) return [];
          // In the key's stead for the Group Leader, which has none.
          const key = lane === GROUP_LEADER ? "first mate" : (group.engine.cards.taskOf(lane)?.key ?? lane);
          return [{ key, reason: `${lane === GROUP_LEADER ? "The Group Leader" : key} was left out: Crew stopped twice while it was at work. Send it on by itself.` }];
        });
      });
      return Promise.resolve(answer({ status: "done", left } satisfies ScreenContinueAll));
    },
  };
}
