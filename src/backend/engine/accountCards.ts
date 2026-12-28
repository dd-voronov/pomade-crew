// Crew's own cards about the one account of every group: Claude is signed out, the allowance is used up. They stand in
// every group's list and every project's while that is so, and go by themselves. No engine and no file has them.

import type { Card, SavedCard } from "pomade-kit/cards";

import type { AnswerAnswer } from "../../cards/api.ts";
import type { AccountState } from "../../engine/api.ts";
import type { OwnShown } from "./cardShapes.ts";
import { untilClock } from "../macClock.ts";

export const SIGNED_OUT = "card-crew-signed-out";
export const USED_UP = "card-crew-used-up";

/** The limits of the whole account; one of a single model leaves the others. */
const WHOLE: readonly string[] = ["five_hour", "seven_day", "no_headroom"];

export type AccountCardsOptions = {
  read: () => Promise<AccountState>;
  /** Forgets what the account's limits were, so that the crew tries again. */
  tryAgain: () => void;
  /** How many Group Leaders there are, and crewmates at work or waiting. */
  crew: () => Promise<{ mates: number; crewmates: number }>;
  /** Another card stands than before, or none. */
  changed: () => void;
  say: (words: string) => void;
  now?: () => number;
};

export type AccountCards = {
  /** The card that stands, if any, as its owner has it: a group or a project. */
  shown: (owner: SavedCard["owner"]) => OwnShown | undefined;
  press: (cardId: string) => AnswerAnswer;
  /** The account is another one than it was read. */
  follow: () => Promise<void>;
  /** What keeps every session from its work, in a few words. */
  hindrance: () => string | undefined;
  stop: () => void;
};

type Standing = { id: string; at: number; title: string; body: string; button: { id: string; label: string; hint: string } };

/** Until when the allowance is used up; null when it is, and nobody said until when. */
function usedUp(limits: AccountState["limits"]): number | null | undefined {
  const refused = limits.filter(({ about, refused: is }) => is && WHOLE.includes(about));
  if (refused.length === 0) return undefined;
  const resets = refused.flatMap(({ resetsAt }) => (resetsAt === undefined ? [] : [resetsAt]));
  return resets.length === 0 ? null : Math.max(...resets);
}

const plural = (count: number, what: string): string => `${count} ${what}${count === 1 ? "" : "s"}`;

export function accountCards({ read, tryAgain, crew, changed, say, now = Date.now }: AccountCardsOptions): AccountCards {
  let standing: Standing | undefined;
  let hindrance: string | undefined;
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;

  const put = (next: Omit<Standing, "at"> | undefined): void => {
    const before = JSON.stringify(standing && { ...standing, at: 0 });
    if (JSON.stringify(next && { ...next, at: 0 }) === before) return;
    standing = next && { ...next, at: standing?.id === next.id ? standing.at : now() };
    changed();
  };

  const follow = async (): Promise<void> => {
    clearTimeout(timer);
    let state: AccountState;
    let count: Awaited<ReturnType<typeof crew>>;
    try {
      [state, count] = await Promise.all([read(), crew()]);
    } catch (error) {
      return say(`the account was not read for its cards: ${String(error)}`);
    }
    if (stopped) return;
    const { mates, crewmates } = count;
    const who = `The ${mates === 1 ? "Group Leader" : "Group Leaders"}${crewmates === 0 ? "" : ` and ${plural(crewmates, "crewmate")}`}`;
    const one = mates === 1 && crewmates === 0;
    const kept = `${one ? "Its" : "Their"} work and your messages are kept.`;
    const goOn = `${one ? "it goes" : "they go"} on by ${one ? "itself" : "themselves"}`;
    if (state.login.status === "signed-out" || state.signInAgain) {
      hindrance = "signed out";
      return put({ id: SIGNED_OUT, title: "Claude is signed out", body: `<p>${who} stopped. ${kept}</p><p>After you sign in, ${goOn}.</p>`, button: { id: "sign-in", label: "Sign in", hint: "Opens the sign-in in Crew settings" } });
    }
    const until = usedUp(state.limits);
    if (until === undefined) {
      hindrance = undefined;
      return put(undefined);
    }
    const words = until === null ? undefined : untilClock(until, now());
    hindrance = words === undefined ? "waits for the allowance" : `waits until ${words}`;
    // The limits forget one whose reset has passed only when they are read.
    if (until !== null) timer = setTimeout(() => void follow(), Math.min(Math.max(until - now(), 0) + 1000, 2 ** 31 - 1)).unref();
    put({
      id: USED_UP,
      title: words === undefined ? "The allowance is used up" : `The allowance is used up until ${words}`,
      body: `<p>${who} ${one ? "waits" : "wait"}. ${kept}</p><p>${words === undefined ? "Once there is some again" : `At ${words}`}, ${goOn}.</p>`,
      button: { id: "again", label: "Check again", hint: "Read the allowance again, for example after you changed the plan" },
    });
  };

  const shown: AccountCards["shown"] = (owner) => {
    if (!standing) return undefined;
    const { id, at, title, body, button } = standing;
    const card: Card = { id, author: "host", priority: 100, title, meta: "Crew · All groups", body, status: "ready", createdAt: at, actions: [{ id: button.id, label: button.label, variant: "primary" }] };
    const own = { byCrew: true, news: null, everyGroup: true } as const;
    return {
      groupId: owner.kind === "group" ? owner.id : "",
      saved: { format: 1, owner, relatedProjects: [], session: "crew", revision: 1, revisedAt: at, card, state: "open" } as SavedCard,
      row: { path: `engine/${owner.id}/${id}`, cardId: id, owner, status: "ok", title, kind: "decision", state: "open", relatedProjects: [], taskId: null, session: "crew", revision: 1, createdAt: at, revisedAt: at, closedAt: null, answerButton: null, answerLabel: null, answerWords: null, own: { order: null, ...own } },
      priority: card.priority,
      mateReads: false,
      leftOut: [],
      own: { ...own, lane: null, replies: false, marks: [], hints: { [button.id]: button.hint } },
    };
  };

  return {
    shown,
    press(cardId) {
      const now = shown({ kind: "group", id: "" });
      if (now?.row.cardId !== cardId) return { status: "refused", reason: "The card ended meanwhile." };
      if (cardId === USED_UP) tryAgain();
      return { status: "answered", saved: now.saved, ...(cardId === SIGNED_OUT ? { opens: "settings" } : {}) };
    },
    follow,
    hindrance: () => hindrance,
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
