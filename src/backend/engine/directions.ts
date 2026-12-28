// A group's standing directions for its engine: the lists a person reads and edits (`directionLists.ts`), read afresh at
// every look, with the rules of a change that hold for a Group Leader's command too (`directionChanges.ts`).

import { statSync } from "node:fs";
import { join } from "node:path";

import type { Heard } from "../../directions/api.ts";
import type { EngineDirection, EngineDirectionChange, EngineDirections, EngineHeard, EngineReach } from "../../engine/contract.ts";
import type { Group } from "../../groups/api.ts";
import { directionChanges, DirectionRefused, GROUP_LEADER, type Place, placeNow, refuse } from "../directionChanges.ts";
import { type DirectionLists, directionLists, type ListedLine, type ListOf, listPathOf } from "../directionLists.ts";
import { whenThere } from "../taskFiles.ts";
import { directionNames } from "./directionNames.ts";

const WORDS = [
  "These directions are lines of files the captain reads and edits.",
  "One you save without from is new: it guides work at once, is no yes, and waits for the captain, who keeps or dismisses it on their screen. Do not save again what they turned down.",
  "One with authority instruction is approved: revise or retire it only with from.",
  "scope also takes group: every crewmate of this group. everywhere is every group.",
  "A merge under a direction is yours to name: once the crewmate's merge card is open, settle_task with the direction's id as direction. You judge what its words ask of the work; the app checks that the captain approved them, that they reach the project, the ratings they name, and that no other direction says to ask.",
  "until is not kept here: retire the direction yourself once it is over.",
  "When the captain hands you a text and asks for directions from it, save none yet: put up one card with those that matter for the crew's work, each a short line of its own with its scope, and say in it what kind of thing you left out because it is no direction. Save what they agree to, as they changed it, with from.",
].join(" ");

const APPROVED = (id: string): string => `d:${id} is approved by the captain. Revising or retiring it needs from: turn, or the id of a card where they said or chose it. On your own idea, ask on a card first. Nothing was changed.`;

const engineHeard = (heard: Heard): EngineHeard => (heard.from === "message" ? { from: "turn" } : heard);

function crewHeard({ from, card, task }: EngineHeard): Heard {
  switch (from) {
    case "turn":
    case "window":
      return { from };
    case "card":
      return { from, card: card ?? "" };
    case "crewmate-tab":
    case "standing":
      return { from, task: task ?? "" };
  }
}

/** A line with the name an engine knows it by. */
export type NamedLine = { line: ListedLine; name: string; direction: EngineDirection };

export type GroupDirections = EngineDirections & {
  /** As `read`, with Crew's own lines. */
  lines: () => NamedLine[];
  /** The lists, the record or the group's projects may have changed. */
  changed(): void;
  /** Nobody hears of a change any more. */
  close(): void;
};

export type GroupDirectionsOptions = {
  workspace: string;
  /** The group as Pomade has it now. */
  group: () => Group;
  say: (words: string) => void;
  now?: () => number;
};

export function groupDirections({ workspace, group, say, ...clock }: GroupDirectionsOptions): GroupDirections {
  const lists: DirectionLists = directionLists({ workspace, ...clock });
  const changes = directionChanges(lists);
  const listeners = new Set<() => void>();
  let unread: string | undefined;

  const linesNow = (): NamedLine[] => {
    const { id: groupId, projects } = group();
    const nameOf = directionNames(lists.events(groupId));
    const savedAt = (list: ListOf): number => Math.round(whenThere(() => statSync(join(workspace, listPathOf(list))).mtimeMs) ?? 0);
    return lists.lines(groupId, projects).map((line) => {
      const { name, steps } = nameOf(line.id);
      const [first, last] = [steps[0], steps.at(-1)];
      // Marked new by hand after it was approved: its consent is over, though the record has no step for it.
      const isTakenBack = line.isNew && last?.heard !== undefined;
      const { heard, reach } = line;
      return {
        line,
        name,
        direction: {
          id: name,
          text: line.text,
          reach: reach.to === "project" ? { to: "project", name: reach.name, path: rootOf(reach.id) } : reach,
          isNew: line.isNew,
          ...(heard ? { heard: engineHeard(heard) } : {}),
          revision: Math.max(1, steps.length) + (isTakenBack ? 1 : 0),
          createdAt: first?.at ?? savedAt(line.of),
          updatedAt: last?.at ?? savedAt(line.of),
          history: steps.map(({ op, text, why, at, heard: by }, index) => ({ revision: index + 1, op, text, reason: why, at, ...(by ? { heard: engineHeard(by) } : {}) })).reverse(),
        },
      };
    });
  };
  const rootOf = (projectId: string | null): string | null => {
    const project = group().projects.find(({ id }) => id === projectId);
    return project ? join(workspace, project.root) : null;
  };

  const placeOf = (reach: EngineReach): Place => {
    const { id: groupId, projects } = group();
    if (reach.to === "everywhere") return { list: null, mateOnly: false };
    if (reach.to !== "project") return { list: groupId, mateOnly: reach.to === "first-mate" };
    const project = projects.find(({ root }) => join(workspace, root) === reach.path);
    return project ? { list: groupId, mateOnly: false, project: { name: project.name, id: project.id } } : refuse(`"${reach.name}" is no project of this group. Nothing was saved.`);
  };

  /** Gives the name of the line there is now; of one that went, the name it had. */
  const make = (change: EngineDirectionChange): string => {
    const heard = change.heard && crewHeard(change.heard);
    const found = change.op === "add" ? undefined : linesNow().find(({ name }) => name === change.id);
    if (change.op !== "add" && !found) return refuse(`No direction d:${change.id} exists now. Read your standing directions again. Nothing was changed.`);
    if (found && !found.line.isNew && !heard) refuse(APPROVED(found.name));
    if (change.op === "retire") {
      if (!found) return change.id;
      const byOwner = found.line.isNew ? "dismissed" : "deleted";
      changes.remove(found.line, !heard ? "withdrawn" : heard.from === "window" ? byOwner : "removed", heard);
      return found.name;
    }
    const by = heard ? { heard } : { suggestedBy: GROUP_LEADER, why: change.reason };
    const place = change.reach || !found ? placeOf(change.reach ?? { to: "first-mate" }) : placeNow(found.line);
    if (change.op === "add" && change.id !== undefined && linesNow().some(({ name }) => name === change.id)) refuse("This direction already exists; revise it instead.");
    const asked = change.op === "add" && change.id !== undefined ? { asked: change.id } : {};
    const id = changes.save({ group: group(), line: found?.line, text: change.text, place, ...asked, ...by });
    return linesNow().find(({ line }) => line.id === id)?.name ?? id;
  };

  const lines = (): NamedLine[] => {
    try {
      const now = linesNow();
      unread = undefined;
      return now;
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      // Every turn reads them: said once until they can be read again.
      if (unread !== why) say(`the standing directions cannot be read: ${why}`);
      unread = why;
      throw error;
    }
  };

  return {
    words: WORDS,
    lines,
    read: () => lines().map(({ direction }) => direction),
    change(change) {
      try {
        return { id: make(change) };
      } catch (error) {
        if (error instanceof DirectionRefused) return { refusal: error.message };
        throw error;
      }
    },
    onChange: (hear) => void listeners.add(hear),
    changed() {
      for (const hear of listeners) hear();
    },
    close: () => listeners.clear(),
  };
}
