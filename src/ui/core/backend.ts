// Asking Crew's backend for cards, through Pomade. The backend starts beside the frames, so the first asks
// may find nobody: they are asked again until it answers.

import type { AgentTabChangedPayload } from "pomade-kit/protocol";
import { HostError, type HostClient, type JsonValue } from "pomade-kit/sdk";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  type AnswerAnswer,
  type AnswerRequest,
  type CardLane,
  type CardLeftOut,
  type CardList,
  type FileAnswer,
  type CardsChanged,
  CARD_METHODS,
  type CommentAnswer,
  type CommentRequest,
  CARDS_CHANGED,
  type OpenAgentAnswer,
  type OpenPageAnswer,
  type PictureAnswer,
  type ReadAnswer,
  type ReviewRequest,
  type SentAnswer,
} from "../../cards/api";
import { APP_ID } from "../../app";
import { ENGINE_METHODS } from "../../engine/api";
import { type PutBackAnswer, WORK_METHODS } from "../../engine/workApi";
import { onBackendStart } from "./backendStarts";

/** `silent`: the backend has not answered for a while; asking goes on. */
export type Loaded<T> = { status: "loading" | "silent" } | { status: "ready"; value: T };

const ASK_AGAIN_MS = 1000;
const SILENT_AFTER = 5;
/** Resuming a session starts its agent, which takes a while. */
const OPEN_AGENT_MS = 20_000;

const NO_EVENTS: readonly string[] = [];

/** The backend is not there, or did not answer in time. */
export const isSilent = (error: unknown): boolean => error instanceof HostError && (error.code === "app-absent" || error.code === "app-not-responding");

export const listCards = (host: HostClient, projectId: string): Promise<CardList> => host.apps.call(APP_ID, CARD_METHODS.list, { projectId }) as Promise<CardList>;

export const readCard = (host: HostClient, projectId: string, cardId: string): Promise<ReadAnswer> =>
  host.apps.call<JsonValue>(APP_ID, CARD_METHODS.read, { projectId, cardId }) as Promise<ReadAnswer>;

export const answerCard = (host: HostClient, request: AnswerRequest & { projectId: string }): Promise<AnswerAnswer> =>
  host.apps.call<JsonValue>(APP_ID, CARD_METHODS.answer, JSON.parse(JSON.stringify(request)) as JsonValue) as Promise<AnswerAnswer>;

export const commentOnCard = (host: HostClient, request: CommentRequest & { projectId: string }): Promise<CommentAnswer> =>
  host.apps.call<JsonValue>(APP_ID, CARD_METHODS.comment, JSON.parse(JSON.stringify(request)) as JsonValue) as Promise<CommentAnswer>;

export const readPicture = (host: HostClient, projectId: string, cardId: string, src: string): Promise<PictureAnswer> =>
  host.apps.call(APP_ID, CARD_METHODS.picture, { projectId, cardId, src }) as Promise<PictureAnswer>;

export const findFile = (host: HostClient, projectId: string, cardId: string, link: number, at: number): Promise<FileAnswer> =>
  host.apps.call(APP_ID, CARD_METHODS.file, { projectId, cardId, link, at }) as Promise<FileAnswer>;

export const findSent = (host: HostClient, projectId: string, cardId: string, line: number): Promise<SentAnswer> => host.apps.call(APP_ID, CARD_METHODS.sent, { projectId, cardId, line }) as Promise<SentAnswer>;

export const openCardPage = (host: HostClient, projectId: string, cardId: string): Promise<OpenPageAnswer> => host.apps.call(APP_ID, CARD_METHODS.openPage, { projectId, cardId }) as Promise<OpenPageAnswer>;

export const tellReview = (host: HostClient, { projectId, cardId, view, from, to, over }: ReviewRequest & { projectId: string }): Promise<unknown> =>
  host.apps.call(APP_ID, CARD_METHODS.review, { projectId, cardId, view, from, to, over });

