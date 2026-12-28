// The cards of every engine that runs, read from it as they change. A closed card is read whole once: only what of it
// waits may be another later. What changed is told by its card, as a change of a card's file is.

import type { CardOwner } from "pomade-kit/cards";

import type { CardRow, CardsChanged } from "../../cards/api.ts";
import type { EngineCardTask, EngineClosedCard, WaitingLane } from "../../engine/contract.ts";
import { closedShown, type EngineCard, type EnginePast, isOnStage, isTakenBackSignIn, openShown, type OwnShown } from "./cardShapes.ts";
import { HOLDS_NEWS, type RunningGroup } from "./engines.ts";

/** How many closed cards of a group are listed; an older one is still read by its id. */
const CLOSED_LISTED = 200;
/** An engine tells of one step in several parts. */
const SETTLES_MS = 80;

const CARD_NEWS: readonly string[] = ["inf:cards", "inf:tasks", "inf:tasks:delta", HOLDS_NEWS];
const THREAD_NEWS = "inf:cards:thread";
/** The engine's card that its Group Leader waits for the account, signed out or used up. */
const GROUP_LEADER_WAITS = "card-fm-no-headroom";

export type GroupCards = {
  /** Every group's, each group's open ones in the engine's order and then its closed ones, the newest first, without a request to sign in that was taken back. */
  all: () => Promise<OwnShown[]>;
  /** One card as it is now, also a closed one that is not listed any more. */
  one: (cardId: string) => Promise<{ group: RunningGroup; shown: OwnShown } | undefined>;
  /** The rows as they were read last. */
  rows: () => readonly OwnShown[];
  /** An engine told something, as `enginesOf` passes it on. */
  heard: (groupId: string, channel: string, payload: unknown) => void;
  /** Reads what changed and tells of it. */
  look: () => Promise<void>;
  stop: () => void;
};

export type GroupCardsOptions = {
  running: () => readonly RunningGroup[];
  changed: (change: CardsChanged) => void;
  say: (words: string) => void;
  /** Crew's own card about the account stands, which says the same for every group. */
  accountSpeaks?: () => boolean;
  settlesMs?: number;
};

