// Pomade's theme on the page, and as values for what the page's style sheet does not reach: the frame of a card's body.

import { followTheme, type HostClient, type Theme } from "pomade-kit/sdk";
import { useSyncExternalStore } from "react";

/** Light or dark, and the theme's own colours by CSS variable name: none in a Pomade that says only light or dark. */
export type PageTheme = { base: Theme; tokens: Readonly<Record<string, string>> };

let theme: PageTheme = { base: "light", tokens: {} };
const listeners = new Set<() => void>();
const listen = (hear: () => void): (() => void) => {
  listeners.add(hear);
  return () => void listeners.delete(hear);
};

export const pageTheme = (): PageTheme => theme;
/** Draws again at every change, also from one dark theme to another, which `data-theme` does not tell. */
export const useTheme = (): PageTheme => useSyncExternalStore(listen, pageTheme);

/** For as long as the page stands. */
export function followPageTheme(host: Pick<HostClient, "theme">): void {
  const take = (): void => {
    theme = { base: host.theme.get(), tokens: host.theme.info()?.tokens ?? {} };
    for (const each of listeners) each();
  };
  followTheme(host);
  take();
  host.theme.onChange(take);
}