/** Sends on a session of Crew's own that waits for the Owner. */
export const continueLane = (host: HostClient, { groupId, lane }: CardLane): Promise<unknown> => host.apps.call(APP_ID, ENGINE_METHODS.continue, { groupId, lane });

/** Puts a copy of a private file back into a crewmate's work, or leaves it out again. Answers what the user has to know, or undefined. */
export async function turnLeftOut(host: HostClient, { groupId, lane }: CardLane, { path, hash, back }: CardLeftOut): Promise<string | undefined> {
  const said = (await host.apps.call(APP_ID, back ? WORK_METHODS.leaveOut : WORK_METHODS.putBack, { groupId, task: lane, files: [{ path, hash }] })) as PutBackAnswer;
  if (said.files.length === 0) return "Nothing was changed. The files that are left out are no longer those the card showed.";
  return said.told ? undefined : `Your choice is kept, but the crewmate could not be asked for a new version of this card. Its next one follows your choice.`;
}

export const openAgent = (host: HostClient, projectId: string, cardId: string): Promise<OpenAgentAnswer> =>
  host.apps.call(APP_ID, CARD_METHODS.openAgent, { projectId, cardId }, { timeoutMs: OPEN_AGENT_MS }) as Promise<OpenAgentAnswer>;

/**
 * What `load` answers, read again after each change of cards `concerns` picks, each change of an agent's tab
 * `tabConcerns` picks, each of Crew's events in `also`, each start of the backend, and at `reload`. Another `load` starts from nothing, and an answer that comes after it is dropped. A read that fails keeps what was shown.
 */
export function useLoaded<T>(host: HostClient, load: () => Promise<T>, concerns: (change: CardsChanged) => boolean, tabConcerns?: (change: AgentTabChangedPayload) => boolean, also: readonly string[] = NO_EVENTS): { loaded: Loaded<T>; reload: () => void } {
  const [state, setState] = useState<{ load: () => Promise<T>; loaded: Loaded<T> }>();
  const askNow = useRef<() => void>(undefined);
  useEffect(() => {
    let current = true;
    let asking = false;
    let stale = false;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const ask = () => {
      clearTimeout(timer);
      if (asking) {
        stale = true;
        return;
      }
      asking = true;
      stale = false;
      load()
        .then(
          (value) => {
            failures = 0;
            if (current) setState({ load, loaded: { status: "ready", value } });
          },
          (error: unknown) => {
            if (!current) return;
            failures += 1;
            if (!isSilent(error)) console.error("Crew: the cards could not be read", error);
            if (failures >= SILENT_AFTER) setState((old) => (old?.load === load && old.loaded.status === "ready" ? old : { load, loaded: { status: "silent" } }));
            timer = setTimeout(ask, ASK_AGAIN_MS);
          },
        )
        .finally(() => {
          asking = false;
          if (current && stale) ask();
        });
    };

    askNow.current = ask;
    const starts = onBackendStart(host, ask);
    const subscriptions = [
      host.events.subscribe(`${APP_ID}:${CARDS_CHANGED}`, (payload) => {
        if (current && concerns(payload as CardsChanged)) ask();
      }),
      ...(tabConcerns
        ? [
            host.events.subscribe("agentTab.changed", (change) => {
              if (current && tabConcerns(change)) ask();
            }),
          ]
        : []),
      ...also.map((event) =>
        host.events.subscribe(`${APP_ID}:${event}`, () => {
          if (current) ask();
        }),
      ),
    ];
    // The first read starts once changes are heard, so none falls between the two.
    Promise.all([starts.heard, ...subscriptions]).then(ask, (error: unknown) => {
      console.error("Crew: changes are not heard", error);
      ask();
    });
    return () => {
      current = false;
      clearTimeout(timer);
      starts.off();
      for (const subscription of subscriptions) subscription.then((heard) => heard.close()).catch(() => undefined);
    };
  }, [host, load, concerns, tabConcerns, also]);
  const reload = useCallback(() => askNow.current?.(), []);
  return { loaded: state?.load === load ? state.loaded : { status: "loading" }, reload };
}
