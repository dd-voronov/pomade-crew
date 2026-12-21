import { languageFormatTag, SOURCE_LANGUAGE } from "./languages.ts";

/**
 * The language this process speaks (docs/i18n.md, "The language fact"),
 * set once where the process starts: the main process from the computer's
 * own languages, a window's page from its preload's argument. Every
 * compiled message and every format reads it; a process that never sets it
 * speaks English.
 */
let language: string = SOURCE_LANGUAGE;

export function currentLanguage(): string {
  return language;
}


/**
 * The locale for the language's own numbers, money and fixed-form dates:
 * `en-US` in English, as the app has always written them.
 */
export function languageLocale(): string {
  return languageFormatTag(language);
}

