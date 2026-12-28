// The questions a session view asks Crew's backend.

import { type HostClient, HostError, type JsonValue } from "pomade-kit/sdk";

import { APP_ID } from "../../app";
import type { InsideAnswer } from "../../engine/insideApi";
import { SESSION_METHODS, type SessionAnswer, type SessionCancel, type SessionEarlier, type SessionFile, type SessionFilePartRequest, type SessionFound, type SessionKey, type SessionPicture, type SessionResult, type SessionSend } from "../../engine/sessionApi";
import { isSilent } from "../core/backend";

/** A long session is read from its file at first. */
const READ_MS = 15_000;
/** Words go to an engine that may be taking files in with them. */
const SEND_MS = 30_000;

const ask = async <Answer>(host: HostClient, method: string, params: object, timeoutMs = READ_MS): Promise<Answer> => (await host.apps.call<JsonValue>(APP_ID, method, params as JsonValue, { timeoutMs })) as Answer;

export const findSession = (host: HostClient, session: string): Promise<SessionFound> => ask(host, SESSION_METHODS.find, { session });
export const readSession = (host: HostClient, key: SessionKey, held: string | undefined): Promise<SessionAnswer> => ask(host, SESSION_METHODS.read, { ...key, ...(held === undefined ? {} : { held }) });
export const readEarlier = (host: HostClient, key: SessionKey, before: number): Promise<SessionEarlier> => ask(host, SESSION_METHODS.earlier, { ...key, before });
/** Asks no agent anything; a client that runs counts its context for it. */
export const readInside = (host: HostClient, key: SessionKey): Promise<InsideAnswer> => ask(host, SESSION_METHODS.inside, key);
export const readResult = (host: HostClient, key: SessionKey, ref: string): Promise<SessionResult | null> => ask(host, SESSION_METHODS.result, { ...key, ref });
export const readPicture = (host: HostClient, key: SessionKey, ref: string): Promise<SessionPicture | null> => ask(host, SESSION_METHODS.picture, { ...key, ref });

/** Why it was not done, a sentence; undefined when it was. */
async function reasonOf(done: Promise<SessionSend>, otherwise: string): Promise<string | undefined> {
  try {
    const said = await done;
    return said.status === "refused" ? said.reason || otherwise : undefined;
  } catch (error) {
    console.error("Crew: a session was not reached", error);
    if (isSilent(error)) return "Crew’s background part does not answer. Try again in a moment.";
    return error instanceof HostError && error.code === "invalid-params" ? error.message : otherwise;
  }
}
export const sendPart = (host: HostClient, key: SessionKey, part: Omit<SessionFilePartRequest, keyof SessionKey>): Promise<null> => ask(host, SESSION_METHODS.file, { ...key, ...part }, SEND_MS);
export const sendWords = (host: HostClient, key: SessionKey, text: string, files: readonly SessionFile[]): Promise<string | undefined> => reasonOf(ask<SessionSend>(host, SESSION_METHODS.send, { ...key, text, files }, SEND_MS), "This line could not be sent right now.");
/** The Owner's words once the message is cancelled; else why it was not, a sentence. */
export async function cancelLine(host: HostClient, key: SessionKey, id: string): Promise<{ text: string } | { reason: string }> {
  let text = "";
  const reason = await reasonOf(
    ask<SessionCancel>(host, SESSION_METHODS.cancel, { ...key, id }).then((said) => {
      if (said.status === "heard") return { status: "refused", reason: "The Group Leader has heard this message already." };
      text = said.text;
      return { status: "done" };
    }),
    "This message could not be cancelled right now.",
  );
  return reason === undefined ? { text } : { reason };
}
export const stopTurn = (host: HostClient, key: SessionKey): Promise<string | undefined> => reasonOf(ask<SessionSend>(host, SESSION_METHODS.interrupt, key), "Its turn could not be stopped right now.");
