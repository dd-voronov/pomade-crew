// The switch of the crew's way of working as the settings hold it: what is chosen, what a switch would do now, and the
// switch itself, over the end of Crew's background part and its start on the other way.

import { HostError, type HostClient, type JsonValue } from "pomade-kit/sdk";
import { useCallback, useEffect, useRef, useState } from "react";

import { APP_ID } from "../../app";
import { CARDS_CHANGED } from "../../cards/api";
import type { Sessions } from "../../engine/api";
import { SWITCH_METHODS, type SwitchAnswer, type SwitchLook } from "../../engine/switchApi";
import { SCREEN_EVENT } from "../../tasks/onScreen";
import { isSilent } from "../core/backend";
import { onBackendStart } from "../core/backendStarts";
import { inBackground } from "../core/log";

/** Who is at work changes without a word to this page: it is read again while the page says who holds the switch. */
const LOOK_AGAIN_MS = 2000;
/** The backend is starting. */
const ASK_AGAIN_MS = 1000;
/** The background part first lets what it was opening in Pomade come to its end. */
const ANSWER_WITHIN_MS = 20_000;
/** Then it ends and starts again; how long is this at most, before the page says that it did not. */
const BACK_WITHIN_MS = 45_000;

export type Switch = {
  /** What a switch would do now, and what waits on the other way; undefined while the backend gave no answer. */
  look: SwitchLook | undefined;
  /** Whether it was asked, answered or not: what the page shows does not move after that. */
  asked: boolean;
  /** `choosing`: the way that is off is chosen, and nothing is done yet. */
  phase: "rest" | "choosing" | "switching" | "done";
  /** Why the last press did nothing, where `look` does not say it. */
  refusal: string | undefined;
  choose: (way: Sessions) => void;
  /** Leaves the choice, or what is said after a switch. */
  close: () => void;
  go: () => void;
};

/** `sessions`: the way that is on, as the page knows it (`useSessions`). */
export function useSwitch(host: HostClient, sessions: Sessions | undefined): Switch {
  const [look, setLook] = useState<SwitchLook>();
  const [asked, setAsked] = useState(false);
  const [chosen, setChosen] = useState<Sessions>();
  const [pressed, setPressed] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const [isDone, setDone] = useState(false);
  const askNow = useRef<() => void>(undefined);
  /** The press that waits for the other way, and whether Crew has started since. */
  const press = useRef<{ to: Sessions; restarted: boolean }>(undefined);

  useEffect(() => {
    let current = true;
    let last = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = () => {
      clearTimeout(timer);
      const mine = ++last;
      (host.apps.call(APP_ID, SWITCH_METHODS.look) as Promise<unknown> as Promise<SwitchLook>).then(
        (now) => {
          if (!current || mine !== last) return;
          setLook(now);
          setAsked(true);
          // The way is written down before Crew ends: a start on the old one shows that Crew ended before that.
          if (!press.current?.restarted || now.sessions === press.current.to) return;
          press.current = undefined;
          setPressed(false);
          setRefusal("Crew started again before it could switch. Try again.");
        },
        (error: unknown) => {
          if (!current || mine !== last) return;
          setAsked(true);
          if (isSilent(error)) timer = setTimeout(ask, ASK_AGAIN_MS);
          else console.error("Crew: what a switch would do was not read", error);
        },
      );
    };
    askNow.current = ask;
    const starts = onBackendStart(host, () => {
      if (press.current) press.current.restarted = true;
      ask();
    });
    const subscriptions = [CARDS_CHANGED, SCREEN_EVENT].map((event) => host.events.subscribe(`${APP_ID}:${event}`, ask));
    inBackground(Promise.all([starts.heard, ...subscriptions]), "changes of the crew are not heard");
    ask();
    return () => {
      current = false;
      clearTimeout(timer);
      starts.off();
      for (const subscription of subscriptions) subscription.then((heard) => heard.close()).catch(() => undefined);
    };
  }, [host]);

  const isChoosing = chosen !== undefined && !pressed && !isDone && chosen !== sessions;
  useEffect(() => {
    if (!isChoosing && !pressed) return;
    askNow.current?.();
    const timer = setInterval(() => askNow.current?.(), LOOK_AGAIN_MS);
    return () => clearInterval(timer);
  }, [isChoosing, pressed]);

  // The other way answers: it is on.
  const isThere = pressed && chosen !== undefined && sessions === chosen && look?.sessions === chosen;
  useEffect(() => {
    if (!isThere) return;
    press.current = undefined;
    setPressed(false);
    setDone(true);
  }, [isThere]);
  useEffect(() => {
    if (!pressed) return;
    const timer = setTimeout(() => {
      press.current = undefined;
      setPressed(false);
      setRefusal("Crew is not back yet. Look here again in a moment.");
    }, BACK_WITHIN_MS);
    return () => clearTimeout(timer);
  }, [pressed]);

  const close = useCallback(() => {
    setChosen(undefined);
    setRefusal(undefined);
    setDone(false);
  }, []);
  const choose = useCallback(
    (way: Sessions) => {
      close();
      if (way !== sessions) setChosen(way);
    },
    [close, sessions],
  );
  const go = useCallback(() => {
    if (chosen === undefined) return;
    setRefusal(undefined);
    setPressed(true);
    const mine = { to: chosen, restarted: false };
    press.current = mine;
    (host.apps.call(APP_ID, SWITCH_METHODS.go, { to: chosen } satisfies JsonValue, { timeoutMs: ANSWER_WITHIN_MS }) as Promise<unknown> as Promise<SwitchAnswer>).then(
      (answer) => {
        if (answer.status === "switching" || press.current !== mine) return;
        press.current = undefined;
        setPressed(false);
        setLook(answer.look);
        setRefusal(answer.look.problem);
      },
      (error: unknown) => {
        // It may have ended before its answer was through: whether it switched, the next look tells.
        if (press.current !== mine || (error instanceof HostError && isSilent(error))) return;
        press.current = undefined;
        console.error("Crew: the crew was not switched", error);
        setPressed(false);
        setRefusal("Crew could not switch. Try again.");
      },
    );
  }, [host, chosen]);
  return { look, asked, phase: pressed ? "switching" : isDone ? "done" : isChoosing ? "choosing" : "rest", refusal, choose, close, go };
}
