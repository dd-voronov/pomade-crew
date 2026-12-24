// Crew's commands while the crew works in its own sessions. They steer the crew of Pomade's terminals and are that
// crew's reports, so every one of them is refused in words its agent can act on; none reaches an engine. The cards of
// other agents go on as with terminals.

import type { AgentTabInfo } from "pomade-kit/protocol";
import { type ApiHandler, HostError } from "pomade-kit/sdk";

import { type CardCallAnswer, CARD_METHODS, type EmitAnswer } from "../../cards/api.ts";
import { SETTINGS_METHODS } from "../../settings/api.ts";
import { type CrewmateAnswer, TASK_METHODS } from "../../tasks/api.ts";
import { asJson, callerOf, paramsOf } from "../params.ts";
import type { TerminalsCrew } from "./terminalsCrew.ts";

const OFF = "Nothing was changed. The crew works in Crew's own sessions now, and the crew of Pomade's terminals is off.";

export const TERMINALS_OFF = {
  other: `${OFF} No agent in a terminal steers it: the captain does, on Crew's screens.`,
  crewmate: (key: string): string => `${OFF} ${key}, its branch and its cards are kept as they are, and go on when the captain switches back. Say in this terminal where you stopped, and end your turn.`,
  mate: `${OFF} This conversation has ended and is put away. The tasks and the cards of the group are kept as they are, for the first mate there is when the captain switches back. End your turn.`,
} as const;

/** The calls whose answer has no refusal of its own. */
const LISTS: readonly string[] = [TASK_METHODS.list, TASK_METHODS.read];
const CARD_CALLS: readonly string[] = [CARD_METHODS.close, CARD_METHODS.reply, CARD_METHODS.reviseAction];

/** `handlers` with the calls of an agent in a terminal refused: every one on tasks and settings, and that crew's own on cards. */
export function terminalsCalls(handlers: Record<string, ApiHandler>, { crew, tabs }: { crew: Pick<TerminalsCrew, "caller">; tabs: () => Promise<readonly AgentTabInfo[]> }): Record<string, ApiHandler> {
  /** Why the caller is refused, told by its tab. */
  const wordsFor = async (tabId: string): Promise<{ words: string; isOfCrew: boolean }> => {
    const who = crew.caller({ tabId }, await tabs());
    if (!who) return { words: TERMINALS_OFF.other, isOfCrew: false };
    return { words: who.is === "mate" ? TERMINALS_OFF.mate : TERMINALS_OFF.crewmate(who.task.key), isOfCrew: true };
  };
  const refusedCalls = [...Object.values(TASK_METHODS), ...Object.values(SETTINGS_METHODS)].map((method): [string, ApiHandler] => [
    method,
    async (raw, context) => {
      const own = handlers[method];
      const caller = callerOf(paramsOf(raw ?? {}));
      if (!caller && own) return own(raw, context);
      const { words } = caller ? await wordsFor(caller.tabId) : { words: TERMINALS_OFF.other };
      if (LISTS.includes(method)) throw new HostError("app-error", words);
      return asJson({ status: "refused", refusal: words } satisfies CrewmateAnswer);
    },
  ]);
  const cardCalls = [CARD_METHODS.emit, ...CARD_CALLS].map((method): [string, ApiHandler] => [
    method,
    async (raw, context) => {
      const caller = callerOf(paramsOf(raw));
      const { words, isOfCrew } = caller ? await wordsFor(caller.tabId) : { words: "", isOfCrew: false };
      if (!isOfCrew) return (handlers[method] as ApiHandler)(raw, context);
      return asJson(method === CARD_METHODS.emit ? ({ status: "refused", refusal: words } satisfies EmitAnswer) : ({ status: "refused", text: words } satisfies CardCallAnswer));
    },
  ]);
  return { ...handlers, ...Object.fromEntries([...refusedCalls, ...cardCalls]) };
}
