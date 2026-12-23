// What the engine asks Crew of a project's folder: whether it has a git repository of its own, whether the Owner
// opened it for the crew, and whether another agent works there. The rules are those of the terminals
// (`projectAccess.ts`, `folderQueue.ts`); the engine's own crewmates have no tab, so the engine itself knows of them.

import { realpathSync } from "node:fs";
import { join } from "node:path";

import type { HostClient } from "pomade-kit/sdk";

import type { EngineFolders } from "../../engine/contract.ts";
import type { GroupProject } from "../../groups/api.ts";
import { groupList } from "../../groups/tree.ts";
import { folderTaken } from "../folderQueue.ts";
import type { Git } from "../git.ts";
import { accessOf } from "../projectAccess.ts";
import { whenThere } from "../taskFiles.ts";
import type { TerminalsCrew } from "./terminalsCrew.ts";

export type EngineFoldersOptions = {
  workspace: string;
  git: Pick<Git, "repoProblem">;
  /** Who of the crew of Pomade's terminals has a project's folder still. */
  leftIn?: TerminalsCrew["holds"];
  /** Pomade; undefined while it is away. */
  host: () => { project: Pick<HostClient["project"], "list">; agentTabs: Pick<HostClient["agentTabs"], "list"> } | undefined;
};

const AWAY = "Pomade does not answer now, so Crew can't tell.";
const NOT_OPENED = "It has no git repository of its own, so a crewmate would work in its folder itself, with no branch and no undo. Only the captain opens it for work that way, once for the project: ask them.";
const CLOSED = "The captain has not opened it for work. Ask them whether to open it.";

export function engineFolders({ workspace, git, leftIn = () => undefined, host }: EngineFoldersOptions): EngineFolders {
  const real = (folder: string): string => whenThere(() => realpathSync(folder)) ?? folder;
  const projects = async (): Promise<GroupProject[] | undefined> => {
    const listed = await host()?.project.list();
    if (!listed) return undefined;
    const { groups, ungrouped } = groupList(listed);
    return [...groups.flatMap((group) => group.projects), ...ungrouped];
  };
  const at = (all: readonly GroupProject[], path: string): GroupProject | undefined => all.find(({ root }) => real(join(workspace, root)) === real(path));
  return {
    withoutGit: (path) => git.repoProblem(path),
    async closed(path) {
      const all = await projects();
      if (!all) return AWAY;
      const project = at(all, path);
      if (!project) return "Pomade has no project there.";
      const { access, worksIn } = await accessOf({ workspace, git }, project);
      if (access === "open") return undefined;
      return worksIn === "folder" ? NOT_OPENED : CLOSED;
    },
    async takenBy(path) {
      const [all, tabs] = await Promise.all([projects(), host()?.agentTabs.list()]);
      if (!all || !tabs) return AWAY;
      const project = at(all, path);
      return project && (leftIn(project.id, tabs) ?? folderTaken({ workspace, project, projects: all, tasks: [], tabs }));
    },
  };
}
