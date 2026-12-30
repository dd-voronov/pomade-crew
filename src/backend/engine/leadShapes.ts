// Where a task stands in its group, for the screens: a team lead's state and crew, whose crew another is of, the programs
// that run for it, and what it costs. All of it from what the engine reads once for all its tasks (`Engine.crew`) and its board.

import type { EngineAgent, EngineCrewFacts, WaitingLane } from "../../engine/contract.ts";
import type { CrewMember, CrewUnitState, PlacedAgent, TaskInCrew } from "../../tasks/onScreen.ts";
import { doingWords, type EngineTask, isAtWork, queuedWords } from "./taskShapes.ts";

export type CrewShown = TaskInCrew & { crew?: CrewMember[] };

/** What is known of the group at one moment. `board` has no task that closed long ago. */
export type Group = { facts: ReadonlyMap<string, EngineCrewFacts>; board: readonly EngineTask[]; waiting: readonly WaitingLane[]; now: number };

type Known = { facts: EngineCrewFacts; row: EngineTask | undefined; isHeld: boolean };

function stateOf({ facts, row, isHeld }: Known): CrewUnitState {
  if (facts.status === "done" || facts.status === "dropped") return facts.status;
  if (isHeld) return "paused";
  if (facts.cost.heldBy !== undefined) return "at-limit";
  if (facts.status === "open") return "queued";
  if (row?.backlogSince !== undefined) return "backlog";
  if (row && isAtWork(row)) return "working";
  if (facts.waitsForTest) return "waits-for-test";
  if (row?.waitingCardId) return "needs-you";
  const waits = row?.waits?.some(({ kind }) => kind !== "decision" && kind !== "backlog") ?? false;
  return waits || facts.programs ? "waits" : "idle";
}

/** What goes on or is decided without the lead. An idle crewmate has reported, or asks: that is the lead's own move. */
const GOES_ON: readonly CrewUnitState[] = ["queued", "working", "waits", "needs-you", "paused", "at-limit"];

/** The project of a task, by the task's id. */
type ProjectIdOf = (taskId: string) => string;
const placed = ({ is, task }: EngineAgent, projectIdOf: ProjectIdOf): PlacedAgent => ({ is, ...(task ? { task: { ...task, projectId: projectIdOf(task.id) } } : {}) });

const inCrewOf = ({ lead, specialist, started, filed, helps, plan, programs, cost: { ownUsd, totalUsd, limitUsd } }: EngineCrewFacts, projectIdOf: ProjectIdOf): TaskInCrew => ({
  ...(lead === undefined ? {} : { lead }),
  ...(specialist === undefined ? {} : { specialist }),
  ...(started ? { started: placed(started, projectIdOf) } : {}),
  ...(filed ? { filed: placed(filed, projectIdOf) } : {}),
  ...(helps ? { helps } : {}),
  ...(plan ? { plan: { done: plan.done, of: plan.of } } : {}),
  ...(programs ? { programs } : {}),
  cost: { ownUsd, totalUsd, limitUsd },
});

export type GoingOn = { id: string; key: string; title: string; now?: string; lead?: true };

/** What goes on in the group without the Owner, in the order it started: crewmates at work or waiting for something, and a team lead for its whole crew. What only helps another task is left out. */
export function goingOn({ facts, board, waiting, now }: Group): GoingOn[] {
  const rows = new Map(board.map((row) => [row.id, row]));
  const held = new Set(waiting.map(({ lane }) => lane));
  const stateIn = (id: string): CrewUnitState | undefined => {
    const each = facts.get(id);
    return each && stateOf({ facts: each, row: rows.get(id), isHeld: held.has(id) });
  };
  return [...facts.values()]
    .filter(({ status, lead, helps }) => status === "active" && lead === undefined && helps === undefined)
    .sort((a, b) => (a.startedAt ?? a.createdAt) - (b.startedAt ?? b.createdAt))
    .flatMap(({ id, key, title, crew, plan, said }): GoingOn[] => {
      const [row, state] = [rows.get(id), stateIn(id)];
      // As `crewShown` tells a lead that waits for its crew.
      const isForCrew = (state === "idle" || state === "waits") && (crew ?? []).some((member) => GOES_ON.includes(stateIn(member) ?? "idle"));
      if (!row || row.kind !== "work" || !(state === "working" || state === "waits" || isForCrew)) return [];
      const line = isForCrew ? plan?.now : doingWords(row, plan?.now, said, now);
      return [{ id, key, title, ...(line === undefined ? {} : { now: line }), ...(crew ? { lead: true as const } : {}) }];
    });
}

/** The task as the screens show it in its group; `group` is asked only for a team lead. */
export async function crewShown(facts: EngineCrewFacts | undefined, group: () => Promise<Group>, projectIdOf: ProjectIdOf): Promise<CrewShown> {
  if (!facts) return {};
  if (!facts.crew) return inCrewOf(facts, projectIdOf);
  const { facts: all, board, waiting, now } = await group();
  const rows = new Map(board.map((row) => [row.id, row]));
  const held = new Set(waiting.map(({ lane }) => lane));
  const knownOf = (each: EngineCrewFacts): Known => ({ facts: each, row: rows.get(each.id), isHeld: held.has(each.id) });

  const members = facts.crew.flatMap((id) => {
    const each = all.get(id);
    return each ? [{ facts: each, row: rows.get(id), state: stateOf(knownOf(each)) }] : [];
  });
  const crew = members.map(({ facts: { id, key, title, plan, programs, said, cost }, row, state }): CrewMember => {
    const line = row && (queuedWords(row) ?? doingWords(row, plan?.now, said, now));
    return { id, key, title, state, ...(line ? { line } : {}), ...(plan ? { plan: { done: plan.done, of: plan.of } } : {}), ...(programs ? { programs } : {}), costUsd: cost.totalUsd };
  });
  const own = stateOf(knownOf(facts));
  const isWaiting = (own === "idle" || own === "waits") && members.some(({ state }) => GOES_ON.includes(state));
  const open = members.filter(({ state }) => state !== "done" && state !== "dropped");
  return {
    ...inCrewOf(facts, projectIdOf),
    role: "lead",
    team: {
      state: isWaiting ? "waits-for-crew" : own,
      size: open.length,
      atWork: open.filter(({ state }) => state === "working").length,
      // One held at its lead's limit waits for the answer on the lead's card.
      needYou: open.filter(({ state, facts: { id, cost } }) => state === "needs-you" || (state === "at-limit" && cost.heldBy === id)).length,
      done: members.length - open.length,
    },
    crew,
  };
}
