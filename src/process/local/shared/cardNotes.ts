// The note types of upstream `src/shared/cardNotes.ts`, which upstream derives from zod schemas: the shapes of
// the kit's own schema of what a choice carried.

import type { ChoiceCarriedRecord } from "pomade-kit/cards";

export type CardNote = NonNullable<ChoiceCarriedRecord["notes"]>[number];
export type NotePlace = NonNullable<CardNote["place"]>;
export type PlaceBox = NonNullable<NotePlace["box"]>;
export type NotePage = NonNullable<CardNote["page"]>;
export type NoteWhere = NonNullable<CardNote["where"]>;
