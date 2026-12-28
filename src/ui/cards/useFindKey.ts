// ⌘F finds words in the card that is open, wherever the keyboard is in Crew's tab, but for what has a use of its own for
// it: a session's view, and a field or a frame outside of the card.

import { type RefObject, useEffect } from "react";

const isFind = ({ key, metaKey, ctrlKey, altKey, shiftKey }: KeyboardEvent): boolean => key.toLowerCase() === "f" && metaKey && !ctrlKey && !altKey && !shiftKey;

const OTHERS = "input, textarea, select, [contenteditable], iframe";

export function useFindKey(card: RefObject<HTMLElement | null>, onFind: () => void): void {
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (!isFind(event) || event.defaultPrevented || event.isComposing) return;
      const element = card.current;
      // Another popup may cover it.
      if (!element?.checkVisibility({ visibilityProperty: true }) || element.closest("[inert]")) return;
      // A key pressed in the card's text comes from its frame, which has the keyboard then.
      const { activeElement } = document;
      if (activeElement?.matches(OTHERS) && !element.contains(activeElement)) return;
      event.preventDefault();
      onFind();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  });
}
