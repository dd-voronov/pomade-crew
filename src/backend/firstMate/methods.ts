// The API of the workspace's First Mate (`src/firstMate/api.ts`), and the one event that says any of it may have changed.

import type { JsonValue } from "pomade-kit/protocol";
import type { ApiHandler, HostClient } from "pomade-kit/sdk";

import { ABOUT_MAX, type AboutAnswer, type CallBackAnswer, type ConversationAnswer, type DoneAnswer, type FileAnswer, type FilesAnswer, FIRST_MATE_CHANGED, FIRST_MATE_METHODS, type FirstMateAnswer, MATE_DOCUMENTS, type MateDocument, type MateDocumentAnswer, type PickAnswer, type RequestAnswer, type SendAnswer, type SendDraftAnswer } from "../../firstMate/api.ts";
import { groupList } from "../../groups/tree.ts";
import { pickIn } from "../../tasks/models.ts";
import { closedToOthers } from "../closedToOthers.ts";
import { filePartOf, type SessionFiles, sessionFilesOf } from "../engine/sessionFiles.ts";
import { asJson, invalid, neededText, paramsOf, type Params, textOf } from "../params.ts";
import type { MateDocuments } from "./documents.ts";
import { isPlainName } from "./files.ts";
import type { Abouts } from "./knows.ts";
import type { Looked } from "./looked.ts";
import type { WorkspaceMate } from "./mate.ts";
import type { MateChoices } from "./settings.ts";
import type { Updates } from "./updates.ts";

/** Much changes in several steps at once. */
const SETTLES_MS = 150;

export type FirstMateMethodsOptions = {
  host: () => HostClient | undefined;
  list: () => ReturnType<HostClient["project"]["list"]>;
  read: () => Promise<FirstMateAnswer>;
  mate: Pick<WorkspaceMate, "send" | "pick" | "addFiles" | "deleteFile" | "callBack" | "switchTo" | "draft" | "sendDraft" | "dropDraft" | "kept" | "isOn">;
  /** On their way to it, as those for a session are. */
  files: Pick<SessionFiles, "part" | "whole" | "drop">;
  abouts: Abouts;
  documents: MateDocuments;
  choices: Pick<MateChoices, "read" | "set">;
  looked: Looked;
  updates: Pick<Updates, "close">;
  /** As often as the event goes out, and also while Pomade is away. */
  settled?: () => void;
  say: (words: string) => void;
  settlesMs?: number;
};

export type FirstMateMethods = {
  handlers: Record<string, ApiHandler>;
  /** Anything that `firstMate.read` tells may be another. */
  changed: () => void;
  stop: () => void;
};

function documentIn(params: Params): MateDocument {
  const name = neededText(params, "name");
  return MATE_DOCUMENTS.find((each) => each === name) ?? invalid(`name is none of ${MATE_DOCUMENTS.join(", ")}.`);
}

function stopsWork({ stopWork = false }: Params): boolean {
  return typeof stopWork === "boolean" ? stopWork : invalid("stopWork is not true or false.");
}

const idsIn = (value: unknown): string[] => (Array.isArray(value) && value.every((each) => typeof each === "string") ? value : invalid("files is not a list of ids."));

/** As it was written: spaces and lines too. */
const writtenIn = ({ text }: Params): string => (typeof text === "string" ? text : invalid("Give a text."));

