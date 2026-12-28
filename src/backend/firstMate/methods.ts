// The API of the workspace's First Mate (`src/firstMate/api.ts`), and the one event that says any of it may have changed.

import type { ApiHandler, HostClient } from "pomade-kit/sdk";

import { ABOUT_MAX, type AboutAnswer, type CallBackAnswer, FIRST_MATE_CHANGED, FIRST_MATE_METHODS, type FirstMateAnswer, MATE_DOCUMENTS, type MateDocument, type MateDocumentAnswer, type PickAnswer, type SendAnswer } from "../../firstMate/api.ts";
import { groupList } from "../../groups/tree.ts";
import { pickIn } from "../../tasks/models.ts";
import { closedToOthers } from "../closedToOthers.ts";
import { asJson, invalid, neededText, paramsOf, type Params, textOf } from "../params.ts";
import type { MateDocuments } from "./documents.ts";
import type { Abouts } from "./knows.ts";
import type { Looked } from "./looked.ts";
import type { WorkspaceMate } from "./mate.ts";
import type { MateChoices } from "./settings.ts";

/** Much changes in several steps at once. */
const SETTLES_MS = 150;

export type FirstMateMethodsOptions = {
  host: () => HostClient | undefined;
  list: () => ReturnType<HostClient["project"]["list"]>;
  read: () => Promise<FirstMateAnswer>;
  mate: Pick<WorkspaceMate, "send" | "pick" | "callBack">;
  abouts: Abouts;
  documents: MateDocuments;
  choices: Pick<MateChoices, "read" | "set">;
  looked: Looked;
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

export function firstMateMethods({ host, list, read, mate, abouts, documents, choices, looked, say, settlesMs = SETTLES_MS }: FirstMateMethodsOptions): FirstMateMethods {
  let settling: NodeJS.Timeout | undefined;
  let stopped = false;
  const changed = (): void => {
    if (stopped) return;
    settling ??= setTimeout(() => {
      settling = undefined;
      host()?.events.publish(FIRST_MATE_CHANGED, {}).catch((error: unknown) => say(`${FIRST_MATE_CHANGED} was not published: ${String(error)}`));
    }, settlesMs);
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
        // As it was written: spaces and lines too.
        [FIRST_MATE_METHODS.send]: (raw) => {
          const { text, files = [] } = paramsOf(raw);
          if (!Array.isArray(files)) return invalid("files is not a list.");
          if (files.length > 0) return Promise.resolve(asJson({ status: "refused", reason: "The First Mate cannot pass files on. Send the message with its files to the group itself." } satisfies SendAnswer));
          return Promise.resolve(asJson(mate.send(typeof text === "string" ? text : invalid("Give a text."))));
        },
        [FIRST_MATE_METHODS.pick]: async (raw) => {
          const params = paramsOf(raw);
          const [request, groupId] = [neededText(params, "request"), neededText(params, "groupId")];
          const group = groupList(await list()).groups.find(({ id }) => id === groupId);
          return asJson(group ? await mate.pick(request, { id: group.id, name: group.name }, stopsWork(params)) : ({ status: "missing" } satisfies PickAnswer));
        },
        [FIRST_MATE_METHODS.callBack]: async (raw) => {
          const params = paramsOf(raw);
          return asJson((await mate.callBack(neededText(params, "request"), stopsWork(params))) satisfies CallBackAnswer);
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
          const { model, instructions } = paramsOf(raw);
          const pick = model === undefined || model === null ? model : (pickIn(model) ?? invalid("model has no model and effort."));
          if (instructions !== undefined && typeof instructions !== "boolean") return invalid("instructions is not true or false.");
          const answer = await choices.set({ ...(pick === undefined ? {} : { model: pick }), ...(instructions === undefined ? {} : { instructions }) });
          if (answer.status === "ok") changed();
          return asJson(answer);
        },
        [FIRST_MATE_METHODS.looked]: (raw) => {
          looked.note(neededText(paramsOf(raw), "groupId"));
          changed();
          return Promise.resolve(null);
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
