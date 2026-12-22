// What the backend answers about groups of projects, a method each of the manifest's `api` (`src/groups/api.ts`).
// Opening a project for work is the Owner's decision: `groups.setAccess` is their act on Crew's screen and answers this
// app alone, and a group's first mate opens one where they asked for it (`mateSettings.ts`).

import type { JsonValue } from "pomade-kit/protocol";
import type { ApiHandler } from "pomade-kit/sdk";

import { type Access, type DocumentAnswer, type Group, GROUP_METHODS, type GroupAccessAnswer, type GroupList, type GroupProject, type ProjectAccess } from "../groups/api.ts";
import { closedToOthers } from "./closedToOthers.ts";
import type { GroupDocuments } from "./groupDocuments.ts";
import type { Groups } from "./groups.ts";
import { asJson, invalid, neededText, type Params, paramsOf, textOf } from "./params.ts";
import { type AccessPlace, accessOf, setAccess } from "./projectAccess.ts";

export type GroupServiceOptions = AccessPlace & {
  groups: Pick<Groups, "list">;
  documents: GroupDocuments;
  /** An access or a document was written. */
  changed: () => void;
};

/** The methods that change nothing, open to every app. */
const READS: readonly string[] = [GROUP_METHODS.list, GROUP_METHODS.access];

const answer = (value: GroupList | GroupAccessAnswer | DocumentAnswer): JsonValue => asJson(value);

const projectIn = ({ groups, ungrouped }: GroupList, projectId: string): GroupProject | undefined =>
  [...groups.flatMap(({ projects }) => projects), ...ungrouped].find(({ id }) => id === projectId);

export function groupService({ workspace, git, groups, documents, changed }: GroupServiceOptions): Record<string, ApiHandler> {
  /** One folder git cannot look into does not hide the others. */
  const withAccess = async (project: GroupProject): Promise<GroupProject & ProjectAccess> => {
    const access = await accessOf({ workspace, git }, project).catch((error: unknown) => ({ access: "read-only" as const, worksIn: "folder" as const, noGit: error instanceof Error ? error.message : String(error) }));
    return { ...project, ...access };
  };
  const answerOf = async (projects: readonly GroupProject[]): Promise<JsonValue> => answer({ status: "ok", projects: await Promise.all(projects.map(withAccess)) });
  const groupOf = async (params: Params): Promise<Group | undefined> => {
    const groupId = neededText(params, "groupId");
    return (await groups.list()).groups.find(({ id }) => id === groupId);
  };

  const handlers: Record<string, ApiHandler> = {
    [GROUP_METHODS.list]: async () => answer(await groups.list()),

    [GROUP_METHODS.access]: async (raw) => {
      const params = paramsOf(raw);
      const projectId = textOf(params, "projectId");
      const project = projectId === undefined ? undefined : projectIn(await groups.list(), projectId);
      const projects = projectId === undefined ? (await groupOf(params))?.projects : project && [project];
      return projects ? answerOf(projects) : answer({ status: "missing" });
    },

    [GROUP_METHODS.setAccess]: async (raw) => {
      const params = paramsOf(raw);
      const access: Access = params.access === "open" || params.access === "read-only" ? params.access : invalid("access is one of open, read-only.");
      const project = projectIn(await groups.list(), neededText(params, "projectId"));
      if (!project) return answer({ status: "missing" });
      await setAccess({ workspace, git }, project, access);
      changed();
      return answerOf([project]);
    },

    [GROUP_METHODS.document]: async (raw) => {
      const params = paramsOf(raw);
      const group = await groupOf(params);
      if (!group) return answer({ status: "missing" });
      const there = documents.read(group.id);
      if (there.text !== null || params.make !== true) return answer({ status: "ok", ...there });
      const made = documents.make(group);
      changed();
      return answer({ status: "ok", ...made });
    },

    [GROUP_METHODS.writeDocument]: async (raw) => {
      const params = paramsOf(raw);
      const text = neededText(params, "text");
      const version = params.version === null ? null : neededText(params, "version");
      const group = await groupOf(params);
      if (!group) return answer({ status: "missing" });
      const written = documents.write(group.id, text, version);
      if (!written) return answer({ status: "changed", ...documents.read(group.id) });
      changed();
      return answer({ status: "ok", ...written });
    },
  };
  return closedToOthers(handlers, READS);
}
