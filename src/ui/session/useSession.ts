// One session as a view reads it: its lines and where its agent stands. Read when Crew tells of a change, each second
// while a turn runs, for what a file takes in without a word, and otherwise now and then, so that Crew goes on telling.

import { type HostClient, HostError } from "pomade-kit/sdk";
import { useCallback, useEffect, useRef, useState } from "react";

import { APP_ID } from "../../app";
import { SESSION_CHANGED, type SessionAnswer, type SessionKey } from "../../engine/sessionApi";
import { isSilent } from "../core/backend";
import { onBackendStart } from "../core/backendStarts";
import { inBackground } from "../core/log";
import { type HeldLines, linesAfter, withEarlier } from "./heldLines";
import { type Kept, nameOf } from "./kept";
import { readEarlier, readSession } from "./sessionCalls";

const WORKING_MS = 1000;
const RESTING_MS = 10_000;
const AGAIN_MS = 1000;
const SILENT_AFTER = 5;

export type Session = {
  /** Undefined until it was read once. */
  answer: SessionAnswer | undefined;
  held: HeldLines | undefined;
  /** The backend has not answered for a while; asking goes on. */
  silent: boolean;
  /** The backend serves no sessions: the crew works in terminals. */
  off: boolean;
  /** Reads now, after something was done to the session. */
  reload: () => void;
  /** Takes in the lines before those held; `before` is called when they are about to be drawn. */
  earlier: (before: () => void) => Promise<void>;
};
type Seen = Pick<Session, "answer" | "held" | "silent" | "off">;

export function useSession(host: HostClient, key: SessionKey, kept: Kept): Session {
  const name = nameOf(key);
  const [seen, setSeen] = useState<Seen>(() => ({ answer: kept.answer, held: kept.held, silent: false, off: false }));
  const askNow = useRef<() => void>(undefined);
  const latest = useRef(key);
  latest.current = key;

  // Kept at once: the next question names what is held, whether or not the page was drawn meanwhile.
  const take = useCallback(
    (change: Partial<Seen>) => {
      if ("held" in change) kept.held = change.held;
      if (change.answer) kept.answer = change.answer;
      setSeen((old) => ({ ...old, ...change }));
    },
    [kept],
  );

  useEffect(() => {
    let current = true;
    let asking = false;
    let stale = false;
    let failures = 0;
    let shown = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const next = (ms: number) => {
      clearTimeout(timer);
      if (current && shown) timer = setTimeout(ask, ms);
    };
    const ask = () => {
      clearTimeout(timer);
      if (!shown) return;
      if (asking) {
        stale = true;
        return;
      }
      asking = true;
      stale = false;
      readSession(host, latest.current, kept.held?.revision)
        .then(
          (answer) => {
            failures = 0;
            if (!current) return;
            const moved = answer.status === "ok" && answer.lines !== null && answer.lines !== "unread" ? answer.lines : undefined;
            const held = moved ? linesAfter(kept.held, moved) : kept.held;
            take({ answer, held, silent: false, off: false });
            next(moved && !held ? 0 : answer.status === "ok" && answer.standing === "working" ? WORKING_MS : RESTING_MS);
          },
          (error: unknown) => {
            if (error instanceof HostError && error.code === "unknown-method") {
              if (current) take({ off: true, silent: false });
              return next(RESTING_MS);
            }
            failures += 1;
            if (!isSilent(error)) console.error("Crew: a session was not read", error instanceof HostError ? error.message : error);
            if (current && failures >= SILENT_AFTER) take({ silent: true });
            next(AGAIN_MS);
          },
        )
        .finally(() => {
          asking = false;
          if (current && stale) ask();
        });
    };
    askNow.current = ask;
    const hears = host.events.subscribe(`${APP_ID}:${SESSION_CHANGED}`, (payload) => {
      if (current && nameOf(payload as SessionKey) === name) ask();
    });
    inBackground(hears, "a session’s changes are not heard");
    const starts = onBackendStart(host, ask);
    inBackground(starts.heard, "a start of the background part is not heard");
    const unlook = host.onVisibilityChange((visible) => {
      shown = visible;
      if (visible) ask();
      else clearTimeout(timer);
    });
    inBackground(
      host.info().then(({ visible }) => {
        if (visible === false && current) shown = false;
      }),
      "the frame’s place was not read",
    );
    ask();
    return () => {
      current = false;
      clearTimeout(timer);
      starts.off();
      unlook();
      hears.then((heard) => heard.close()).catch(() => undefined);
    };
  }, [host, name, kept, take]);

  const reload = useCallback(() => askNow.current?.(), []);
  const earlier = useCallback(async (before: () => void) => {
    const { held } = kept;
    if (!held) return;
    const part = await readEarlier(host, latest.current, held.from);
    before();
    take({ held: withEarlier(kept.held ?? held, part) });
  }, [host, kept, take]);
  return { ...seen, reload, earlier };
}
