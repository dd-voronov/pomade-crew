// What Pomade is told of the engines' work: who is in mid-turn, which its question at quit names, and that the Mac
// stays awake while anybody works, a command that goes on between turns included, unless the Owner turned that off. Both
// last as long as the connection, so each new one hears them again.

import { join } from "node:path";

import type { HostClient } from "pomade-kit/sdk";

import type { EngineAtWork } from "../../engine/contract.ts";
import type { Group } from "../../groups/api.ts";

type Agents = Parameters<HostClient["work"]["report"]>[0]["agents"];
type Pomade = Pick<HostClient, "work" | "power">;

export type AtWork = {
  /** What an engine told of its group, or `undefined` once it ended. */
  heard: (group: () => Group, now: EngineAtWork | undefined) => void;
  /** The connection there is now, or none. */
  connected: (pomade: Pomade | undefined) => void;
  /** The Owner turned whether the Mac is kept awake. */
  awakeTurned: () => void;
  /** How many crewmates of all groups are in mid-turn. */
  crewmates: () => number;
};

export type AtWorkOptions = {
  workspace: string;
  /** Whether the Mac is kept awake while the crew works. */
  keepAwake: () => boolean;
  say: (words: string) => void;
};

export function atWork({ workspace, keepAwake, say }: AtWorkOptions): AtWork {
  const groups = new Map<string, { group: () => Group; now: EngineAtWork }>();
  let pomade: Pomade | undefined;
  /** What this connection was told last. */
  let reported = "[]";
  let holds = false;
  const refused = new Set<string>();
  let work: Promise<void> = Promise.resolve();

  const agents = (): Agents =>
    [...groups.values()].flatMap(({ group, now }) =>
      now.turns.map(({ lane, project }): Agents[number] => {
        const { id, projects } = group();
        const found = projects.find(({ root }) => join(workspace, root) === project);
        const [label, labelMany] = lane === "firstmate" ? ["Group Leader", "Group Leaders"] : ["crewmate", "crewmates"];
        return { place: found ? { project: found.id } : { group: id }, label, labelMany };
      }),
    );
  const busy = (): boolean => [...groups.values()].some(({ now }) => now.background || now.turns.length > 0);

  /** One call; a refusal is said once, until the call succeeds again. */
  const call = async (to: Pomade, what: string, ask: () => Promise<void>): Promise<boolean> => {
    try {
      await ask();
      refused.delete(what);
      return true;
    } catch (error) {
      // A connection that ended meanwhile refused nothing.
      if (to === pomade && !refused.has(what)) {
        refused.add(what);
        say(`${what}: ${error instanceof Error ? error.message : String(error)}`);
      }
      return false;
    }
  };
  const settle = async (): Promise<void> => {
    const to = pomade;
    if (!to) return;
    const list = agents();
    const words = JSON.stringify(list);
    if (words !== reported && (await call(to, "Pomade was not told who works", () => to.work.report({ agents: list }))) && to === pomade) reported = words;
    const hold = busy() && keepAwake();
    if (hold === holds || to !== pomade) return;
    const done = await call(to, hold ? "the Mac is not kept awake while the crew works" : "the Mac was not let go to sleep", () => (hold ? to.power.hold({ reason: "The crew is working" }) : to.power.release()));
    if (done && to === pomade) holds = hold;
  };
  const next = (): void => void (work = work.then(settle));

  return {
    heard(group, now) {
      if (now) groups.set(group().id, { group, now });
      else groups.delete(group().id);
      next();
    },
    connected(given) {
      pomade = given;
      reported = "[]";
      holds = false;
      next();
    },
    awakeTurned: next,
    crewmates: () => [...groups.values()].reduce((count, { now }) => count + now.turns.filter(({ lane }) => lane !== "firstmate").length, 0),
  };
}
