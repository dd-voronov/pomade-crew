import type { HostClient } from "pomade-kit/sdk";

import { useSaved } from "../core/useSaved";
import { CARD_WIDTHS, type CardWidth } from "./CardView";

/** The card's width, one for every project: 560 px unless the user chose the wide one. */
export function useCardWidth(host: HostClient): [CardWidth, (width: CardWidth) => void] {
  const [saved, save] = useSaved<number>(host, "cardWidth");
  return [CARD_WIDTHS.find((width) => width === saved) ?? CARD_WIDTHS[0], save];
}
