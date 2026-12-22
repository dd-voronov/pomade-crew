import type { ProjectListResult } from "pomade-kit/protocol";
import { expect, it } from "vitest";

import { groupList, groupsNamed, projectsWithin, topGroupOf } from "./tree.ts";

const group = (id: string, name: string, parentId: string | null) => ({ id, name, parentId, path: [name] });
const project = (id: string, groupId: string | null) => ({ kind: "project" as const, id, name: id, root: `Projects/${id}`, groupId, groupPath: [] });
const LISTED: ProjectListResult = {
  workspace: { kind: "workspace" as const, id: "workspace", name: "Workspace", root: "" },
  groups: [group("g-quiz", "Quiz", null), group("g-apps", "Apps", "g-quiz"), group("g-ios", "iOS", "g-apps"), group("g-shop", "Shop", null)],
  projects: [project("quizlab", "g-ios"), project("bakery", "g-shop"), project("site", "g-quiz"), project("notes", null)],
};

it("gives a sub-group's project to the top-level group, however deep", () => {
  expect(topGroupOf(LISTED.groups, "g-ios")).toBe("g-quiz");
  expect(topGroupOf(LISTED.groups, "g-shop")).toBe("g-shop");
  expect(topGroupOf(LISTED.groups, null)).toBeNull();
  const { groups, ungrouped } = groupList(LISTED);
  expect(groups.map(({ name, projects }) => [name, projects.map(({ id }) => id)])).toEqual([
    ["Quiz", ["quizlab", "site"]],
    ["Shop", ["bakery"]],
  ]);
  expect(ungrouped.map(({ id }) => id)).toEqual(["workspace", "notes"]);
});

it("ends for groups that name each other as parents", () => {
  expect(topGroupOf([group("a", "A", "b"), group("b", "B", "a")], "a")).toBeNull();
});

it("finds a group at any depth by its id, else by its name, and the projects in it", () => {
  const named = (name: string): string[] => groupsNamed([...LISTED.groups, group("Shop", "Other", null), group("g-apps-2", "apps", null)], name).map(({ id }) => id);
  expect(named("Shop")).toEqual(["Shop"]);
  expect(named(" APPS ")).toEqual(["g-apps", "g-apps-2"]);
  expect(named("Attic")).toEqual([]);
  expect([...projectsWithin(LISTED, "g-quiz")]).toEqual(["quizlab", "site"]);
  expect([...projectsWithin(LISTED, "g-apps")]).toEqual(["quizlab"]);
});
