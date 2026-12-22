// The screen's calls to Crew's backend about groups and their tasks. What does something answers why it was not done, a
// sentence for the Owner, or undefined once it is.

import { HostError, type HostClient, type JsonValue } from "pomade-kit/sdk";

import { APP_ID } from "../../app";
import { CARD_METHODS, type CardList, type ListRequest } from "../../cards/api";
import { type Access, type DocumentAnswer, type DocumentRequest, GROUP_METHODS, type GroupAccessAnswer, type GroupAccessRequest, type GroupList, type SetAccessRequest, type WriteDocumentRequest } from "../../groups/api";
import {
  SCREEN_METHODS,
  type ScreenContinue,
  type ScreenContinueAll,
  type ScreenContinueAllRequest,
  type ScreenPause,
  type ScreenStop,
  type ScreenTaskList,
  type ScreenTaskListRequest,
  type ScreenTaskRead,
  type ScreenTaskRequest,
} from "../../tasks/onScreen";
import { isSilent } from "../core/backend";
import type { CrewState } from "./crewState";
import type { Crewmate } from "./useCrew";

/** Opening an ended session starts its agent, which takes a while. */
const SESSION_MS = 30_000;

const ask = <Request extends JsonValue, Answer>(host: HostClient, method: string, request: Request, timeoutMs?: number): Promise<Answer> =>
  host.apps.call<JsonValue>(APP_ID, method, request, timeoutMs === undefined ? undefined : { timeoutMs }) as Promise<Answer>;

export const listGroups = (host: HostClient): Promise<GroupList> => ask(host, GROUP_METHODS.list, {});
export const readAccess = (host: HostClient, groupId: string): Promise<GroupAccessAnswer> => ask<GroupAccessRequest, GroupAccessAnswer>(host, GROUP_METHODS.access, { groupId });
export const readDocument = (host: HostClient, groupId: string): Promise<DocumentAnswer> => ask<DocumentRequest, DocumentAnswer>(host, GROUP_METHODS.document, { groupId });
export const makeDocument = (host: HostClient, groupId: string): Promise<DocumentAnswer> => ask<DocumentRequest, DocumentAnswer>(host, GROUP_METHODS.document, { groupId, make: true });
export const writeDocument = (host: HostClient, request: WriteDocumentRequest): Promise<DocumentAnswer> => ask<WriteDocumentRequest, DocumentAnswer>(host, GROUP_METHODS.writeDocument, request);

export const listTasks = (host: HostClient, request: ScreenTaskListRequest): Promise<ScreenTaskList> => ask<ScreenTaskListRequest, ScreenTaskList>(host, SCREEN_METHODS.list, request);
/** `projectId` is where a task's key is looked for first; an id is found without it. */
export const readTask = (host: HostClient, request: ScreenTaskRequest): Promise<ScreenTaskRead> => ask<ScreenTaskRequest, ScreenTaskRead>(host, SCREEN_METHODS.read, request);
export const listGroupCards = (host: HostClient, groupId: string): Promise<CardList> => ask<Required<Pick<ListRequest, "groupId">>, CardList>(host, CARD_METHODS.list, { groupId });

/** Does something; `not` says in a few words what did not happen when it fails. */
export async function act(not: string, work: () => Promise<string | undefined>): Promise<string | undefined> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof HostError && error.code === "app-not-responding") return `${not} yet: Crew’s background part has not answered. Look again in a moment.`;
    if (isSilent(error)) return `${not}. Crew’s background part does not answer.`;
    console.error(`Crew: ${not}`, error);
    return `${not}. Something went wrong in Crew.`;
  }
}

export const setAccess = (host: HostClient, projectId: string, access: Access): Promise<string | undefined> =>
  act("Nothing was changed", async () => {
    const said = await ask<SetAccessRequest, GroupAccessAnswer>(host, GROUP_METHODS.setAccess, { projectId, access });
    return said.status === "ok" ? undefined : "Nothing was changed. Pomade does not have the project any more.";
  });

const taskRequest = ({ project, task }: Crewmate): ScreenTaskRequest => ({ projectId: project.id, task: task.id });

/** In these the backend's refusal of a stop is told in the screen's own words: its own are for an agent with a terminal. */
const TURN_STATES: ReadonlySet<CrewState> = new Set(["working", "pausing"]);

export const stopCrewmate = (host: HostClient, crewmate: Crewmate): Promise<string | undefined> => {
  const { task, state } = crewmate;
  const not = `${task.key} was not stopped`;
  return act(not, async () => {
    const said = await ask<ScreenTaskRequest, ScreenStop>(host, SCREEN_METHODS.stop, taskRequest(crewmate), SESSION_MS);
    if (said.status === "stopped") return undefined;
    if (said.status !== "refused") return `${not}: its file cannot be read.`;
    if (TURN_STATES.has(state)) return `${not}: it is in the middle of a turn, and Crew cannot end one yet. Stop it once the turn is over, or press Esc in its terminal.`;
    if (state === "prompt") return `${not}: it waits at a prompt. Answer it in its terminal first.`;
    return said.refusal;
  });
};

export const pauseCrewmate = (host: HostClient, crewmate: Crewmate): Promise<string | undefined> => {
  const not = `${crewmate.task.key} was not paused`;
  return act(not, async () => {
    const said = await ask<ScreenTaskRequest, ScreenPause>(host, SCREEN_METHODS.pause, taskRequest(crewmate), SESSION_MS);
    if (said.status === "refused") return said.refusal;
    return said.status === "pausing" || said.status === "paused" ? undefined : `${not}: its file cannot be read.`;
  });
};

export const continueCrewmate = (host: HostClient, crewmate: Crewmate): Promise<string | undefined> => {
  const not = `${crewmate.task.key} was not sent on`;
  return act(not, async () => {
    const said = await ask<ScreenTaskRequest, ScreenContinue>(host, SCREEN_METHODS.continue, taskRequest(crewmate), SESSION_MS);
    if (said.status === "refused") return said.refusal;
    return said.status === "sent-on" ? undefined : `${not}: its file cannot be read.`;
  });
};

/** Sends on the group's crewmates that were cut off. */
export const continueAll = (host: HostClient, groupId: string): Promise<string | undefined> =>
  act("Not all were sent on", async () => {
    const said = await ask<ScreenContinueAllRequest, ScreenContinueAll>(host, SCREEN_METHODS.continueAll, { group: groupId }, SESSION_MS);
    if (said.status === "refused") return said.refusal;
    return said.left.length === 0 ? undefined : said.left.map(({ reason }) => reason).join(" ");
  });
