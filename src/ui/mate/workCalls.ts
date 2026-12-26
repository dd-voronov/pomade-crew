// The screen's calls about the work of the crew's own sessions in the projects: what was discarded and is kept, and
// which projects' checks start a browser. A crew in Pomade's terminals has none of these.

import { HostError, type HostClient, type JsonValue } from "pomade-kit/sdk";
import { useCallback, useState } from "react";

import { APP_ID } from "../../app";
import { type BringBackAnswer, type BringBackParams, type ChooseProjectParams, type DeleteKeptAnswer, type DeleteKeptParams, type KeptItem, type KeptWorkAnswer, type KeptWorkParams, type ProjectChoicesAnswer, WORK_CHANGED, WORK_METHODS } from "../../engine/workApi";
import { GROUPS_CHANGED } from "../../groups/api";
import { type Loaded, useLoaded } from "../core/backend";
import { act } from "./crewCalls";
import { notDeletedWords } from "./workWords";

/** Git may take a while in a large project. */
const GIT_MS = 30_000;

const ask = <Answer>(host: HostClient, method: string, params: JsonValue, timeoutMs?: number): Promise<Answer> => host.apps.call<JsonValue>(APP_ID, method, params, timeoutMs === undefined ? undefined : { timeoutMs }) as Promise<Answer>;

const isNotFound = (error: unknown): boolean => error instanceof HostError && error.code === "not-found";

/** Null while no engine runs for the group, or when the project has left it: a change of the groups tells of both. */
async function unlessGone<T>(answer: Promise<T>): Promise<T | null> {
  try {
    return await answer;
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

/** Does something with a project; `not` says in a few words what did not happen when it fails. */
const inProject = (not: string, project: string, work: () => Promise<string | undefined>): Promise<string | undefined> =>
  act(not, async () => {
    try {
      return await work();
    } catch (error) {
      if (isNotFound(error)) return `${not}: the crew of this group is not running, or ${project} is not in the group any more.`;
      throw error;
    }
  });

/** An answer of the backend's in place of what was read before it, until the next read. */
function useAnswered<T>(loaded: Loaded<T>): { value: T | undefined; answer: (next: T) => void } {
  const read = loaded.status === "ready" ? loaded.value : undefined;
  const [answered, setAnswered] = useState<{ over: T | undefined; next: T }>();
  return { value: answered && answered.over === read ? answered.next : read, answer: (next) => setAnswered({ over: read, next }) };
}

const never = () => false;
const KEPT_EVENTS = [WORK_CHANGED, GROUPS_CHANGED] as const;
const CHOICE_EVENTS = [GROUPS_CHANGED] as const;

export type KeptIn = Pick<KeptWorkParams, "groupId" | "projectId" | "task">;

/** What is kept in the projects of a group, or of one task: undefined until it is read, null while that cannot be told. */
export function useKept(host: HostClient, { groupId, projectId, task }: KeptIn): { kept: KeptWorkAnswer | null | undefined; reload: () => void } {
  const load = useCallback(() => unlessGone(ask<KeptWorkAnswer>(host, WORK_METHODS.kept, { groupId, ...(projectId === undefined ? {} : { projectId }), ...(task === undefined ? {} : { task }) }, GIT_MS)), [host, groupId, projectId, task]);
  const { loaded, reload } = useLoaded(host, load, never, undefined, KEPT_EVENTS);
  return { kept: loaded.status === "ready" ? loaded.value : undefined, reload };
}

/** Puts kept work on a branch: the branch, or why there is none. */
export async function bringBack(host: HostClient, params: BringBackParams, project: string): Promise<{ branch: string } | { refusal: string }> {
  const not = "Nothing was brought back";
  let branch = "";
  const refusal = await inProject(not, project, async () => {
    const said = await ask<BringBackAnswer>(host, WORK_METHODS.bringBack, params, GIT_MS);
    if (said.status === "missing") return `${not}: this work is not kept in ${project} any more.`;
    branch = said.branch;
    return undefined;
  });
  return refusal === undefined ? { branch } : { refusal };
}

/** Deletes kept work for good: why some of it was not, or undefined. */
export const deleteKept = (host: HostClient, groupId: string, work: readonly KeptItem[], nameOf: (projectId: string) => string): Promise<string | undefined> =>
  act("Nothing was deleted", async () => {
    const items = work.map(({ projectId, task, commit }) => ({ projectId, task, commit }));
    const said = await unlessGone(ask<DeleteKeptAnswer>(host, WORK_METHODS.deleteKept, { groupId, items } satisfies DeleteKeptParams, GIT_MS));
    return said === null ? "Nothing was deleted: the crew of this group is not running." : notDeletedWords(said.results, nameOf);
  });

export type BrowserChecks = {
  /** The names of the group's read-only projects. */
  readOnly: readonly string[];
  /** Whether a project's checks start a browser; undefined until it is known. */
  isOn: (projectId: string) => boolean | undefined;
  /** Why it was not done, a sentence, or undefined once it holds. */
  choose: (project: { id: string; name: string }, runsBrowsers: boolean) => Promise<string | undefined>;
};

/** The choice in a group; undefined where there is none to make: in a crew of the terminals, and with no read-only project. */
export function useBrowserChecks(host: HostClient, groupId: string, own: boolean, readOnly: readonly string[]): BrowserChecks | undefined {
  const has = own && readOnly.length > 0;
  const load = useCallback(() => (has ? unlessGone(ask<ProjectChoicesAnswer>(host, WORK_METHODS.projects, { groupId })) : Promise.resolve(null)), [host, groupId, has]);
  const { value, answer } = useAnswered(useLoaded(host, load, never, undefined, CHOICE_EVENTS).loaded);
  if (!has) return undefined;
  return {
    readOnly,
    isOn: (projectId) => value?.projects.find((each) => each.projectId === projectId)?.runsBrowsers,
    choose: ({ id, name }, runsBrowsers) =>
      inProject(`The choice for ${name} was not changed`, name, async () => {
        answer(await ask<ProjectChoicesAnswer>(host, WORK_METHODS.choose, { groupId, projectId: id, runsBrowsers } satisfies ChooseProjectParams, GIT_MS));
        return undefined;
      }),
  };
}
