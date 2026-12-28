// What the Owner pressed or wrote on a card, kept from before the engine is asked until it has answered. A press that a
// stop of Crew cut short is found here when the engine runs again: it is sent once more if the engine never had it.

import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";

import type { CardAnswered } from "pomade-kit/cards";

import type { Engine } from "../../engine/contract.ts";
import { whenThere, writeWhole } from "../taskFiles.ts";
import { type EngineCard, type EngineMessage, FIELD_ANSWER } from "./cardShapes.ts";
import type { EngineFiles } from "./sessionFiles.ts";

type Answer = NonNullable<CardAnswered["answers"]>[number];
export type Pressed = { groupId: string; cardId: string; offerId?: string; lifecycleId?: string } & (
  | { does: "choose"; action: string; answers: Answer[]; files?: EngineFiles }
  /** A note's own button, and an ended card's Close. */
  | { does: "note"; answers: Answer[]; files?: EngineFiles }
  /** `answers`: how the card's questions stand. */
  | { does: "reply"; text: string; answers?: Answer[]; files?: EngineFiles }
);
/** `id` names the gesture for the engine too. */
type Kept = Pressed & { id: string; at: number };

export type CardPresses = {
  /** Asks the engine; gives its answer, or rejects with its reason. */
  press: (engine: Pick<Engine, "ask">, pressed: Pressed) => Promise<unknown>;
  /** The group's engine runs again. */
  resume: (groupId: string, engine: Pick<Engine, "ask">) => Promise<void>;
};

export type CardPressesOptions = { file: string; say: (words: string) => void; now?: () => number };

/** The words of the card's field as the engine's one more answer. */
export const withField = (answers: readonly Answer[], words: string): Answer[] => [...answers, ...(words === "" ? [] : [{ name: FIELD_ANSWER, values: [], changed: true, written: words }])];

export function cardPresses({ file, say, now = Date.now }: CardPressesOptions): CardPresses {
  const read = (): Kept[] => {
    try {
      const kept = whenThere(() => readFileSync(file, "utf8"));
      return kept === undefined ? [] : (JSON.parse(kept) as { presses: Kept[] }).presses;
    } catch (error) {
      say(`the presses on cards that a stop cut short could not be read: ${String(error)}`);
      return [];
    }
  };
  let kept = read();
  const save = (next: Kept[]): void => {
    kept = next;
    mkdirSync(dirname(file), { recursive: true });
    writeWhole(file, `${JSON.stringify({ presses: kept })}\n`);
  };
  const forget = (id: string): void => save(kept.filter((each) => each.id !== id));

  const send = (engine: Pick<Engine, "ask">, { id, cardId, offerId, lifecycleId, files, ...what }: Kept): Promise<unknown> => {
    const submission = { id, ...(offerId === undefined ? {} : { offerId }), ...(lifecycleId === undefined ? {} : { lifecycleId }) };
    const { answers = [] } = what;
    if (what.does === "reply") return engine.ask("inf:cards:reply", [cardId, answers.length > 0 || files ? { text: what.text, ...(answers.length > 0 ? { answers } : {}), ...files } : what.text, submission]);
    const value = answers.length > 0 || files ? [{ answers, ...files }] : [];
    if (what.does === "note") return engine.ask("inf:cards:note-done", [cardId, submission, ...value]);
    return engine.ask("inf:cards:act", [cardId, what.action, "chrome", value[0] ?? null, submission]);
  };
  /** Whether the engine never had it: the card is up as the Owner saw it, or their words are not under it. */
  const isNew = async (engine: Pick<Engine, "ask">, press: Kept): Promise<boolean> => {
    if (press.does === "reply") {
      const { messages } = (await engine.ask("inf:cards:thread", [press.cardId])) as { messages: EngineMessage[] };
      return !messages.some(({ who, text, words = text, at }) => who === "captain" && words === press.text && at >= press.at);
    }
    const open = (await engine.ask("inf:cards:list", [])) as EngineCard[];
    return open.some(({ id, offerId }) => id === press.cardId && offerId === press.offerId);
  };

  return {
    async press(engine, pressed) {
      const press: Kept = { ...pressed, id: randomUUID(), at: now() };
      save([...kept, press]);
      try {
        return await send(engine, press);
      } finally {
        forget(press.id);
      }
    },
    async resume(groupId, engine) {
      for (const press of kept.filter((each) => each.groupId === groupId)) {
        try {
          if (await isNew(engine, press)) await send(engine, press);
        } catch (error) {
          say(`what you sent from the card ${press.cardId} before Crew stopped was not taken: ${String(error)}`);
        }
        forget(press.id);
      }
    },
  };
}
