// The standing directions on disk. A list is a person's text: `<workspace>/Apps/pomade-crew/groups/<group's id>/DIRECTIONS.md`
// for a group and `<workspace>/Apps/pomade-crew/DIRECTIONS.md` for every group, in the form of `src/directions/document.ts`.
// Beside them Crew keeps its own record of what became of each line, a JSON line a change in
// `<workspace>/Apps/pomade-crew/directions/`: where the Owner's words for a line were heard, and the lines they turned down.
// Any agent can write the file, so that a line is not marked new there says nothing of who approved it: only the record
// does, and `heard` is there on a line whose very words it has as approved and not ended since.
//
// A change reads the file and writes it with nothing in between, so what a person saved before it is in it.

import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { GroupProject } from "../groups/api.ts";
import type { Direction, Heard, Reach, TurnedDown } from "../directions/api.ts";
import { type Entry, type Item, itemsOf, lineOf, oneLine, withItem, withItems } from "../directions/document.ts";
import { firstText, sameWords } from "../directions/words.ts";
import { documentPathOf } from "./groupDocuments.ts";
import { whenThere, writeWhole } from "./taskFiles.ts";

const APP_FOLDER = "Apps/pomade-crew";
export const DIRECTIONS_FILE = "DIRECTIONS.md";

/** A group's list by its id; null is the one for every group. */
export type ListOf = string | null;
/** Relative to the workspace. An id that is not one part of a path throws. */
export const listPathOf = (list: ListOf): string => (list === null ? `${APP_FOLDER}/${DIRECTIONS_FILE}` : `${dirname(documentPathOf(list))}/${DIRECTIONS_FILE}`);
const recordPathOf = (list: ListOf): string => `${APP_FOLDER}/directions/${list === null ? "every-group" : `group-${list}`}.jsonl`;

/** A line of a list as the backend works with it. */
export type ListedLine = Direction & { of: ListOf; heard?: Heard };
/** The line as the screen has it. */
export const shownLine = ({ of: _of, heard: _heard, ...line }: ListedLine): Direction => line;

type Became = "added" | "replaced" | "removed" | "kept" | "dismissed" | "deleted" | "withdrawn";
export type RecordEvent = {
  at: number;
  kind: Became;
  id: string;
  text: string;
  /** With `replaced`: the line there was. */
  before?: { id: string; text: string };
  suggestedBy?: string;
  why?: string;
  heard?: Heard;
  /** With `added`: the id an engine's agent gave the line before it was made. */
  asked?: string;
};

/** The lines the record has as approved, each with where the Owner's words for it were heard; what became of a line last counts. */
function approvedIn(events: readonly RecordEvent[]): Map<string, { text: string; heard: Heard }> {
  const approved = new Map<string, { text: string; heard: Heard }>();
  for (const { kind, id, text, before, heard } of events) {
    if (before) approved.delete(before.id);
    if (heard && (kind === "added" || kind === "replaced" || kind === "kept")) approved.set(id, { text, heard });
    else approved.delete(id);
  }
  return approved;
}

/** What the Group Leader takes back itself, `withdrawn`, may be suggested again. */
const HOW: Partial<Record<Became, TurnedDown["how"]>> = { dismissed: "dismissed", deleted: "deleted", removed: "removed" };

export type DirectionLists = ReturnType<typeof directionLists>;

