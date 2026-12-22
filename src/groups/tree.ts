// How groups of projects contain each other: a group's work is that of all projects inside it, however deep, and is
// counted for its top-level group.

import type { GroupInfo, ProjectInfo, ProjectListResult, ProjectRef } from "pomade-kit/protocol";

import type { GroupList, GroupProject } from "./api.ts";

type Tree = readonly Pick<GroupInfo, "id" | "parentId">[];

const parentOf = (groups: Tree, groupId: string): string | null => groups.find(({ id }) => id === groupId)?.parentId ?? null;

/** A group and those it is in, the innermost first. */
function groupsAround(groups: Tree, groupId: string | null): string[] {
  const around: string[] = [];
  for (let at = groupId; at !== null && !around.includes(at); at = parentOf(groups, at)) around.push(at);
  return around;
}

/** The top-level group a group is in, or is; null for none. */
export function topGroupOf(groups: Tree, groupId: string | null): string | null {
  const top = groupsAround(groups, groupId).at(-1);
  return top !== undefined && parentOf(groups, top) === null ? top : null;
}

/** The group with this id, else those with this name, at any depth. */
export function groupsNamed(groups: readonly GroupInfo[], name: string): GroupInfo[] {
  const byId = groups.filter(({ id }) => id === name);
  return byId.length > 0 ? byId : groups.filter((group) => group.name.toLowerCase() === name.trim().toLowerCase());
}

/** The ids of the projects in a group and in the groups inside it. */
export const projectsWithin = ({ groups, projects }: Pick<ProjectListResult, "groups" | "projects">, groupId: string): Set<string> =>
  new Set(projects.filter((project) => groupsAround(groups, project.groupId).includes(groupId)).map(({ id }) => id));

const projectOf = ({ id, name, root }: ProjectRef | ProjectInfo): GroupProject => ({ id, name, root });

export function groupList({ workspace, groups, projects }: ProjectListResult): GroupList {
  const within = (top: string | null): GroupProject[] => projects.filter(({ groupId }) => topGroupOf(groups, groupId) === top).map(projectOf);
  return {
    groups: groups.filter(({ parentId }) => parentId === null).map(({ id, name }) => ({ id, name, projects: within(id) })),
    ungrouped: [projectOf(workspace), ...within(null)],
  };
}
