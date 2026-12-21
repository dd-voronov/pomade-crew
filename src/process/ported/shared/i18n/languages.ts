/**
 * The language fact (docs/i18n.md): which language the app speaks, which
 * way its text runs, and how a computer's own list of languages picks one.
 * Every process reads the same rules from here; this file imports nothing,
 * so the message compiler (scripts/generate-messages.ts) reads it too.
 */

/** The language every message is written in first, and the one any missing translation falls back to. */
export const SOURCE_LANGUAGE = "en";

/**
 * The made-up languages a test reads the window in (docs/i18n.md,
 * "The pseudo-languages"), compiled from the English catalog and never
 * picked from a computer's own languages: `en-XA` marks and lengthens every
 * message, so a word that skipped the catalog stands out, and `ar-XB` runs
 * every message right to left, so a layout that assumes left to right does.
 */
export const PSEUDO_LANGUAGES = ["en-XA", "ar-XB"] as const;
export type PseudoLanguage = (typeof PSEUDO_LANGUAGES)[number];

export function isPseudoLanguage(tag: string): tag is PseudoLanguage {
  return (PSEUDO_LANGUAGES as readonly string[]).includes(tag);
}


/**
 * The locale the language's own numbers, money and fixed dates are written
 * in: English keeps the US forms the app has always written (`1,234`,
 * `$12.50`), a pseudo-language its base language's, and every other
 * language its own tag.
 */
export function languageFormatTag(tag: string): string {
  if (tag === SOURCE_LANGUAGE) return "en-US";
  if (isPseudoLanguage(tag)) return tag.slice(0, 2);
  return tag;
}

/**
 * The language the crew writes to the captain in (docs/i18n.md, "The
 * crew's language"): the language the app speaks, except that a
 * pseudo-language, which only a test reads the window in, is written as
 * English.
 */
export function writtenLanguage(tag: string): string {
  return isPseudoLanguage(tag) ? SOURCE_LANGUAGE : tag;
}

/**
 * A language as served text names it, in English with its tag:
 * `English (en)`, `Simplified Chinese (zh-Hans)`. A tag the runtime has no
 * name for is named by the tag alone.
 */
export function servedLanguageName(tag: string): string {
  let name: string | undefined;
  try {
    name = new Intl.DisplayNames([SOURCE_LANGUAGE], { type: "language" }).of(tag);
  } catch {
    return tag;
  }
  return name && name !== tag ? `${name} (${tag})` : tag;
}

