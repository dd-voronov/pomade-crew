// What the user gave a card and has not sent, as Crew's state in Pomade keeps it: by the card, whatever its revision.

import type { CardAnswer } from "pomade-kit/cards";
import { type PageAnchor, readPageAnchor } from "pomade-kit/page-comments";

import { type CardNote, NOTES_MAX, readNote } from "../../../cards/notes";

/** `anchor` finds the part in the card's body. */
export type UnsentNote = CardNote & { id: string; anchor: PageAnchor };

export type CardDraft = {
  words: string;
  answers: CardAnswer[];
  /** The left out files that are to land, by `versionOf`; undefined while the user changed nothing of them. */
  putBack: readonly string[] | undefined;
  notes: readonly UnsentNote[];
};

/** A draft with nothing of the user's in it is none: a body tells its questions' defaults as answers too. */
export const isEmpty = ({ words, answers, putBack, notes }: CardDraft): boolean => words.trim() === "" && notes.length === 0 && putBack === undefined && !answers.some(({ changed }) => changed);

const isFields = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function readUnsent(value: unknown): UnsentNote[] {
  const note = readNote(value);
  if (!note || !isFields(value)) return [];
  const anchor = readPageAnchor(value.anchor);
  return anchor && typeof value.id === "string" ? [{ ...note, id: value.id, anchor }] : [];
}

/** A draft as it was kept; what does not read as one is left out. */
export function readDraft(value: unknown): CardDraft | undefined {
  if (!isFields(value)) return undefined;
  const { words, answers, putBack, notes } = value;
  return {
    words: typeof words === "string" ? words : "",
    answers: Array.isArray(answers) ? answers.filter((each): each is CardAnswer => isFields(each) && typeof each.name === "string" && Array.isArray(each.values)) : [],
    putBack: Array.isArray(putBack) ? putBack.filter((each) => typeof each === "string") : undefined,
    notes: Array.isArray(notes) ? notes.slice(0, NOTES_MAX).flatMap(readUnsent) : [],
  };
}
