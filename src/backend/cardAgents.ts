// The terminal tab and session of the agent that wrote each card, one small file a card in the app's
// machine-local state: `card-agents/<owner>/<card-id>.json`. A tab is this Mac's own, while the cards folder
// travels with the workspace, so it is kept here and not beside the card. A card without its file still
// names its session.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { cardPaths, type CardPlace } from "pomade-kit/cards";

import type { CardAgent } from "../cards/api.ts";

export type CardAgents = {
  keep(place: CardPlace, agent: CardAgent): void;
  of(place: CardPlace): CardAgent | null;
};

export function cardAgents(state: string): CardAgents {
  const fileOf = (place: CardPlace): string => join(state, "card-agents", `${cardPaths(place).files}.json`);
  return {
    keep(place, { tabId, sessionId }) {
      const file = fileOf(place);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(`${file}.tmp`, `${JSON.stringify({ tabId, sessionId })}\n`);
      renameSync(`${file}.tmp`, file);
    },
    of(place) {
      try {
        const { tabId, sessionId } = JSON.parse(readFileSync(fileOf(place), "utf8")) as Partial<Record<keyof CardAgent, unknown>>;
        return typeof tabId === "string" ? { tabId, sessionId: typeof sessionId === "string" ? sessionId : null } : null;
      } catch {
        return null;
      }
    },
  };
}
