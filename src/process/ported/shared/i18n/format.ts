import { languageLocale } from "./current.ts";

/**
 * Numbers, money, dates and plural forms in the app's language
 * (docs/i18n.md, "Formats"). Every place the app writes one for a person
 * goes through here, never through a fixed locale: `pnpm check`
 * (scripts/locale-formats.ts) refuses a locale literal or a bare
 * `toLocaleString` anywhere else. In English numbers and money keep the US
 * forms the app always wrote, and dates and times name the computer's own
 * preferred locale outright ("Dates and times").
 */

type When = Date | number;

/** A count or amount in the language's own digits and grouping: `1,234` in English. */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return value.toLocaleString(languageLocale(), options);
}


/**
 * The locale of text served to a model, which stays English whatever the
 * captain's language (docs/i18n.md, "What stays English"): a count in a
 * tool's answer reads `1,234`.
 */
export const SERVED_LOCALE = "en-US";

export function servedNumber(value: number): string {
  return value.toLocaleString(SERVED_LOCALE);
}

export function servedDateTime(at: When, options?: Intl.DateTimeFormatOptions): string {
  return new Date(at).toLocaleString(SERVED_LOCALE, options);
}

