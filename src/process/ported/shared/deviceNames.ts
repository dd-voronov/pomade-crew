import type { DeviceChip, DeviceSystem } from "../../local/shared/devices.ts";

/**
 * What a device is called (design skill `copy/Vocabulary.prompt.md`, "a
 * computer, a phone"): every computer - a Mac, a Linux computer, later a
 * Windows one - is a computer, a phone is a phone, and the computer
 * Firstmate is open on is "this computer". The captain chose it for the
 * Linux app (FI3-1432, question 6: "Computer" for every computer, Macs
 * included, and "phone" for a phone).
 *
 * The one owner of those words: a sentence that names this computer or
 * another device reads them here, never its own copy. The ids saved under
 * the older words (the `mac` device kind, the `this-mac` choice of where a
 * task runs) keep their names; only the words a person reads change.
 * macOS's own names for its own settings, such as Remote Login, are not
 * device names and stay where the sentence points at macOS.
 */

/** This computer, as it names itself: mid-sentence and leading one. */
export const HERE = {
  this: "this computer",
  This: "This computer",
} as const;


/** The computer where your first mate lives, named from another one that does not know its name. */
export const HOME = {
  the: "the computer where your first mate lives",
  The: "The computer where your first mate lives",
} as const;

/** Every other computer, by its noun. */
export const COMPUTER = {
  one: "computer",
  One: "Computer",
  many: "computers",
  Many: "Computers",
} as const;


/** A system by the name its maker gives it. */
export const SYSTEM_WORDS: Record<DeviceSystem, string> = {
  macos: "macOS",
  linux: "Linux",
  windows: "Windows",
  ios: "iOS",
  // i18n-exempt: a product name
  android: "Android",
};

/**
 * A chip in a person's words: Apple silicon or Intel on a Mac, and Arm or
 * Intel or AMD on another system. With no system said, a Mac's words.
 */
export function chipWords(chip: DeviceChip, system?: DeviceSystem): string {
  const mac = system === undefined || system === "macos";
  if (chip === "arm64") return mac ? "Apple silicon" : "Arm";
  return mac ? "Intel" : "Intel or AMD";
}
