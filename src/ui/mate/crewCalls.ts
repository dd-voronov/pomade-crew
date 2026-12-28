// The screen's calls to Crew's backend about groups and their tasks. What does something answers why it was not done, a
// sentence for the Owner, or undefined once it is.

import { HostError, type HostClient, type JsonValue } from "pomade-kit/sdk";

import { APP_ID } from "../../app";
import { CARD_METHODS, type CardList, type ListRequest } from "../../cards/api";
import { FIRST_MATE_METHODS, type LookedRequest } from "../../firstMate/api";
import { type Access, type DocumentAnswer, type DocumentRequest, GROUP_METHODS, type GroupAccessAnswer, type GroupAccessRequest, type GroupList, type SetAccessRequest, type WriteDocumentRequest } from "../../groups/api";
import type { StaysWhy } from "../../tasks/stays";
import { MATE_METHODS, type MateAnswer, type MateRequest, type MateSend, type MateSendRequest, type PastConversations } from "../../mates/api";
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

export const readMate = (host: HostClient, groupId: string): Promise<MateAnswer> => ask<MateRequest, MateAnswer>(host, MATE_METHODS.read, { groupId });

/** The group's screen is in front of the Owner. */
export const tellLooked = (host: HostClient, groupId: string): Promise<null> => ask<LookedRequest, null>(host, FIRST_MATE_METHODS.looked, { groupId });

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

/** Undefined once the message is kept; that it cannot be delivered yet is told with the exchange. */
export const tellMate = (host: HostClient, groupId: string, text: string): Promise<string | undefined> =>
  act("The message was not sent", async () => {
    const said = await ask<MateSendRequest, MateSend>(host, MATE_METHODS.send, { groupId, text });
    return said.status === "refused" ? said.reason : undefined;
  });

/** Undefined once it is on its way; how it goes on is told with what the Group Leader does. */
export const startFresh = (host: HostClient, groupId: string): Promise<string | undefined> =>
  act("No new conversation was started", async () => {
    const said = await ask<MateRequest, MateSend>(host, MATE_METHODS.fresh, { groupId });
    return said.status === "refused" ? said.reason : undefined;
  });
export const listPast = (host: HostClient, groupId: string): Promise<PastConversations> => ask<MateRequest, PastConversations>(host, MATE_METHODS.past, { groupId });

const taskRequest = ({ project, task }: Crewmate): ScreenTaskRequest => ({ projectId: project.id, task: task.id });

/** Why a crewmate's session is still open after Stop, in the screen's own words: the backend's are for an agent. */
const STOP_STAYS: Readonly<Record<StaysWhy, string>> = {
  working: "its turn did not end in time. Press Stop again, or Esc in its terminal.",
  "needs-you": "it waits at a prompt. Answer it in its terminal first.",
  draft: "its input box holds text you have not sent. Send it or clear it, then press Stop again.",
  "not-yours": "Crew did not open its tab. Close the tab yourself.",
  "no-pomade": "Crew is not connected to Pomade.",
  "not-ready": "Pomade is still opening its tabs. Try again in a moment.",
  failed: "Pomade did not end its session. Try again in a moment.",
};

export const stopCrewmate = (host: HostClient, crewmate: Crewmate): Promise<string | undefined> => {
  const { task } = crewmate;
  const not = `${task.key} was not stopped`;
  return act(not, async () => {
    const said = await ask<ScreenTaskRequest, ScreenStop>(host, SCREEN_METHODS.stop, taskRequest(crewmate), SESSION_MS);
    if (said.status === "stopped") return undefined;
    if (said.status !== "refused") return `${not}: its file cannot be read.`;
    if (said.why === undefined) return said.refusal;
    return `${said.paused ? `${task.key} is paused, but its session is still open` : not}: ${STOP_STAYS[said.why]}`;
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

/** Sends each of these on; why one was not, a sentence each. */
export const continueEach = async (host: HostClient, crewmates: readonly Crewmate[]): Promise<string | undefined> => {
  const said = (await Promise.all(crewmates.map((crewmate) => continueCrewmate(host, crewmate)))).filter((words) => words !== undefined);
  return said.length === 0 ? undefined : said.join(" ");
};

/** Sends on the group's crewmates that were cut off. */
export const continueAll = (host: HostClient, groupId: string): Promise<string | undefined> =>
  act("Not all were sent on", async () => {
    const said = await ask<ScreenContinueAllRequest, ScreenContinueAll>(host, SCREEN_METHODS.continueAll, { group: groupId }, SESSION_MS);
    if (said.status === "refused") return said.refusal;
    return said.left.length === 0 ? undefined : said.left.map(({ reason }) => reason).join(" ");
  });
