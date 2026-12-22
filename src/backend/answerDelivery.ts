// Takes an answer's text to the agent that wrote the card, kept and tried again until it is there
// (`keptTexts.ts`), in the app's machine-local state: `answers/<owner>/<card-id>.json`.

import { join } from "node:path";

import { cardPaths, cardPlaceOf, type CardPlace } from "pomade-kit/cards";

import type { CardDelivery } from "../cards/api.ts";
import { DELIVERY_WORDS } from "../cards/deliveryWords.ts";
import type { WantedAgent } from "./cardAgents.ts";
import { CARD_FILE_END } from "./cardFiles.ts";
import { agentTextProblem, type Carried, keptTexts, type KeptTexts, type KeptTextsOptions } from "./keptTexts.ts";

export type AnswerDelivery = Pick<KeptTexts, "tabChanged" | "tryAll" | "stop"> & {
  /**
   * Keeps the text for the agent that wrote this card and sends it as soon as it can. When it returns, the
   * text is on disk. A second text for the card goes after the first. Throws for a text Pomade can never
   * send (`answerTextProblem`).
   */
  deliverAnswer(place: CardPlace, text: string): void;
  /** Whether the card's last answer was delivered, and why not yet; null for a card with none. */
  of(place: CardPlace): CardDelivery | null;
};

export type AnswerDeliveryOptions = Pick<KeptTextsOptions, "agentTabs" | "say" | "now" | "retryMs"> & {
  state: string;
  /** Who wrote the card; undefined when nothing tells. */
  agentOf: (place: CardPlace) => WantedAgent | undefined;
  /** What the text carries beside the answer, asked when it is about to be typed. */
  carry?: (place: CardPlace, text: string) => Promise<Carried>;
  /** The card's delivery is not what it was. */
  changed: (place: CardPlace) => void;
};

const ANSWER = "The answer's text";

/** Why Pomade can never send this text to an agent; undefined when it can. */
export const answerTextProblem = (text: string): string | undefined => agentTextProblem(text, ANSWER);

const keyOf = (place: CardPlace): string => cardPaths(place).files;
const placeOf = (key: string): CardPlace | undefined => cardPlaceOf(`${key}${CARD_FILE_END}`);

export function answerDelivery({ state, agentOf, carry, changed, ...rest }: AnswerDeliveryOptions): AnswerDelivery {
  const texts = keptTexts({
    ...rest,
    folder: join(state, "answers"),
    what: ANSWER,
    agentOf: (key) => {
      const place = placeOf(key);
      return place && agentOf(place);
    },
    ...(carry
      ? {
          carry: (key: string, text: string): Promise<Carried> => {
            const place = placeOf(key);
            return place ? carry(place, text) : Promise.resolve({ text, sent: () => {} });
          },
        }
      : {}),
    changed: (key) => {
      const place = placeOf(key);
      if (place) changed(place);
    },
  });
  return {
    deliverAnswer: (place, text) => texts.deliver(keyOf(place), text),
    of: (place) => {
      const delivery = texts.of(keyOf(place));
      return delivery?.status === "waiting" ? { ...delivery, reason: DELIVERY_WORDS[delivery.why] } : delivery;
    },
    tabChanged: texts.tabChanged,
    tryAll: texts.tryAll,
    stop: texts.stop,
  };
}
