import type { HostClient, JsonValue } from "pomade-kit/sdk";
import { useCallback, useEffect, useRef, useState } from "react";

import { inBackground } from "../../core/log";
import { type CardDraft, isEmpty, readDraft } from "./unsent";

/** The time between two writes while the user types. What a frame says as it closes may not arrive, so little waits. */
const WRITE_MS = 200;

const textOf = (draft: CardDraft | undefined): string => (draft && !isEmpty(draft) ? JSON.stringify(draft) : "null");

export type KeptDraft = {
  draft: CardDraft | undefined;
  /** Another frame changed the draft: a view of the card starts anew from it. */
  version: number;
};

/** What was given to a card and not sent, kept in Crew's state in Pomade; undefined until it is read. */
export function useDraft(host: HostClient, projectId: string, cardId: string): { kept: KeptDraft | undefined; keep: (draft: CardDraft | undefined) => void } {
  const key = `draft:${projectId}/${cardId}`;
  const [read, setRead] = useState<{ key: string; version: number }>();
  /** The draft as this frame last knew it. */
  const known = useRef("null");
  const latest = useRef<CardDraft>(undefined);
  /** What is still to be written, and the time until the next write may be. */
  const waiting = useRef<() => void>(undefined);
  const pause = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flush = useCallback(() => {
    clearTimeout(pause.current);
    pause.current = undefined;
    const write = waiting.current;
    waiting.current = undefined;
    if (!write) return;
    write();
    pause.current = setTimeout(flush, WRITE_MS);
  }, []);

  useEffect(() => {
    let current = true;
    let version = 0;
    const take = (value: JsonValue | null) => {
      const draft = readDraft(value);
      known.current = textOf(draft);
      latest.current = draft;
      if (current) setRead({ key, version: version++ });
    };
    const stop = host.state.onChange((changed, value) => {
      if (changed === key && textOf(readDraft(value)) !== known.current) take(value);
    });
    const first = (value: JsonValue | null) => version === 0 && take(value);
    host.state.get<JsonValue>(key).then(first, () => first(null));
    window.addEventListener("pagehide", flush);
    return () => {
      current = false;
      window.removeEventListener("pagehide", flush);
      flush();
      stop();
    };
  }, [host, key, flush]);

  const keep = useCallback(
    (draft: CardDraft | undefined) => {
      latest.current = draft;
      const text = textOf(draft);
      if (text === known.current) return;
      known.current = text;
      waiting.current = () => inBackground(host.state.set(key, JSON.parse(text) as JsonValue), "what was not sent from a card was not kept");
      // Sent, or taken away: at once, so that no other frame offers it again.
      if (pause.current === undefined || text === "null") flush();
    },
    [host, key, flush],
  );
  return { kept: read?.key === key ? { draft: latest.current, version: read.version } : undefined, keep };
}
