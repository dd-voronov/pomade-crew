// Crew's frames tell each other which card a tab shows, so the panel can light the row of the open card. Pomade
// tells a frame only of itself. The frames share one origin, and a channel keeps nothing: a closed tab
// cannot leave a row lit.

import { useEffect, useState } from "react";

type Said =
  /** Which cards are open in this project? */
  | { type: "who"; projectId: string }
  /** One of the project's tabs shows this card now; `null`: one shows its card no more. */
  | { type: "at"; projectId: string; cardId: string | null };

const CHANNEL = "pomade-crew:tabs";

function listen(hear: (said: Said) => void): { say: (said: Said) => void; stop: () => void } {
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = ({ data }: MessageEvent<Said>) => hear(data);
  return { say: (said) => channel.postMessage(said), stop: () => channel.close() };
}

/** The tab's side: it says which card it shows, on each move and when asked, and that it shows it no more. */
export function useAnnounceCard(projectId: string, cardId: string | undefined): void {
  useEffect(() => {
    if (cardId === undefined) return;
    const { say, stop } = listen((said) => {
      if (said.type === "who" && said.projectId === projectId) say({ type: "at", projectId, cardId });
    });
    const gone = () => say({ type: "at", projectId, cardId: null });
    say({ type: "at", projectId, cardId });
    window.addEventListener("pagehide", gone);
    return () => {
      window.removeEventListener("pagehide", gone);
      gone();
      stop();
    };
  }, [projectId, cardId]);
}

/** The panel's side: the card open in one of the project's tabs, if any. */
export function useOpenCard(projectId: string): string | undefined {
  const [open, setOpen] = useState<{ projectId: string; cardId: string }>();
  useEffect(() => {
    const { say, stop } = listen((said) => {
      if (said.type !== "at" || said.projectId !== projectId) return;
      if (said.cardId !== null) return setOpen({ projectId, cardId: said.cardId });
      setOpen(undefined);
      // Another tab may still show a card.
      say({ type: "who", projectId });
    });
    say({ type: "who", projectId });
    return stop;
  }, [projectId]);
  return open?.projectId === projectId ? open.cardId : undefined;
}
