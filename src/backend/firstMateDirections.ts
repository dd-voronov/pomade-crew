// The first mate's calls on standing directions: add, replace, remove, and reading them. Checks and words are
// Infinitary's where it has them. A change that names where the Owner said or chose it is saved as approved once that
// is found to be so; one that names nothing is saved as new; one whose source fails is not saved at all.

import type { AgentTabInfo } from "pomade-kit/protocol";

import type { Caller } from "../cards/api.ts";
import type { DirectionChange, Heard, ServedAnswer } from "../directions/api.ts";
import { type Entry, oneLine } from "../directions/document.ts";
import { SCOPE_NAMES, SCOPES, shownId } from "../directions/texts.ts";
import { DIRECTION_REFUSALS as REFUSALS, sameWords } from "../directions/words.ts";
import type { Group } from "../groups/api.ts";
import { DIRECTION_ID_START_MIN, PORTED_WORDS as WORDS } from "../process/ported/core/knowledge/directions.ts";
import { PORTED_WORDS as ANSWERS } from "../process/ported/shared/actions.ts";
import type { CrewmateAnswer, TaskRow } from "../tasks/api.ts";
import type { WhoMayDirect } from "./directionCallers.ts";
import type { DirectionLists, ListedLine, ListOf } from "./directionLists.ts";
import type { DirectionSources } from "./directionSources.ts";
import type { TaskIndex } from "./taskIndex.ts";

const TEXT_MAX = 2000;
const WHY_MAX = 400;

class Refused extends Error {}
const refuse = (message: string): never => {
  throw new Refused(message);
};

export type FirstMateDirections = {
  change(caller: Caller, params: DirectionChange, tabs: readonly AgentTabInfo[]): Promise<CrewmateAnswer>;
  read(caller: Caller, tabs: readonly AgentTabInfo[]): Promise<ServedAnswer>;
};

export type FirstMateDirectionsOptions = {
  lists: DirectionLists;
  /** The group with this id as Pomade has it now; undefined when there is none. */
  group: (groupId: string) => Promise<Group | undefined>;
  whoMay: WhoMayDirect;
  sources: DirectionSources;
  index: Pick<TaskIndex, "named">;
  groupOfTask: (row: TaskRow) => string | null;
  changed: () => void;
};

/** The line an id, or the start of one, names; a string says why there is none. */
export function lineNamed(lines: readonly ListedLine[], ref: string): ListedLine | string {
  const bare = ref.trim().replace(/^d:/, "");
  const found = lines.filter(({ id }) => id === bare || (bare.length >= DIRECTION_ID_START_MIN && id.startsWith(bare)));
  const [only] = found;
  if (!only) return WORDS.missing({ bare });
  return found.length > 1 ? WORDS.startsSeveral({ bare, named: found }) : only;
}
function named(lines: readonly ListedLine[], ref: string): ListedLine {
  const line = lineNamed(lines, ref);
  return typeof line === "string" ? refuse(line) : line;
}

type Place = { list: ListOf } & Pick<Entry, "mateOnly" | "project">;

function placeOf(scope: string, { id: groupId, projects }: Group): Place {
  const word = scope.trim().toLowerCase();
  if (word === SCOPES.everywhere) return { list: null, mateOnly: false };
  if (word === SCOPES.group) return { list: groupId, mateOnly: false };
  if (word === SCOPES.mate) return { list: groupId, mateOnly: true };
  const project = projects.find(({ id }) => id === scope.trim()) ?? projects.find(({ name }) => name.toLowerCase() === word);
  return project ? { list: groupId, mateOnly: false, project: { name: project.name, id: project.id } } : refuse(REFUSALS.needsScope(projects.map(({ id }) => id)));
}

const scopeNameOf = ({ list, mateOnly, project }: Place): string => (mateOnly ? SCOPE_NAMES.mate : (project?.name ?? (list === null ? SCOPE_NAMES.everywhere : SCOPE_NAMES.group)));

/** The place of a line that is there. */
const placeNow = ({ of, reach }: ListedLine): Place => ({
  list: of,
  mateOnly: reach.to === "first-mate",
  ...(reach.to === "project" ? { project: { name: reach.name, ...(reach.id !== null ? { id: reach.id } : {}) } } : {}),
});

