// What of the crew in its own sessions holds a switch, and which Group Leaders it ends, told by the engines at the moment
// they are asked. Every agent of theirs ends with them, so a command a crewmate left running holds it too.

import type { SwitchHold } from "../../engine/switchApi.ts";
import type { RunningGroup } from "../engine/engines.ts";
import type { CrewNow } from "./crewSwitch.ts";

const STARTING = "Crew’s sessions are still starting. Try again in a moment.";

export function ownNow(running: readonly RunningGroup[], isStarting: boolean): CrewNow {
  const read = running.map(({ group, engine }) => ({ groupId: group.id, engine, holding: engine.holding() }));
  return {
    holders: read.flatMap(({ groupId, engine, holding: { turns, commands, merging } }) => {
      const why = (id: string): SwitchHold => (merging.includes(id) ? "landing" : turns.includes(id) ? "working" : "command");
      return [...new Set([...turns, ...merging, ...commands])].flatMap((id) => {
        const task = engine.records.task(id);
        return [{ groupId, key: task?.key ?? id, title: task?.title ?? "", why: why(id) }];
      });
    }),
    mates: read.flatMap(({ groupId, engine, holding: { firstmate } }) => (engine.sessions.mate.present() !== undefined || firstmate ? [{ groupId, onTurn: firstmate }] : [])),
    ...(isStarting ? { problem: STARTING } : {}),
  };
}
