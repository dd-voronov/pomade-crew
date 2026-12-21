import { formatNumber } from "./i18n/format.ts";
import type { Rigor } from "../../local/shared/rigor.ts";

/**
 * The words the app says for the facts it stores (roadmap 1.5, the
 * plain-language pass; the design skill's `copy/Vocabulary.prompt.md` is
 * the one home of the rule and the table). A stored value is a posture, a
 * rigor, a checks state; what a person reads is where a change goes, how
 * carefully it was done, whether the checks passed. Shared maps keep the
 * words consistent, with compact project labels distinct from delivery prose.
 */

/**
 * A word for each state a map knows, typed by those states so a reader
 * naming one gets a string, while a stored value read as a plain string
 * still indexes it (an unknown one reads undefined).
 */
type Words<State extends string> = Readonly<Record<State, string>> &
  Readonly<Partial<Record<string, string>>>;


export const RIGOR_WORDS: Words<Rigor> = {
  quick: "Quick",
  standard: "Default",
  reviewed: "Careful",
};


/**
 * The same counts as a merge card's reference says them in the open
 * (INF-3709's plan): `+316 −13`, the signs alone; the words above ride on
 * rest.
 */
export function changeLinesShortWords(added: number, deleted: number): string {
  return `+${formatNumber(added)} −${formatNumber(deleted)}`;
}

/**
 * A change's lines at a review round as the words served to the crew say
 * them (docs/delivery-rigor.md, "A review handoff on the record"): the
 * written lines first, the generated ones named apart so neither hides
 * the other.
 */
export function roundLinesWords(lines: {
  added: number;
  deleted: number;
  generated?: { added: number; deleted: number };
}): string {
  // i18n-exempt: served to the crew, stays English
  const written = `${changeLinesShortWords(lines.added, lines.deleted)} lines`;
  return lines.generated
    ? // i18n-exempt: served to the crew, stays English
      `${written}, and ${changeLinesShortWords(lines.generated.added, lines.generated.deleted)} in generated files`
    : written;
}

