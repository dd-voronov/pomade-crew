// The line of Crew's on a crewmate's card that names its pull request: at the end of a merge card, and on top of
// the note that stands for one when the account may not merge and the maintainer decides.

import type { EmitCardParams } from "pomade-kit/cards";

import { escapeCardText } from "../process/ported/core/orchestrator/cardText.ts";
import type { PullRequestName } from "./api.ts";

const MARK = "data-crew-pull-request";
const LINE = new RegExp(`<p[^>]* ${MARK}[^>]*>.*?</p>`, "g");

const link = ({ number, url }: PullRequestName): string => `<a href="${escapeCardText(url)}">Pull request #${number}</a>`;

/** The body with the line; an agent that revises its card may send the last one back with it. */
export function withPullRequestLine(body: string, pullRequest: PullRequestName, maintainer?: string): string {
  const own = body.replace(LINE, "");
  if (maintainer === undefined) return `${own}<p ${MARK}="">${link(pullRequest)}</p>`;
  const words = `is open in ${escapeCardText(maintainer)}. The account on this computer cannot merge it there: its maintainer decides.`;
  return `<p class="inf-panel" ${MARK}=""><strong>${link(pullRequest)} ${words}</strong></p>${own}`;
}

/** What a merge card asks for that a note does not have. */
export function asNote(params: EmitCardParams): EmitCardParams {
  const { actions: _actions, risk: _risk, required_actions: _required, ...note } = params as EmitCardParams & Record<"risk" | "required_actions", unknown>;
  return note as EmitCardParams;
}