export function firstMateMethods({ host, list, read, mate, files, abouts, documents, choices, looked, updates, settled = () => {}, say, settlesMs = SETTLES_MS }: FirstMateMethodsOptions): FirstMateMethods {
  let settling: NodeJS.Timeout | undefined;
  let stopped = false;
  const changed = (): void => {
    if (stopped) return;
    settling ??= setTimeout(() => {
      settling = undefined;
      settled();
      host()?.events.publish(FIRST_MATE_CHANGED, {}).catch((error: unknown) => say(`${FIRST_MATE_CHANGED} was not published: ${String(error)}`));
    }, settlesMs);
  };

  /** The top-level group that the Owner names, when Pomade has it. */
  const groupIn = async (params: Params): Promise<{ id: string; name: string } | undefined> => {
    const groupId = neededText(params, "groupId");
    const group = groupList(await list()).groups.find(({ id }) => id === groupId);
    return group && { id: group.id, name: group.name };
  };
  /** The one it is about, when Pomade has it. */
  const named = async (params: Params): Promise<{ kind: "groups" | "projects"; id: string } | undefined> => {
    const [groupId, projectId] = [textOf(params, "groupId"), textOf(params, "projectId")];
    if ((groupId === undefined) === (projectId === undefined)) return invalid("Give a groupId or a projectId.");
    const { groups } = groupList(await list());
    if (groupId !== undefined) return groups.some(({ id }) => id === groupId) ? { kind: "groups", id: groupId } : undefined;
    return projectId !== undefined && groups.some(({ projects }) => projects.some(({ id }) => id === projectId)) ? { kind: "projects", id: projectId } : undefined;
  };
  const aboutOf = ({ kind, id }: { kind: "groups" | "projects"; id: string }): AboutAnswer => ({ status: "ok", about: kind === "groups" ? abouts.group(id) : abouts.project(id) });

  return {
    handlers: closedToOthers(
      {
        [FIRST_MATE_METHODS.read]: async () => asJson(await read()),
        [FIRST_MATE_METHODS.send]: (raw) => {
          const params = paramsOf(raw);
          const chosen = sessionFilesOf(params.files as JsonValue);
          const sent: SendAnswer = mate.send(writtenIn(params), textOf(params, "conversation"), mate.isOn() ? files.whole(chosen) : []);
          if (sent.status === "done") files.drop(chosen);
          return Promise.resolve(asJson(sent));
        },
        [FIRST_MATE_METHODS.filePart]: (raw) => {
          const part = filePartOf(raw);
          if (mate.isOn()) files.part(part);
          return Promise.resolve(null);
        },
        [FIRST_MATE_METHODS.file]: (raw) => Promise.resolve(asJson(mate.kept.file(neededText(paramsOf(raw), "id")) satisfies FileAnswer)),
        [FIRST_MATE_METHODS.files]: () => Promise.resolve(asJson(mate.kept.files() satisfies FilesAnswer)),
        [FIRST_MATE_METHODS.deleteFile]: (raw) => {
          const { name } = paramsOf(raw);
          return Promise.resolve(asJson(mate.deleteFile(isPlainName(name) ? name : invalid("name is no name of a file in the folder.")) satisfies DoneAnswer));
        },
        [FIRST_MATE_METHODS.addFiles]: async (raw) => {
          const params = paramsOf(raw);
          const [request, chosen] = [neededText(params, "request"), sessionFilesOf(params.files as JsonValue)];
          const { groups } = groupList(await list());
          const done: DoneAnswer = mate.addFiles(request, mate.isOn() ? files.whole(chosen) : [], (id) => groups.find((group) => group.id === id));
          if (done.status === "done") files.drop(chosen);
          return asJson(done);
        },
        [FIRST_MATE_METHODS.pick]: async (raw) => {
          const params = paramsOf(raw);
          const [request, group] = [neededText(params, "request"), await groupIn(params)];
          return asJson(group ? await mate.pick(request, group, stopsWork(params)) : ({ status: "missing" } satisfies PickAnswer));
        },
        [FIRST_MATE_METHODS.callBack]: async (raw) => {
          const params = paramsOf(raw);
          return asJson((await mate.callBack(neededText(params, "request"), stopsWork(params))) satisfies CallBackAnswer);
        },
        [FIRST_MATE_METHODS.request]: (raw) => {
          const request = mate.kept.request(neededText(paramsOf(raw), "id"));
          return Promise.resolve(asJson((request ? { status: "ok", request } : { status: "missing" }) satisfies RequestAnswer));
        },
        [FIRST_MATE_METHODS.conversation]: (raw) => {
          const conversation = mate.kept.conversation(neededText(paramsOf(raw), "id"));
          return Promise.resolve(asJson((conversation ? { status: "ok", conversation } : { status: "missing" }) satisfies ConversationAnswer));
        },
        [FIRST_MATE_METHODS.find]: (raw) => Promise.resolve(asJson(mate.kept.find(writtenIn(paramsOf(raw))))),
        [FIRST_MATE_METHODS.draft]: (raw) => Promise.resolve(asJson(mate.draft(neededText(paramsOf(raw), "conversation")))),
        [FIRST_MATE_METHODS.dropDraft]: (raw) => Promise.resolve(asJson(mate.dropDraft(neededText(paramsOf(raw), "conversation")))),
        [FIRST_MATE_METHODS.sendDraft]: async (raw) => {
          const params = paramsOf(raw);
          const [conversation, draft, text] = [neededText(params, "conversation"), neededText(params, "draft"), writtenIn(params)];
          const chosen = params.files === undefined ? undefined : idsIn(params.files);
          const group = await groupIn(params);
          return asJson((group ? mate.sendDraft(conversation, draft, text, group, chosen) : { status: "missing" }) satisfies SendDraftAnswer);
        },
        [FIRST_MATE_METHODS.switch]: async (raw) => {
          const params = paramsOf(raw);
          const { to } = params;
          return asJson(await mate.switchTo(neededText(params, "id"), to === "request" || to === "conversation" ? to : invalid("to is neither request nor conversation."), stopsWork(params)));
        },
        [FIRST_MATE_METHODS.about]: async (raw) => {
          const what = await named(paramsOf(raw));
          return asJson(what ? aboutOf(what) : ({ status: "missing" } satisfies AboutAnswer));
        },
        [FIRST_MATE_METHODS.setAbout]: async (raw) => {
          const params = paramsOf(raw);
          const text = neededText(params, "text").replace(/\s+/g, " ").trim();
          const what = await named(params);
          if (!what) return asJson({ status: "missing" } satisfies AboutAnswer);
          if (text.length > ABOUT_MAX) return asJson({ status: "refused", reason: `The sentence is over ${ABOUT_MAX} characters.` } satisfies AboutAnswer);
          const reason = abouts.set(what.kind, what.id, text);
          if (reason !== undefined) return asJson({ status: "refused", reason } satisfies AboutAnswer);
          changed();
          return asJson(aboutOf(what));
        },
        [FIRST_MATE_METHODS.document]: (raw) => Promise.resolve(asJson({ status: "ok", ...documents.read(documentIn(paramsOf(raw))) } satisfies MateDocumentAnswer)),
        [FIRST_MATE_METHODS.writeDocument]: (raw) => {
          const params = paramsOf(raw);
          const [name, text] = [documentIn(params), neededText(params, "text")];
          const version = params.version === null ? null : neededText(params, "version");
          const written = documents.write(name, text, version);
          if (written) changed();
          return Promise.resolve(asJson((written ? { status: "ok", ...written } : { status: "changed", ...documents.read(name) }) satisfies MateDocumentAnswer));
        },
        [FIRST_MATE_METHODS.settings]: async () => asJson(await choices.read()),
        [FIRST_MATE_METHODS.setSettings]: async (raw) => {
          const { on, model, instructions } = paramsOf(raw);
          const pick = model === undefined || model === null ? model : (pickIn(model) ?? invalid("model has no model and effort."));
          if (instructions !== undefined && typeof instructions !== "boolean") return invalid("instructions is not true or false.");
          if (on !== undefined && typeof on !== "boolean") return invalid("on is not true or false.");
          const answer = await choices.set({ ...(on === undefined ? {} : { on }), ...(pick === undefined ? {} : { model: pick }), ...(instructions === undefined ? {} : { instructions }) });
          if (answer.status === "ok") changed();
          return asJson(answer);
        },
        [FIRST_MATE_METHODS.looked]: (raw) => {
          looked.note(textOf(paramsOf(raw), "groupId"));
          changed();
          return Promise.resolve(null);
        },
        [FIRST_MATE_METHODS.closeUpdate]: () => {
          const reason = updates.close();
          changed();
          return Promise.resolve(asJson((reason === undefined ? { status: "done" } : { status: "refused", reason }) satisfies DoneAnswer));
        },
      },
      [],
    ),
    changed,
    stop() {
      stopped = true;
      clearTimeout(settling);
    },
  };
}
