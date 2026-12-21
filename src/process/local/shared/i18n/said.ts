// Crew's stand-in for upstream `src/shared/i18n/said.ts`, the app's i18n machinery. The ported
// messages read two of its functions only for English words, which come from the ported English
// catalog.

import card from "../../../ported/shared/i18n/messages/en/card.json";

/** The catalog's messages that are plain words, with no plural forms. */
type CardMessage = { [K in keyof typeof card]: (typeof card)[K] extends string ? K : never }[keyof typeof card];

/** A message of the catalog, by its name. */
export type SaidPart = { readonly name: CardMessage };

export function saidPart(name: CardMessage): SaidPart {
  return { name };
}

/** A message's English words. */
export function englishOf(part: SaidPart): string {
  return card[part.name];
}
