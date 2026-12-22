// Whether the keyboard is in a frame of Crew's, which tells a frame that Pomade's window is in front: Pomade does not
// say so, and a frame knows only of its own keyboard. A row pressed in the side panel opens a card while the keyboard
// stays in the panel, so the panel tells the card's frame.

import { useEffect } from "react";

type Said = { type: "who" } | { type: "focus"; frame: string; has: boolean };

const CHANNEL = "pomade-crew:focus";

/** The panel's side: it says when it gets the keyboard and loses it, and when asked. */
export function useAnnounceFocus(): void {
  useEffect(() => {
    const frame = crypto.randomUUID();
    const channel = new BroadcastChannel(CHANNEL);
    const tell = (has: boolean) => channel.postMessage({ type: "focus", frame, has } satisfies Said);
    channel.onmessage = ({ data }: MessageEvent<Said>) => {
      if (data.type === "who") tell(document.hasFocus());
    };
    const got = () => tell(true);
    const lost = () => tell(false);
    window.addEventListener("focus", got);
    window.addEventListener("blur", lost);
    window.addEventListener("pagehide", lost);
    return () => {
      window.removeEventListener("focus", got);
      window.removeEventListener("blur", lost);
      window.removeEventListener("pagehide", lost);
      lost();
      channel.close();
    };
  }, []);
}

/** The card's side: whether this frame or one that announces itself has the keyboard. */
export function followFocus(): { has: () => boolean; stop: () => void } {
  const others = new Set<string>();
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = ({ data }: MessageEvent<Said>) => {
    if (data.type !== "focus") return;
    if (data.has) others.add(data.frame);
    else others.delete(data.frame);
  };
  channel.postMessage({ type: "who" } satisfies Said);
  return { has: () => document.hasFocus() || others.size > 0, stop: () => channel.close() };
}
