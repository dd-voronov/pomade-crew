import { formatNumber } from "./i18n/format.ts";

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

