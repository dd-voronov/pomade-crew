// The card types the ported messages and the merge question read from upstream `src/shared/cards.ts`.
// The card's format is pomade-kit's, so they are its types; the one type the kit does not hold, what a
// choice carried, is declared here.

import type { AttachmentRef } from "./attachments.ts";
import type { CardNote } from "./cardNotes.ts";

export type { CardAnswer, CardEffect, CardMessage, RiskDeclaration } from "pomade-kit/cards";

/** What the captain's choice carried beside it: notes, text files and pictures. */
export type ChoiceCarriedRecord = {
  notes?: CardNote[];
  files?: string;
  pictures?: AttachmentRef[];
};