export function firstMateDirections({ lists, group, whoMay, sources, index, groupOfTask, changed }: FirstMateDirectionsOptions): FirstMateDirections {
  const heardIn = (groupId: string, from: string | undefined): Heard | undefined => {
    if (from === undefined) return undefined;
    const cited = sources(groupId, from);
    return cited.ok ? cited.heard : refuse(cited.refusal);
  };
  const suggested = (groupId: string, by: string | undefined, why: string | undefined): Pick<Entry, "suggestedBy" | "why"> => {
    const reason = oneLine(why ?? "");
    if (reason === "") refuse(REFUSALS.needsWhy);
    if (reason.length > WHY_MAX) refuse(REFUSALS.long("why", WHY_MAX));
    if (by === undefined) return { suggestedBy: "the first mate", why: reason };
    const row = index.named(by.trim()).find((each) => groupOfTask(each) === groupId);
    return row?.status === "ok" ? { suggestedBy: `the crewmate of ${row.key}`, why: reason } : refuse(REFUSALS.noTask(by.trim()));
  };

  const change = ({ id: groupId, name, projects }: Group, params: DirectionChange): string => {
    const lines = lists.lines(groupId, projects);
    const line = params.op === "add" ? undefined : named(lines, params.id);
    const heard = heardIn(groupId, params.from);
    if (line && !line.isNew && !heard) refuse(REFUSALS.approved(line.id));
    const gone = (): never => refuse(WORDS.missing({ bare: line?.id ?? "" }));

    if (params.op === "remove") {
      if (!line || !lists.drop(line, heard ? "removed" : "withdrawn", heard)) return gone();
      return `Removed ${shownId(line.id)}.${heard ? " It is remembered: do not suggest it again." : ""}`;
    }

    const text = oneLine(params.text);
    if (text.length > TEXT_MAX) refuse(REFUSALS.long("text", TEXT_MAX));
    const place = line && params.scope === undefined ? placeNow(line) : placeOf(params.scope ?? "", { id: groupId, name, projects });
    if (line && line.reach.to !== "everywhere" && place.list === null && !place.mateOnly && !place.project && !heard) refuse(WORDS.widens({ id: line.id }));
    const key = sameWords(text);
    const isSame = (words: string): boolean => sameWords(words) === key;
    if (lines.some((each) => each !== line && isSame(each.text))) refuse(WORDS.exists());
    const before = heard ? undefined : lists.turnedDown(groupId).find((each) => isSame(each.text));
    if (before) refuse(REFUSALS.turnedDown(before.text, before.how === "removed" ? "had the first mate remove" : before.how));
    const { list, ...reach } = place;
    const entry: Entry = { text, ...reach, isNew: !heard, ...(heard ? {} : suggested(groupId, params.suggested_by, params.why)) };
    if (key === "" || !lists.fits(entry)) refuse(REFUSALS.form);

    const listName = list === null ? null : name;
    const direction = { scopeName: scopeNameOf(place) };
    if (!line) {
      const id = shownId(lists.add(list, listName, entry, heard));
      return heard ? `Saved ${id} as approved by the captain.` : ANSWERS.savedUnheard({ id, direction });
    }
    const id = shownId(lists.replace(line, list, listName, entry, heard) ?? gone());
    return heard ? `Replaced ${shownId(line.id)} with ${id}, approved by the captain.` : ANSWERS.revisedUnheard({ id, direction });
  };

  const groupFor = async (caller: Caller, tabs: readonly AgentTabInfo[]): Promise<Group> => {
    const may = whoMay(caller, tabs);
    return "refusal" in may ? refuse(may.refusal) : ((await group(may.groupId)) ?? refuse(REFUSALS.noGroup));
  };

  return {
    async change(caller, params, tabs) {
      try {
        const text = change(await groupFor(caller, tabs), params);
        changed();
        return { status: "answered", text };
      } catch (error) {
        if (error instanceof Refused) return { status: "refused", refusal: error.message };
        throw error;
      }
    },
    async read(caller, tabs) {
      try {
        const { id, projects } = await groupFor(caller, tabs);
        const lines = lists.lines(id, projects);
        const there = new Set(lines.map(({ text }) => sameWords(text)));
        return {
          status: "ok",
          lines: lines.map(({ of: _of, ...line }) => line),
          turnedDown: lists.turnedDown(id).filter(({ text }) => !there.has(sameWords(text))),
        };
      } catch (error) {
        if (error instanceof Refused) return { status: "refused", refusal: error.message };
        throw error;
      }
    },
  };
}

