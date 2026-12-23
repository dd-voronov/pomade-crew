// What the Owner chooses for a project of a group while the crew works in its own sessions: whether it is open for work
// or only read, and whether its checks start browsers, which take the shell lock off for work there.

import { join } from "node:path";

import type { JsonValue } from "pomade-kit/protocol";
import { type ApiHandler, HostError } from "pomade-kit/sdk";

import { type ProjectChoice, type ProjectChoicesAnswer, WORK_METHODS } from "../../engine/workApi.ts";
import type { Group, GroupProject } from "../../groups/api.ts";
import type { Git } from "../git.ts";
import { accessOf, setAccess } from "../projectAccess.ts";
import { type ReadOnlyLock, runsBrowsers, setRunsBrowsers } from "./readOnlyFolders.ts";

export type ProjectChoicesOptions = {
  workspace: string;
  git: Pick<Git, "repoProblem">;
  engineOf: (groupId: string) => { group: Group; lock: Pick<ReadOnlyLock, "refresh" | "folders" | "isUnlockedIn"> } | undefined;
};

export function projectChoices({ workspace, git, engineOf }: ProjectChoicesOptions): { handlers: Record<string, ApiHandler> } {
  const field = (params: JsonValue, name: string): unknown => (typeof params === "object" && params !== null && !Array.isArray(params) ? params[name] : undefined);
  const groupOf = (params: JsonValue) => {
    const groupId = field(params, "groupId");
    if (typeof groupId !== "string" || groupId === "") throw new HostError("invalid-params", "Give a `groupId`.");
    const found = engineOf(groupId);
    if (!found) throw new HostError("not-found", `No engine runs for the group ${groupId}.`);
    return found;
  };
  const read = async ({ group, lock }: ReturnType<typeof groupOf>): Promise<ProjectChoicesAnswer> => ({
    projects: await Promise.all(
      group.projects.map(async (project): Promise<ProjectChoice> => {
        const { access, worksIn } = await accessOf({ workspace, git }, project);
        return { projectId: project.id, access, worksIn, runsBrowsers: runsBrowsers(workspace, project), compared: lock.isUnlockedIn(join(workspace, project.root)) };
      }),
    ),
  });
  const choose = async (params: JsonValue): Promise<ProjectChoicesAnswer> => {
    const found = groupOf(params);
    const [projectId, access, browsers] = ["projectId", "access", "runsBrowsers"].map((name) => field(params, name));
    const project: GroupProject | undefined = found.group.projects.find(({ id }) => id === projectId);
    if (!project) throw new HostError("not-found", `The group ${found.group.name} has no such project.`);
    if (access !== undefined && access !== "open" && access !== "read-only") throw new HostError("invalid-params", "`access` is `open` or `read-only`.");
    if (browsers !== undefined && typeof browsers !== "boolean") throw new HostError("invalid-params", "`runsBrowsers` is true or false.");
    if (access !== undefined) await setAccess({ workspace, git }, project, access);
    if (browsers !== undefined) setRunsBrowsers(workspace, project, browsers);
    // The answer is given once the lock is what was chosen.
    await found.lock.refresh();
    return read(found);
  };
  return {
    handlers: {
      [WORK_METHODS.projects]: async (params) => (await read(groupOf(params))) as unknown as JsonValue,
      [WORK_METHODS.choose]: async (params) => (await choose(params)) as unknown as JsonValue,
    },
  };
}
