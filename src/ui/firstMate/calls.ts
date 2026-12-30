// The questions the First Mate's screen asks Crew's backend.

import { type HostClient, HostError, type JsonValue } from "pomade-kit/sdk";

import { APP_ID } from "../../app";
import type { SessionFile } from "../../engine/sessionApi";
import {
  type CallBackAnswer,
  type ConversationAnswer,
  type DoneAnswer,
  type FileAnswer,
  type FilePartRequest,
  type FilesAnswer,
  type FindAnswer,
  FIRST_MATE_METHODS,
  type FirstMateAnswer,
  type MateDocument,
  type MateDocumentAnswer,
  type MateSettings,
  type PickAnswer,
  type RequestAnswer,
  type SendAnswer,
  type SendDraftAnswer,
  type SendDraftRequest,
  type SetMateSettingsAnswer,
  type SetMateSettingsRequest,
  type SwitchAnswer,
  type SwitchTo,
} from "../../firstMate/api";
import { isSilent } from "../core/backend";

const READ_MS = 15_000;
/** A group is waited for while it ends its work on a request, and files are written down. */
const PRESS_MS = 30_000;

const ask = async <Answer>(host: HostClient, method: string, params: object = {}, timeoutMs = READ_MS): Promise<Answer> => (await host.apps.call<JsonValue>(APP_ID, method, params as JsonValue, { timeoutMs })) as Answer;

type Refused = { status: "refused"; reason: string };
/** A press of the Owner's: that it was not heard at all is one more refusal. */
async function press<Answer>(host: HostClient, method: string, params: object, otherwise: string): Promise<Answer | Refused> {
  try {
    return await ask<Answer>(host, method, params, PRESS_MS);
  } catch (error) {
    console.error(`Crew: ${method} was not answered`, error);
    if (isSilent(error)) return { status: "refused", reason: "Crew’s background part does not answer. Try again in a moment." };
    return { status: "refused", reason: error instanceof HostError && error.code === "invalid-params" ? error.message : otherwise };
  }
}

export const readFirstMate = (host: HostClient): Promise<FirstMateAnswer> => ask(host, FIRST_MATE_METHODS.read);
export const readRequest = (host: HostClient, id: string): Promise<RequestAnswer> => ask(host, FIRST_MATE_METHODS.request, { id });
export const readConversation = (host: HostClient, id: string): Promise<ConversationAnswer> => ask(host, FIRST_MATE_METHODS.conversation, { id });
export const readFile = (host: HostClient, id: string): Promise<FileAnswer> => ask(host, FIRST_MATE_METHODS.file, { id });
export const find = (host: HostClient, text: string): Promise<FindAnswer> => ask(host, FIRST_MATE_METHODS.find, { text });
export const tellLooked = (host: HostClient): Promise<unknown> => ask(host, FIRST_MATE_METHODS.looked);

export const sendPart = (host: HostClient, part: FilePartRequest): Promise<null> => ask(host, FIRST_MATE_METHODS.filePart, part, PRESS_MS);
export const sendMessage = (host: HostClient, message: { text: string; conversation?: string; files?: SessionFile[] }): Promise<SendAnswer> => press(host, FIRST_MATE_METHODS.send, message, "This message could not be sent right now.");

const NOT_NOW = "This could not be done right now.";
export const pickGroup = (host: HostClient, request: string, groupId: string, stopWork: boolean): Promise<PickAnswer> => press(host, FIRST_MATE_METHODS.pick, { request, groupId, stopWork }, NOT_NOW);
export const callBack = (host: HostClient, request: string, stopWork: boolean): Promise<CallBackAnswer> => press(host, FIRST_MATE_METHODS.callBack, { request, stopWork }, NOT_NOW);
export const switchTo = (host: HostClient, id: string, to: SwitchTo, stopWork: boolean): Promise<SwitchAnswer> => press(host, FIRST_MATE_METHODS.switch, { id, to, stopWork }, NOT_NOW);
export const makeDraft = (host: HostClient, conversation: string): Promise<DoneAnswer> => press(host, FIRST_MATE_METHODS.draft, { conversation }, NOT_NOW);
export const dropDraft = (host: HostClient, conversation: string): Promise<DoneAnswer> => press(host, FIRST_MATE_METHODS.dropDraft, { conversation }, NOT_NOW);
export const sendDraft = (host: HostClient, draft: SendDraftRequest): Promise<SendDraftAnswer> => press(host, FIRST_MATE_METHODS.sendDraft, draft, "This request could not be sent right now.");

export const closeUpdate = (host: HostClient): Promise<DoneAnswer> => press(host, FIRST_MATE_METHODS.closeUpdate, {}, NOT_NOW);

export const readFiles = (host: HostClient): Promise<FilesAnswer> => ask(host, FIRST_MATE_METHODS.files);
export const deleteFile = (host: HostClient, name: string): Promise<DoneAnswer> => press(host, FIRST_MATE_METHODS.deleteFile, { name }, `${name} was not deleted.`);
export const addFiles = (host: HostClient, request: string, files: SessionFile[]): Promise<DoneAnswer> => press(host, FIRST_MATE_METHODS.addFiles, { request, files }, NOT_NOW);

export const readDocument = (host: HostClient, name: MateDocument): Promise<MateDocumentAnswer> => ask(host, FIRST_MATE_METHODS.document, { name });
export const writeDocument = (host: HostClient, name: MateDocument, text: string, version: string | null): Promise<MateDocumentAnswer | Refused> => press(host, FIRST_MATE_METHODS.writeDocument, { name, text, version }, `${name} was not saved.`);
export const readSettings = (host: HostClient): Promise<MateSettings> => ask(host, FIRST_MATE_METHODS.settings);
export const setSettings = (host: HostClient, to: SetMateSettingsRequest): Promise<SetMateSettingsAnswer> => press(host, FIRST_MATE_METHODS.setSettings, to, "This was not saved.");
