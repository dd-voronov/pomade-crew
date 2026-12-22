// What the crew may do in a project. A project with a git repository of its own is open for work, and a crewmate
// there gets a worktree. One without is read-only until the Owner opens it: a crewmate then works in its folder
// itself. The Owner may set any project to read-only, and open it again.
//
// The Owner's choices travel with the workspace, a file a project: `Apps/pomade-crew/access/<project's folder>.json`.
// The name has the project's id, which outlives a rename and a move.

import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

import type { Access, GroupProject, ProjectAccess } from "../groups/api.ts";
import { ownerFolderOf } from "../tasks/record.ts";
import type { Git } from "./git.ts";
import { whenThere, writeWhole } from "./taskFiles.ts";

export const accessFolderOf = (workspace: string): string => join(workspace, "Apps/pomade-crew/access");

export type AccessPlace = { workspace: string; git: Pick<Git, "repoProblem"> };
type Project = Pick<GroupProject, "id" | "root">;

const fileOf = (workspace: string, { id }: Project): string => join(accessFolderOf(workspace), `${ownerFolderOf(id)}.json`);

/** The Owner's choice, if they made one. A file that cannot be understood opens nothing. */
function chosen(workspace: string, project: Project): Access | undefined {
  const text = whenThere(() => readFileSync(fileOf(workspace, project), "utf8"));
  if (text === undefined) return undefined;
  try {
    return (JSON.parse(text) as { access?: unknown } | null)?.access === "open" ? "open" : "read-only";
  } catch {
    return "read-only";
  }
}

export async function accessOf({ workspace, git }: AccessPlace, project: Project): Promise<ProjectAccess> {
  const noGit = await git.repoProblem(join(workspace, project.root));
  const choice = chosen(workspace, project);
  return noGit === undefined ? { access: choice ?? "open", worksIn: "worktree" } : { access: choice ?? "read-only", worksIn: "folder", noGit };
}

export async function setAccess({ workspace, git }: AccessPlace, project: Project, access: Access): Promise<void> {
  const file = fileOf(workspace, project);
  // Opening a git project says nothing about its folder: should it lose its git one day, it is read-only again.
  if (access === "open" && (await git.repoProblem(join(workspace, project.root))) === undefined) {
    rmSync(file, { force: true });
    return;
  }
  mkdirSync(accessFolderOf(workspace), { recursive: true });
  writeWhole(file, `${JSON.stringify({ format: 1, access }, null, 2)}\n`);
}
