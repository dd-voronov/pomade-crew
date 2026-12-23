// The other way the crew can work, as a screen that asks for one of its cards or tasks hears of it: a tab left from that
// way says that its card is kept, and not that it is gone.

import { existsSync } from "node:fs";
import { join } from "node:path";

import type { ApiHandler } from "pomade-kit/sdk";

import { CARD_METHODS, type MissingAnswer } from "../../cards/api.ts";
import type { Sessions } from "../../engine/api.ts";
import { SCREEN_METHODS } from "../../tasks/onScreen.ts";
import { asJson, neededText, paramsOf } from "../params.ts";

export const ENGINES_FOLDER = "Apps/pomade-crew/engine";

/** Which way that is off has a card or a task, by the id the call gives, or may have it. */
export type OffWay = { card: (cardId: string) => Sessions | undefined; task: (task: string) => Sessions | undefined };

/** With the crew in terminals: only an engine can read what is in the engines' data. */
export const ownMayHave = (workspace: string): OffWay => {
  const may = (): Sessions | undefined => (existsSync(join(workspace, ENGINES_FOLDER)) ? "own" : undefined);
  return { card: may, task: may };
};

/** `handlers` whose `missing` says which way that is off has it. */
export function tellingOffWay(handlers: Record<string, ApiHandler>, off: OffWay): Record<string, ApiHandler> {
  const telling = (method: string, name: string, way: (id: string) => Sessions | undefined): Record<string, ApiHandler> => {
    const read = handlers[method];
    if (!read) return {};
    return {
      [method]: async (raw, context) => {
        const answer = await read(raw, context);
        if ((answer as { status?: unknown }).status !== "missing") return answer;
        const has = way(neededText(paramsOf(raw), name));
        return has === undefined ? answer : asJson({ status: "missing", off: has } satisfies MissingAnswer);
      },
    };
  };
  return { ...handlers, ...telling(CARD_METHODS.read, "cardId", off.card), ...telling(SCREEN_METHODS.read, "task", off.task) };
}
