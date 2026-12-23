// The files of a card of an engine's, in pomade-kit's layout: the card, its thread and its pictures. Made from what the
// engine gives alone, so the same card always gives the same files.

import { cardFileText, cardPaths, type SavedCard, threadLineText } from "pomade-kit/cards";

import { htmlTags, withAttributes } from "../../cards/htmlTags.ts";
import { type EngineMessage, type OwnShown, pictureFile } from "./cardShapes.ts";

export type FilesOfCard = {
  /** Paths under the cards folder. `files` is the folder of its pictures. */
  paths: ReturnType<typeof cardPaths>;
  card: string;
  /** Empty for a card nobody wrote on. */
  thread: string;
  /** By the file's name in that folder: the file it is a copy of, from the engine's data. */
  pictures: Map<string, string>;
};

const MATES_CARD = "card-fm-";
const OWN_MATES_CARD = `${MATES_CARD}own-`;
const ID_MAX = 128;
/**
 * A card's id in its file's name. A first mate names its cards itself, so one in a terminal may have had the same name
 * in the same folder; all other cards have their task's id in theirs.
 */
export const fileIdOf = (cardId: string): string => (cardId.startsWith(MATES_CARD) ? `${OWN_MATES_CARD}${cardId.slice(MATES_CARD.length)}`.slice(0, ID_MAX).replace(/-+$/, "") : cardId);

/** The name of a picture of the engine's, `<task>-<32 hex>.<ending>`, as Crew keeps one: without the task. */
const keptAs = (name: string): string => /[\da-f]{32}\.[a-z]+$/.exec(name)?.[0] ?? name;

/** The body with each picture named as one that lies in the card's folder. */
function pictured(body: string): { body: string; pictures: Map<string, string> } {
  const pictures = new Map<string, string>();
  let text = "";
  let at = 0;
  for (const tag of htmlTags(body)) {
    const file = tag.name === "img" && !tag.closes ? pictureFile(tag.attributes.get("src")?.value ?? "") : undefined;
    if (!file) continue;
    const name = keptAs(file.name);
    pictures.set(name, file.path);
    text += body.slice(at, tag.start) + withAttributes(body, tag, { src: `crew-picture:${name}` });
    at = tag.end;
  }
  return { body: text + body.slice(at), pictures };
}

/** What a line has beside its words, such as marks on a picture, may be in a form the kit does not know: then the words go alone. */
function lineOf({ id: _id, cardId: _cardId, ...message }: EngineMessage & { cardId?: string }): string {
  try {
    return threadLineText({ kind: "message", ...message });
  } catch {
    const { who, text, at } = message;
    return threadLineText({ kind: "message", who, text, at });
  }
}

/** Throws for a card that no file of the kit's can hold. */
export function filesOfCard({ saved }: Pick<OwnShown, "saved">, messages: readonly EngineMessage[]): FilesOfCard {
  const { body, pictures } = pictured(saved.card.body);
  const id = fileIdOf(saved.card.id);
  const kept = saved.card.pictures?.map((picture) => ({ ...picture, id: picture.id.slice(-32) }));
  const card: SavedCard = { ...saved, card: { ...saved.card, id, body, ...(kept ? { pictures: kept } : {}) } };
  return {
    paths: cardPaths({ owner: saved.owner, cardId: id }),
    card: cardFileText(card),
    thread: messages.map(lineOf).join(""),
    pictures,
  };
}
