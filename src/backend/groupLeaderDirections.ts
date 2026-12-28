// The Group Leader's calls on standing directions: add, replace, remove, and reading them. Checks and words are
// Infinitary's where it has them. A change that names where the Owner said or chose it is saved as approved once that
// is found to be so; one that names nothing is saved as new; one whose source fails is not saved at all.

import type { AgentTabInfo } from "pomade-kit/protocol";

import type { Caller } from "../cards/api.ts";
import type { DirectionChange, Heard, ServedAnswer } from "../directions/api.ts";
import { SCOPE_NAMES, SCOPES, shownId } from "../directions/texts.ts";
import { DIRECTION_REFUSALS as REFUSALS, sameWords } from "../directions/words.ts";
import type { Group } from "../groups/api.ts";
import { DIRECTION_ID_START_MIN, PORTED_WORDS as WORDS } from "../process/ported/core/knowledge/directions.ts";
import { PORTED_WORDS as ANSWERS } from "../process/ported/shared/actions.ts";
import type { CrewmateAnswer, TaskRow } from "../tasks/api.ts";
import type { WhoMayDirect } from "./directionCallers.ts";
import { directionChanges, DirectionRefused, GROUP_LEADER, type Place, placeNow, refuse } from "./directionChanges.ts";
import type { DirectionLists, ListedLine } from "./directionLists.ts";
import type { DirectionSources } from "./directionSources.ts";
import type { TaskIndex } from "./taskIndex.ts";

export type GroupLeaderDirections = {
  change(caller: Caller, params: DirectionChange, tabs: readonly AgentTabInfo[]): Promise<CrewmateAnswer>;
  read(caller: Caller, tabs: readonly AgentTabInfo[]): Promise<ServedAnswer>;
};

export type GroupLeaderDirectionsOptions = {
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

function placeOf(scope: string, { id: groupId, projects }: Group): Place {
  const word = scope.trim().toLowerCase();
  if (word === SCOPES.everywhere) return { list: null, mateOnly: false };
  if (word === SCOPES.group) return { list: groupId, mateOnly: false };
  if (word === SCOPES.mate) return { list: groupId, mateOnly: true };
  const project = projects.find(({ id }) => id === scope.trim()) ?? projects.find(({ name }) => name.toLowerCase() === word);
  return project ? { list: groupId, mateOnly: false, project: { name: project.name, id: project.id } } : refuse(REFUSALS.needsScope(projects.map(({ id }) => id)));
}

const scopeNameOf = ({ list, mateOnly, project }: Place): string => (mateOnly ? SCOPE_NAMES.mate : (project?.name ?? (list === null ? SCOPE_NAMES.everywhere : SCOPE_NAMES.group)));

export function groupLeaderDirections({ lists, group, whoMay, sources, index, groupOfTask, changed }: GroupLeaderDirectionsOptions): GroupLeaderDirections {
  const changes = directionChanges(lists);
  const heardIn = (groupId: string, from: string | undefined): Heard | undefined => {
    if (from === undefined) return undefined;
    const cited = sources(groupId, from);
    return cited.ok ? cited.heard : refuse(cited.refusal);
  };
  const suggesterOf = (groupId: string, by: string | undefined): string => {
    if (by === undefined) return GROUP_LEADER;
    const row = index.named(by.trim()).find((each) => groupOfTask(each) === groupId);
    return row?.status === "ok" ? `the crewmate of ${row.key}` : refuse(REFUSALS.noTask(by.trim()));
  };

  const change = (inGroup: Group, params: DirectionChange): string => {
    const lines = lists.lines(inGroup.id, inGroup.projects);
    const line = params.op === "add" ? undefined : named(lines, params.id);
    const heard = heardIn(inGroup.id, params.from);
    if (line && !line.isNew && !heard) refuse(REFUSALS.approved(line.id));

    if (params.op === "remove") {
      if (!line) return refuse(WORDS.missing({ bare: params.id }));
      changes.remove(line, heard ? "removed" : "withdrawn", heard);
      return `Removed ${shownId(line.id)}.${heard ? " It is remembered: do not suggest it again." : ""}`;
    }

    const place = line && params.scope === undefined ? placeNow(line) : placeOf(params.scope ?? "", inGroup);
    const by = heard ? { heard } : { suggestedBy: suggesterOf(inGroup.id, params.suggested_by), why: params.why ?? "" };
    const id = shownId(changes.save({ group: inGroup, line, text: params.text, place, ...by }));
    const direction = { scopeName: scopeNameOf(place) };
    if (!line) return heard ? `Saved ${id} as approved by the captain.` : ANSWERS.savedUnheard({ id, direction });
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
        if (error instanceof DirectionRefused) return { status: "refused", refusal: error.message };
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
        if (error instanceof DirectionRefused) return { status: "refused", refusal: error.message };
        throw error;
      }
    },
  };
}

