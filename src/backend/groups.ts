// Follows which top-level group each project is in, from Pomade's `project.list`. What was seen last is kept in the
// app's machine-local state, `groups.json`, so a project moved while Crew was not running is noticed at its start.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { ProjectListResult } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";

import type { GroupList, GroupProject } from "../groups/api.ts";
import { groupList } from "../groups/tree.ts";
import { whenThere, writeWhole } from "./taskFiles.ts";

export type NamedGroup = { id: string; name: string };
/** Projects that went from one top-level group to another together; null is no group. `number` tells two moves apart. */
export type Move = { number: number; from: NamedGroup | null; to: NamedGroup | null; projects: GroupProject[] };

type Kept = {
  /** The top-level group of each project, by id; null for none. */
  projects: Record<string, string | null>;
  /** The groups' names as they were last. */
  names: Record<string, string>;
  /** How many moves there were. */
  moves: number;
};

export type Groups = {
  /** The groups as Pomade has them now. */
  list(): Promise<GroupList>;
  /** Reads the groups again, and tells of what moved. */
  follow(): Promise<void>;
  /** The top-level group a project was seen in last; null for none. */
  of(projectId: string | null): string | null;
};

export type GroupsOptions = {
  state: string;
  /** Pomade; undefined while it is away. */
  host: () => { project: Pick<HostClient["project"], "list"> } | undefined;
  /** Called again for the same move when it throws, or when a stop came before it was kept. */
  moved: (move: Move) => void;
  /** The groups, their names or their projects are not what they were. */
  changed: () => void;
  say: (words: string) => void;
};

export function groupsOf({ state, host, moved, changed, say }: GroupsOptions): Groups {
  const file = join(state, "groups.json");
  const readKept = (): Kept => {
    try {
      return JSON.parse(whenThere(() => readFileSync(file, "utf8")) ?? '{"projects":{},"names":{},"moves":0}') as Kept;
    } catch (error) {
      say(`the groups kept cannot be read: ${String(error)}`);
      return { projects: {}, names: {}, moves: 0 };
    }
  };
  let kept = readKept();

  const take = (listed: ProjectListResult): void => {
    const { groups, ungrouped } = groupList(listed);
    const names = Object.fromEntries(groups.map(({ id, name }) => [id, name]));
    const now = [...groups.flatMap(({ id, projects }) => projects.map((project) => ({ project, group: id as string | null }))), ...ungrouped.map((project) => ({ project, group: null }))];
    const named = (id: string | null): NamedGroup | null => (id === null ? null : { id, name: names[id] ?? kept.names[id] ?? id });
    const moves = new Map<string, Move>();
    for (const { project, group } of now) {
      const before = kept.projects[project.id];
      if (before === undefined || before === group) continue;
      const way = JSON.stringify([before, group]);
      const move = moves.get(way) ?? { number: kept.moves + moves.size + 1, from: named(before), to: named(group), projects: [] };
      move.projects.push(project);
      moves.set(way, move);
    }
    // Told first: a stop in between tells it again under the same number.
    for (const move of moves.values()) moved(move);
    const next: Kept = { projects: Object.fromEntries(now.map(({ project, group }) => [project.id, group])), names, moves: kept.moves + moves.size };
    if (JSON.stringify(next) === JSON.stringify(kept)) return;
    writeWhole(file, `${JSON.stringify(next)}\n`);
    kept = next;
    changed();
  };

  let following: Promise<void> | undefined;
  /** How often a look was asked for; what changed while a list was on its way is not in it. */
  let asked = 0;
  const run = async (): Promise<void> => {
    let seen: number;
    do {
      seen = asked;
      try {
        const listed = await host()?.project.list();
        if (listed) take(listed);
      } catch (error) {
        say(`the groups could not be followed: ${String(error)}`);
      }
    } while (seen !== asked);
  };

  return {
    async list() {
      const pomade = host();
      if (!pomade) throw new Error("Crew is not connected to Pomade.");
      return groupList(await pomade.project.list());
    },
    follow() {
      asked += 1;
      return (following ??= run().finally(() => (following = undefined)));
    },
    of: (projectId) => (projectId === null ? null : (kept.projects[projectId] ?? null)),
  };
}