export function directionLists({ workspace, now = Date.now }: { workspace: string; now?: () => number }) {
  const textOf = (list: ListOf): string | undefined => whenThere(() => readFileSync(join(workspace, listPathOf(list)), "utf8"));
  const put = (list: ListOf, text: string): void => {
    const file = join(workspace, listPathOf(list));
    mkdirSync(dirname(file), { recursive: true });
    writeWhole(file, text);
  };
  const eventsOf = (list: ListOf): RecordEvent[] =>
    (whenThere(() => readFileSync(join(workspace, recordPathOf(list)), "utf8")) ?? "").split("\n").flatMap((line) => {
      try {
        return line === "" ? [] : [JSON.parse(line) as RecordEvent];
      } catch {
        // A line a stop cut short.
        return [];
      }
    });

  /** Project lines name an id, which outlives a rename; one a person wrote may have the name alone. */
  const reachOf = ({ mateOnly, project }: Entry, list: ListOf, projects: readonly GroupProject[]): Reach => {
    if (mateOnly) return { to: "first-mate" };
    if (!project) return { to: list === null ? "everywhere" : "group" };
    const written = project.id === undefined ? project.name : `${project.name} (${project.id})`;
    const names = [project.name, written].map((name) => name.toLowerCase());
    const found = projects.find(({ id }) => id === project.id) ?? projects.find(({ id, name }) => (project.id === undefined && id === project.name) || names.includes(name.toLowerCase()));
    return found ? { to: "project", id: found.id, name: found.name } : { to: "project", id: null, name: written };
  };
  const idOf = ({ text, mateOnly, project }: Entry, list: ListOf): string =>
    `d-${createHash("sha256")
      .update(JSON.stringify([list === null, mateOnly, project && (project.id ?? project.name), text]))
      .digest("hex")
      .slice(0, 8)}`;

  const linesOf = (list: ListOf, projects: readonly GroupProject[]): ListedLine[] => {
    const approved = approvedIn(eventsOf(list));
    const lines = new Map<string, ListedLine>();
    for (const item of itemsOf(textOf(list) ?? "")) {
      const id = idOf(item, list);
      // Of a line that is there twice, the approved one counts.
      if (lines.get(id)?.isNew === false) continue;
      const { text, isNew, suggestedBy, why } = item;
      const known = approved.get(id);
      const heard = known?.text === text ? { heard: known.heard } : {};
      lines.set(id, {
        id,
        text,
        reach: reachOf(item, list, projects),
        list: list === null ? "everywhere" : "group",
        of: list,
        isNew,
        ...(isNew ? { ...(suggestedBy !== undefined ? { suggestedBy } : {}), ...(why !== undefined ? { why } : {}) } : heard),
      });
    }
    return [...lines.values()];
  };

  const note = (list: ListOf, event: Omit<RecordEvent, "at">): void => {
    const file = join(workspace, recordPathOf(list));
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(file, `${JSON.stringify({ at: now(), ...event })}\n`);
  };
  const itemsWith = (text: string, list: ListOf, id: string): Item[] => itemsOf(text).filter((item) => idOf(item, list) === id);
  /** What became of a line, and the file as it is with it; false when the line is not there any more. */
  const change = (list: ListOf, id: string, lineFor: (item: Item) => string | null): boolean => {
    const text = textOf(list) ?? "";
    const items = itemsWith(text, list, id);
    if (items.length === 0) return false;
    put(list, withItems(text, items, lineFor));
    return true;
  };
  const said = ({ suggestedBy, why }: Pick<Entry, "suggestedBy" | "why">) => ({ ...(suggestedBy !== undefined ? { suggestedBy } : {}), ...(why !== undefined ? { why } : {}) });
  const add = (list: ListOf, listName: string | null, line: string): void => put(list, withItem(textOf(list) ?? firstText(listName), line));

  return {
    /** The lines for every group, then the group's own, as their files have them now. */
    lines: (groupId: string | null, projects: readonly GroupProject[]): ListedLine[] => [...linesOf(null, projects), ...(groupId === null ? [] : linesOf(groupId, projects))],

    /** What the Owner turned down in these lists and has not asked for since, the latest first. */
    turnedDown(groupId: string): TurnedDown[] {
      const found = new Map<string, TurnedDown>();
      for (const { kind, text, at, heard } of this.events(groupId)) {
        const how = HOW[kind];
        const key = sameWords(text);
        // Taken out first, so that a second time puts it at the end.
        if (how || heard) found.delete(key);
        if (how) found.set(key, { text, at, how });
      }
      return [...found.values()].reverse();
    },

    /** What became of the lines of both lists, the earliest first. */
    events: (groupId: string): RecordEvent[] => [null, groupId].flatMap(eventsOf).sort((a, b) => a.at - b.at),

    /** Whether the entry can be kept as one line that reads back the same, as it is and once it is approved. */
    fits(entry: Entry): boolean {
      const { suggestedBy: _by, why: _why, ...approved } = entry;
      return [entry, { ...approved, isNew: false }].every((each) => lineOf(each) !== undefined);
    },

    add(list: ListOf, listName: string | null, entry: Entry, heard?: Heard, asked?: string): string {
      const line = lineOf(entry);
      if (line === undefined) throw new Error("The direction cannot be kept as one line.");
      add(list, listName, line);
      const id = idOf(entry, list);
      note(list, { kind: "added", id, text: entry.text, ...said(entry), ...(heard ? { heard } : {}), ...(asked === undefined ? {} : { asked }) });
      return id;
    },

    /** Puts the entry where the line was, or into the other list. Undefined when the line is not there any more. */
    replace({ id, of, text }: ListedLine, list: ListOf, listName: string | null, entry: Entry, heard?: Heard): string | undefined {
      const line = lineOf(entry);
      if (line === undefined) throw new Error("The direction cannot be kept as one line.");
      if (of === list) {
        if (!change(of, id, () => line)) return undefined;
      } else {
        if (itemsWith(textOf(of) ?? "", of, id).length === 0) return undefined;
        // Into the other list first: a stop in between leaves it twice, and never loses it.
        add(list, listName, line);
        change(of, id, () => null);
        note(of, { kind: "withdrawn", id, text });
      }
      const made = idOf(entry, list);
      note(list, { kind: "replaced", id: made, text: entry.text, before: { id, text }, ...said(entry), ...(heard ? { heard } : {}) });
      return made;
    },

    /** The line is the Owner's own from now on. False when it is not there as it was. */
    keep({ id, of, text }: ListedLine): boolean {
      const kept = change(of, id, ({ suggestedBy: _by, why: _why, ...item }) => lineOf({ ...item, isNew: false }) ?? item.text);
      if (kept) note(of, { kind: "kept", id, text, heard: { from: "window" } });
      return kept;
    },

    /** The Owner's words in the line's place; whom it is for stays as the file has it. Approved from now on. */
    reword({ id, of, text }: ListedLine, words: string): { id: string } | "gone" | "unfit" {
      const [item] = itemsWith(textOf(of) ?? "", of, id);
      if (!item) return "gone";
      const { mateOnly, project } = item;
      const entry: Entry = { text: oneLine(words), mateOnly, ...(project ? { project } : {}), isNew: false };
      const line = lineOf(entry);
      if (line === undefined) return "unfit";
      if (!change(of, id, () => line)) return "gone";
      const made = idOf(entry, of);
      note(of, { kind: "replaced", id: made, text: entry.text, before: { id, text }, heard: { from: "window" } });
      return { id: made };
    },

    /** Takes a line away. False when it is not there as it was. */
    drop({ id, of, text }: ListedLine, kind: "dismissed" | "deleted" | "removed" | "withdrawn", heard?: Heard): boolean {
      const dropped = change(of, id, () => null);
      if (dropped) note(of, { kind, id, text, ...(heard ? { heard } : {}) });
      return dropped;
    },
  };
}