export function groupCards({ running, changed, say, accountSpeaks = () => false, settlesMs = SETTLES_MS }: GroupCardsOptions): GroupCards {
  /** Closed cards whole, by group, card and when it closed. */
  const wholes = new Map<string, { card: EngineCard; past: EnginePast }>();
  let last: readonly OwnShown[] = [];
  /** What was told of each card, by its row's path. */
  const told = new Map<string, { words: string; cardId: string; owner: CardOwner | null }>();
  let timer: NodeJS.Timeout | undefined;
  let looking: Promise<void> | undefined;
  let isDue = false;
  let stopped = false;

  /** A group for one reading: each task is looked up once. */
  const of = ({ group, engine, projectOf, waiting, leftOut }: RunningGroup): Parameters<typeof openShown>[0] & { waiting: readonly WaitingLane[] } => {
    const tasks = new Map<string, EngineCardTask | undefined>();
    const taskOf = (id: string): EngineCardTask | undefined => {
      if (!tasks.has(id)) tasks.set(id, engine.cards.taskOf(id));
      return tasks.get(id);
    };
    return { group, engine: { ...engine, cards: { ...engine.cards, taskOf } }, projectOf, leftOut, waiting: waiting() };
  };
  const wholeOf = ({ group, engine }: RunningGroup, { id, at }: Pick<EngineClosedCard, "id" | "at">): { card: EngineCard; past: EnginePast } | undefined => {
    const key = `${group.id}/${id}@${at}`;
    const whole = wholes.get(key) ?? (engine.cards.whole(id) as { card: EngineCard; past: EnginePast } | undefined);
    if (whole) wholes.set(key, whole);
    return whole;
  };
  const openOf = async ({ engine }: RunningGroup): Promise<EngineCard[]> => ((await engine.ask("inf:cards:list", [])) as EngineCard[]).filter((card) => isOnStage(card) && !(card.id === GROUP_LEADER_WAITS && accountSpeaks()));

  const read = async (each: RunningGroup): Promise<OwnShown[]> => {
    const given = of(each);
    const open = await openOf(each);
    const up = new Set(open.map(({ id }) => id));
    const closed = each.engine.cards.closed(CLOSED_LISTED).filter(({ id }) => !up.has(id));
    const known = new Set(closed.map(({ id, at }) => `${each.group.id}/${id}@${at}`));
    for (const key of wholes.keys()) if (key.startsWith(`${each.group.id}/`) && !known.has(key)) wholes.delete(key);
    return [
      ...open.map((card) => openShown(given, card)),
      ...closed.flatMap((card) => {
        const whole = wholeOf(each, card);
        if (!whole) return [];
        const closedOne = closedShown(given, card, whole);
        return isTakenBackSignIn(whole.card, card, closedOne) ? [] : [closedOne];
      }),
    ];
  };
  const all = async (): Promise<OwnShown[]> => {
    const lists = await Promise.all(
      running().map((each) =>
        read(each).catch((error: unknown) => {
          say(`${each.group.name}: its cards were not read: ${String(error)}`);
          return last.filter(({ groupId }) => groupId === each.group.id);
        }),
      ),
    );
    last = lists.flat();
    return [...last];
  };

  const once = async (): Promise<void> => {
    const now = await all();
    const change: CardsChanged["cards"] = [];
    const paths = new Set<string>();
    for (const { row, own, leftOut, unheard } of now) {
      paths.add(row.path);
      const words = JSON.stringify([row, own, leftOut, unheard]);
      const before = told.get(row.path);
      if (before?.words === words) continue;
      told.set(row.path, { words, cardId: row.cardId, owner: row.owner });
      change.push({ cardId: row.cardId, owner: row.owner });
    }
    for (const [path, { cardId, owner }] of [...told]) {
      if (paths.has(path)) continue;
      told.delete(path);
      change.push({ cardId, owner });
    }
    if (change.length > 0 && !stopped) changed({ cards: change });
  };
  const look = (): Promise<void> => {
    isDue = true;
    return (looking ??= (async () => {
      while (isDue && !stopped) {
        isDue = false;
        await once();
      }
    })().finally(() => (looking = undefined)));
  };
  const soon = (): void => {
    if (stopped) return;
    timer ??= setTimeout(() => {
      timer = undefined;
      void look();
    }, settlesMs);
  };

  return {
    all,
    async one(cardId) {
      for (const each of running()) {
        const card = (await openOf(each)).find(({ id }) => id === cardId);
        if (card) return { group: each, shown: openShown(of(each), card) };
        const whole = each.engine.cards.whole(cardId) as { card: EngineCard; past: EnginePast } | undefined;
        if (!whole) continue;
        const closed = each.engine.cards.closed(CLOSED_LISTED).find(({ id }) => id === cardId) ?? { id: cardId, at: whole.past.ending.at, unheard: false };
        return { group: each, shown: closedShown(of(each), closed, whole) };
      }
      return undefined;
    },
    rows: () => last,
    heard(groupId, channel, payload) {
      if (channel === THREAD_NEWS) {
        const { cardId } = payload as { cardId: string };
        const row = last.find((each) => each.groupId === groupId && each.row.cardId === cardId)?.row;
        if (row) changed({ cards: [{ cardId, owner: row.owner }] });
      }
      if (CARD_NEWS.includes(channel) || channel === THREAD_NEWS || channel.startsWith("crew:")) soon();
    },
    look,
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}

/** The open rows of both kinds of cards in one order: by importance, then the oldest first. Those of a group keep the order its engine gave them. */
export function inOrder(ordinary: readonly CardRow[], own: readonly OwnShown[]): CardRow[] {
  /** The engine's importance of a card that asks, and of one that tells. */
  const importance = (row: CardRow): number => (row.status !== "ok" ? Infinity : row.kind === "note" ? 15 : 30);
  const lists: { row: CardRow; priority: number; at: number }[][] = [
    ordinary.map((row) => ({ row, priority: importance(row), at: row.status === "ok" ? row.createdAt : 0 })).sort((a, b) => b.priority - a.priority || a.at - b.at),
    ...[...new Set(own.map(({ groupId }) => groupId))].map((id) => own.filter(({ groupId }) => groupId === id).map(({ row, priority }) => ({ row, priority, at: row.createdAt }))),
  ];
  const rows: CardRow[] = [];
  for (;;) {
    let first: (typeof lists)[number] | undefined;
    for (const list of lists) {
      const [head] = list;
      const best = first?.[0];
      if (head && (!best || head.priority > best.priority || (head.priority === best.priority && head.at < best.at))) first = list;
    }
    const next = first?.shift();
    if (!next) break;
    rows.push(next.row);
  }
  return rows.map((row, order) => (row.status === "ok" ? { ...row, own: { ...(row.own ?? { byCrew: false, news: null }), order } } : row));
}
