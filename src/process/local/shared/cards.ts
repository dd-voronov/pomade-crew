// Crew's stand-in for the card types the ported messages read from upstream `src/shared/cards.ts`,
// which upstream derives from zod schemas. The card's format belongs to pomade-kit (E-007); the
// messages only read what is typed here.

import type { AttachmentRef } from "./attachments.ts";
import type { CardNote } from "./cardNotes.ts";

/** The captain's answer to one of a card body's own questions. */
export type CardAnswer = {
  name: string;
  values: string[];
  labels?: string[];
  changed: boolean;
  json?: true;
  written?: string;
  skipped?: true;
};

/** What a card's action does when the captain chooses it; the messages only pass it along. */
export type CardEffect = { readonly kind: string };

/** What the captain's choice carried beside it: notes, text files and pictures. */
export type ChoiceCarriedRecord = {
  notes?: CardNote[];
  files?: string;
  pictures?: AttachmentRef[];
};

/** A line on a card's thread: who wrote it, and, on a card not theirs, the contributor's label. */
export type CardMessage = {
  id: number;
  cardId: string;
  who: "captain" | "firstmate" | "crewmate";
  text: string;
  at: number;
  contributor?: { label: string };
};
