// The First Mate's row under Workspace in Pomade's Projects panel: its number, and in place of a row the Owner has hidden
// a notice for each question it asks them and one for an update of Crew. Pomade keeps the number only while it runs with
// Crew's frames as they are, so each connection sets it. An older Pomade has no such row, which is as if it were hidden.

import type { NoticeParams } from "pomade-kit/protocol";
import { type HostClient, HostError } from "pomade-kit/sdk";

import type { AskedOwner, OnRow } from "./lines.ts";

/** Of the manifest's `screens`, as its `workspaceRow` names it. */
const SCREEN = "workspace";
const ASKS: Record<AskedOwner["asks"], string> = {
  group: "First Mate asks: which group is this for?",
  files: "First Mate asks: a file is gone. Add it again?",
  kind: "First Mate asks: is this a request or a conversation?",
};

export type RowHost = {
  workspaceRow: HostClient["workspaceRow"];
  notices: Pick<HostClient["notices"], "post" | "withdraw">;
  events: Pick<HostClient["events"], "subscribe">;
};

export type FirstMateRow = {
  /** Hears whether the row is hidden, and sets its number. */
  connected: (host: RowHost) => Promise<void>;
  /** Pomade restored its tabs, in the run this id names; also told after a reconnect to the same run. Notices last for one run. */
  ready: (startId: string) => void;
  /** Nothing is told until Pomade is there again. */
  away: () => void;
  /** The number, the questions or the update may be others. */
  follow: () => void;
  /** What Pomade shows is not known: sets the number also when it is what it was. */
  setAgain: () => void;
  /** Crew goes on without a First Mate: the number and the notices go, for good. */
  leave: () => void;
  /** Resolves when nothing is under way. */
  settled: () => Promise<void>;
};

export type FirstMateRowOptions = {
  /** Pomade; undefined while it is away. */
  host: () => RowHost | undefined;
  now: () => OnRow;
  say: (words: string) => void;
};

type Notice = NoticeParams & { key: string };
const opensScreen = { action: { kind: "openPage", page: { screen: { screen: SCREEN } } } } as const;
const noticesOf = ({ questions, update }: OnRow): Notice[] => [
  ...questions.map(({ id, asks, words }): Notice => ({ title: ASKS[asks], ...(words.trim() === "" ? {} : { body: words }), key: `first-mate-asks-${id}`, ...opensScreen })),
  ...(update ? [{ title: `Crew is updated to ${update.to}`, body: "See what changed.", key: `crew-updated-${update.to}`, ...opensScreen }] : []),
];
const isUnknown = (error: unknown): boolean => error instanceof HostError && error.code === "unknown-method";

export function firstMateRow({ host, now, say }: FirstMateRowOptions): FirstMateRow {
  /** Undefined until Pomade has said it. */
  let isHidden: boolean | undefined;
  let hasRow = true;
  let shown: number | undefined;
  let run: string | undefined;
  let isReady = false;
  let hasLeft = false;
  /** The keys that have a notice in this run. */
  const posted = new Set<string>();
  /** A Crew that ran before in this run may have left some. */
  let mayBeLeft = true;

  const step = async (): Promise<void> => {
    const pomade = host();
    if (!pomade) return;
    const there: OnRow = hasLeft ? { number: 0, questions: [] } : now();
    const { number } = there;
    if (hasRow && shown !== number) {
      shown = number;
      try {
        await pomade.workspaceRow.setCount({ count: number });
      } catch (error) {
        shown = undefined;
        if (!isUnknown(error)) throw error;
        hasRow = false;
      }
    }
    if (!isReady || isHidden === undefined) return;
    const notices = noticesOf(there);
    const wanted = new Map(isHidden ? notices.map((notice) => [notice.key, notice]) : []);
    const all = [...posted, ...(mayBeLeft ? notices.map(({ key }) => key) : [])];
    for (const key of new Set(all.filter((each) => !wanted.has(each)))) {
      await pomade.notices.withdraw({ key });
      posted.delete(key);
    }
    mayBeLeft = false;
    for (const [key, notice] of wanted) {
      if (posted.has(key)) continue;
      await pomade.notices.post(notice);
      posted.add(key);
    }
  };

  let working: Promise<void> | undefined;
  let isDue = false;
  const work = async (): Promise<void> => {
    while (isDue) {
      isDue = false;
      // What failed is tried at the next news or the next connection.
      await step().catch((error: unknown) => say(`the First Mate's row is not up to date: ${String(error)}`));
    }
    working = undefined;
  };
  const follow = (): void => {
    isDue = true;
    working ??= work();
  };

  const setAgain = (): void => {
    shown = undefined;
    follow();
  };

  return {
    async connected(pomade) {
      [hasRow, shown, isHidden] = [true, undefined, undefined];
      await pomade.events.subscribe("workspaceRow.changed", ({ hidden }) => {
        isHidden = hidden;
        follow();
      });
      try {
        const { hidden } = await pomade.workspaceRow.get();
        // It may have been changed since it was asked.
        isHidden ??= hidden;
      } catch (error) {
        if (isUnknown(error)) [isHidden, hasRow] = [true, false];
        else say(`whether the First Mate's row is hidden was not read: ${String(error)}`);
      }
      follow();
    },
    ready(startId) {
      if (run !== undefined && run !== startId) posted.clear();
      run = startId;
      isReady = true;
      setAgain();
    },
    away() {
      isReady = false;
    },
    follow,
    setAgain,
    leave() {
      hasLeft = true;
      follow();
    },
    async settled() {
      while (working) await working;
    },
  };
}
