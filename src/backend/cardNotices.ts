// A notice in Pomade for every open card, by the card's id as its key: it opens the card, and it is taken
// back when the card is no longer open. Pomade keeps notices for one run, so the open cards are posted
// again when a new run is ready, and what a run was already told is kept in `notices.json` of the app's
// machine-local state: a reconnect or a restarted backend posts nothing twice, not even a notice the Owner
// has cleared.

import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { cardPlaceOf, type SavedCard, WORKSPACE_OWNER_ID } from "pomade-kit/cards";
import { withdrawNotice } from "pomade-kit/node";
import { NOTICE_TITLE_MAX_LENGTH, type NoticeParams } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";

import { withoutCodeMarks } from "../cards/codeMarks.ts";
import { cardRoute } from "../cards/cardRoute.ts";
import type { CardFiles } from "./cardFiles.ts";
import type { CardIndex } from "./cardIndex.ts";

export type CardNotices = {
  /** Pomade restored its tabs, in the run this id names; also told after a reconnect to the same run. */
  ready(startId: string): void;
  /** The connection is gone: nothing is posted until Pomade is ready again. */
  away(): void;
  /** Cards changed: posts what became open, takes back what no longer is. */
  follow(): void;
  /** Resolves when nothing is under way. */
  settled(): Promise<void>;
};

export type CardNoticesOptions = {
  state: string;
  index: Pick<CardIndex, "list">;
  files: Pick<CardFiles, "read">;
  /** The open cards that have no file. Undefined while they are not known: then no notice is posted or taken back. */
  others?: () => readonly SavedCard[] | undefined;
  host: () => HostClient | undefined;
  /** The app's id: a notice's key belongs to it. */
  source: string;
  /** Pomade's data folder, where a withdrawal waits while Pomade is closed. */
  userData: string;
  say: (words: string) => void;
};

/** What one run of Pomade was told: the revision each card's notice shows. */
type Told = { startId: string | null; posted: Record<string, number> };

/** The notice of an open card: who asks, what, and the way to the card. */
export function noticeOf({ card, owner }: SavedCard): NoticeParams {
  const title = withoutCodeMarks(card.meta ? `${card.meta}: ${card.title}` : card.title).replace(/\s+/g, " ").trim();
  const projectId = owner.kind === "group" ? WORKSPACE_OWNER_ID : owner.id;
  return {
    title: title.length > NOTICE_TITLE_MAX_LENGTH ? `${title.slice(0, NOTICE_TITLE_MAX_LENGTH - 1)}…` : title,
    key: card.id,
    action: { kind: "openApp", route: cardRoute(card.id), projectId },
  };
}

export function cardNotices({ state, index, files, others = () => [], host, source, userData, say }: CardNoticesOptions): CardNotices {
  const file = join(state, "notices.json");
  const readTold = (): Told => {
    try {
      const { startId, posted } = JSON.parse(readFileSync(file, "utf8")) as Told;
      return { startId, posted: { ...posted } };
    } catch {
      return { startId: null, posted: {} };
    }
  };
  let told = readTold();
  let isReady = false;

  const keep = (): void => {
    writeFileSync(`${file}.tmp`, `${JSON.stringify(told)}\n`);
    renameSync(`${file}.tmp`, file);
  };

  const step = async (): Promise<void> => {
    const { cards } = index.list({ state: "open" });
    const fileless = others();
    if (!fileless) return;
    // An unreadable file is on the list in any state: whether its card is still open is not known.
    const waiting = new Set([...cards.map(({ cardId }) => cardId), ...fileless.map(({ card }) => card.id)]);
    for (const cardId of Object.keys(told.posted).filter((id) => !waiting.has(id))) {
      const connected = host();
      await withdrawNotice({ key: cardId }, { source, userData, ...(connected ? { host: connected } : {}) });
      delete told.posted[cardId];
      keep();
    }
    const post = async (connected: HostClient, saved: SavedCard): Promise<void> => {
      await connected.notices.post(noticeOf(saved));
      told.posted[saved.card.id] = saved.revision;
      keep();
    };
    const seen = new Set<string>();
    for (const row of cards) {
      const connected = host();
      if (!isReady || !connected) return;
      // One card id in two folders is one key: the first on the list has the notice.
      if (row.status !== "ok" || seen.has(row.cardId)) continue;
      seen.add(row.cardId);
      if (told.posted[row.cardId] === row.revision) continue;
      const place = cardPlaceOf(row.path);
      const read = place && files.read(place);
      if (read?.status !== "ok" || read.saved.state !== "open") continue;
      await post(connected, read.saved);
    }
    for (const saved of fileless) {
      const connected = host();
      if (!isReady || !connected) return;
      if (told.posted[saved.card.id] !== saved.revision) await post(connected, saved);
    }
  };

  let running: Promise<void> | undefined;
  let due = false;
  const run = async (): Promise<void> => {
    while (due) {
      due = false;
      // What failed is tried at the next change of a card or the next connection.
      await step().catch((error: unknown) => say(`the cards' notices are not up to date: ${String(error)}`));
    }
    running = undefined;
  };
  const follow = (): void => {
    due = true;
    running ??= run();
  };

  return {
    ready(startId) {
      if (told.startId !== startId) told = { startId, posted: {} };
      isReady = true;
      follow();
    },
    away() {
      isReady = false;
    },
    follow,
    settled: async () => {
      while (running) await running;
    },
  };
}
