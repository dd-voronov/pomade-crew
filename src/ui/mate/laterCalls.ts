// What the screen asks of the first mate's own session, which this build of Crew may not have. The one place that names
// its methods and shapes. A method the backend does not have is told apart from one that failed: the screen shows that
// the first mate is not there.

import { HostError, type HostClient, type JsonValue } from "pomade-kit/sdk";

import { APP_ID } from "../../app";
import { act } from "./crewCalls";

const METHODS = {
  /** `{ groupId }` → `MateAnswer` */
  read: "mates.read",
  /** `{ groupId, text }` → `MateSend` */
  send: "mates.send",
} as const;

/**
 * `doing` is what it does now, in a few words; `exchange` its last lines with the Owner, oldest first; `tabId` the tab
 * its session is open in, if any.
 */
export type MateAnswer = { doing: string; tabId?: string; exchange: { who: "you" | "mate"; text: string }[] };
export type MateSend = { status: "done" } | { status: "refused"; reason: string };

/** This build turned out not to have the first mate: it is not asked for again. */
let missing = false;

export async function readMate(host: HostClient, groupId: string): Promise<MateAnswer | "absent"> {
  if (missing) return "absent";
  try {
    return (await host.apps.call(APP_ID, METHODS.read, { groupId })) as MateAnswer;
  } catch (error) {
    if (!(error instanceof HostError) || error.code !== "unknown-method") throw error;
    missing = true;
    return "absent";
  }
}

export const tellMate = (host: HostClient, groupId: string, text: string): Promise<string | undefined> =>
  act("The message was not sent", async () => {
    const said = (await host.apps.call<JsonValue>(APP_ID, METHODS.send, { groupId, text })) as MateSend;
    return said.status === "refused" ? said.reason : undefined;
  });
