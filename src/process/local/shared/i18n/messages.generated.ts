// Crew's stand-in for upstream `src/shared/i18n/messages.generated.ts`, which the app builds from its
// message catalog. The ported text reads only these, in English, from the ported catalog.

import card from "../../../ported/shared/i18n/messages/en/card.json";
import merge from "../../../ported/shared/i18n/messages/en/merge.json";

export const cardNoteEmpty = (): string => card.cardNoteEmpty;
export const cardHeadingWhy = (): string => card.cardHeadingWhy;
export const cardHeadingWhatChanged = (): string => card.cardHeadingWhatChanged;
export const cardHeadingBefore = (): string => card.cardHeadingBefore;
export const cardHeadingAfter = (): string => card.cardHeadingAfter;
export const mergeHeldCommitted = (): string => merge.mergeHeldCommitted;
export const mergeRefusedCommitted = (): string => merge.mergeRefusedCommitted;
export const mergeRefusedEarlier = (): string => merge.mergeRefusedEarlier;
export const mergeRefusedUnpushed = (): string => merge.mergeRefusedUnpushed;
export const cardAnswerDoneRest = (key: string): string => card.cardAnswerDoneRest.replace("{key}", key);
