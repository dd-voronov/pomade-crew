import type { CardMessage } from "../../../local/shared/cards.ts";

/**
 * Who wrote a thread line, as the crewmate or first mate reading a receipt
 * or refusal about it is told: its contributor's label, or, for a line its
 * card's own answerer wrote, which carries none, the first mate or the
 * card's author.
 */
export function lineWriterWords(line: CardMessage): string {
  // i18n-exempt: served only to the agent reading the receipt or refusal
  return (
    line.contributor?.label ?? (line.who === "firstmate" ? "your first mate" : "the card's author")
  );
}

