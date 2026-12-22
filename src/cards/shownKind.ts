import { type Card, cardKind, type CardKind } from "pomade-kit/cards";

import { heldMerges } from "../process/ported/shared/mergeHeld.ts";

/** The card's kind as the Owner sees it: a merge card stays one while its Merge is held. */
export const shownKind = (card: Card): CardKind => (heldMerges(card.body) ? "merge" : cardKind(card));
