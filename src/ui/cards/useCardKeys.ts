// ⌘1, ⌘2 and so on press a card's buttons, from the last to the first: the main one is ⌘1. The page hears them wherever the
// keyboard is in Crew's tab, also in the card's body, whose frame passes them on (`body/bridge.ts`).

import { type RefObject, useEffect } from "react";

import { takesKeyPress } from "../core/presses";

/** As many buttons as there are number keys. */
export const KEYS_MAX = 9;

/** The number of the key of button number `at` of `count`; undefined past the last key. */
export const keyOf = (at: number, count: number): number | undefined => (count - at > KEYS_MAX ? undefined : count - at);

/** The number that is pressed with Cmd alone. By its place on the keyboard: some layouts have another sign there. */
export function numberPressed({ code, metaKey, ctrlKey, altKey, shiftKey }: Pick<KeyboardEvent, "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">): number | undefined {
  const number = /^(?:Digit|Numpad)([1-9])$/.exec(code)?.[1];
  return number === undefined || !metaKey || ctrlKey || altKey || shiftKey ? undefined : Number(number);
}

/** `presses`: what each button does, in the order they stand; undefined for one that is off. */
export function useCardKeys(card: RefObject<HTMLElement | null>, presses: readonly ((() => void) | undefined)[]): void {
  useEffect(() => {
    if (presses.length === 0) return;
    const press = (event: KeyboardEvent) => {
      const number = numberPressed(event);
      const element = card.current;
      if (number === undefined || number > presses.length || event.defaultPrevented || event.isComposing) return;
      // Another popup may cover it.
      if (!element?.checkVisibility({ visibilityProperty: true }) || element.closest("[inert]")) return;
      // The key is the card's, also where the button is off.
      event.preventDefault();
      if (takesKeyPress(element, event)) presses[presses.length - number]?.();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  });
}
