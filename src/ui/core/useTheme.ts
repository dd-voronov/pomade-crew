import { useSyncExternalStore } from "react";

const root = document.documentElement;

function subscribe(changed: () => void): () => void {
  const observer = new MutationObserver(changed);
  observer.observe(root, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

/** The page's theme, as the kit's tokens read it from the root element. */
export const useTheme = (): string => useSyncExternalStore(subscribe, () => root.dataset.theme ?? "light");
