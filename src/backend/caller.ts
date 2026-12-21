// Who is calling: from the tab and project a terminal gives its commands, and what Pomade says of that tab
// now, the agent session in it included.

import { createHash } from "node:crypto";

import type { CardOwner, CardWriter } from "pomade-kit/cards";
import { WORKSPACE_OWNER_ID } from "pomade-kit/cards";
import type { AgentTabInfo } from "pomade-kit/protocol";

import type { CardAgent, Caller } from "../cards/api.ts";
import { tabAsSession } from "./cardAgents.ts";

export const ownerOfProject = (projectId: string): CardOwner =>
  projectId === WORKSPACE_OWNER_ID ? { kind: "workspace", id: WORKSPACE_OWNER_ID } : { kind: "project", id: projectId };

/** The caller's project: the one its tab is in now, since a tab can be moved under a running shell. */
export const projectOf = (caller: Caller, tab: AgentTabInfo | undefined): string => tab?.projectId ?? caller.projectId;

/**
 * An agent with no task of Crew's, as the writer of a card. Its ids carry a name made of its session, so a
 * session resumed in another tab still revises its own cards; while Pomade knows no session, the tab stands
 * for it, in the card's `session` as `tab:<id>`.
 */
export function writerOf({ tabId, sessionId }: Pick<CardAgent, "tabId" | "sessionId">, title: string | undefined): CardWriter & { scope: string } {
  const session = sessionId ?? tabAsSession(tabId);
  return { role: "crewmate", session, scope: createHash("sha256").update(session).digest("hex").slice(0, 8), meta: title ?? "" };
}
