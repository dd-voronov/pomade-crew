// The card index: a SQLite database made of the card files (`fileIndex.ts`) that answers lists and
// searches. Every card file has a row, one in a newer format or a broken one too.

import type { SQLInputValue } from "node:sqlite";

import { cardIndexEntry, cardPaths, type CardOwner, cardPlaceOf, type CardPlace, type CardState, parseCardFile } from "pomade-kit/cards";

import type { CardList, CardRow } from "../cards/api.ts";
import { shownKind } from "../cards/shownKind.ts";
import { comesBackAfter, comesBackAt } from "../cards/putOff.ts";
import { CARD_FILE_END, type CardFiles } from "./cardFiles.ts";
import { isEnginesCard, withoutEngines } from "./enginesFiles.ts";
import { openFileIndex, type Values } from "./fileIndex.ts";
import { decodeEntities } from "../cards/htmlTags.ts";

const SCHEMA = `
  CREATE TABLE cards (
    id INTEGER PRIMARY KEY,
    path TEXT NOT NULL UNIQUE,      -- under the cards folder: <owner>/<card-id>.card.json
    digest TEXT NOT NULL,           -- of the file's text, to tell a changed file from a touched one
    status TEXT NOT NULL,           -- ok | newer | broken
    reason TEXT,                    -- why a newer or broken file cannot be read
    card_id TEXT NOT NULL,          -- the file's name when the file cannot be read
    owner_kind TEXT,                -- project | group | workspace; NULL in a folder that names no owner
    owner_id TEXT,
    title TEXT, kind TEXT, state TEXT,
    related_projects TEXT,          -- a JSON list of project ids
    task_id TEXT, session TEXT, revision INTEGER,
    created_at INTEGER, revised_at INTEGER, closed_at INTEGER,
    answer_button TEXT, answer_label TEXT, answer_words TEXT,
    comes_back_at INTEGER,          -- when a card its answer put off is raised again
    comes_back_after TEXT           -- the id of the task whose close raises it again
  );
  CREATE INDEX cards_owner ON cards (owner_kind, owner_id, state);
  CREATE INDEX cards_card_id ON cards (card_id);
  CREATE VIRTUAL TABLE card_text USING fts5(title, body, tokenize = "unicode61 remove_diacritics 2"); -- rowid = cards.id
`;

export type CardQuery = { owner?: CardOwner; state?: CardState; limit?: number };

export type CardIndex = {
  /** Reads the file at a path again. True when its row changed, appeared or went. */
  follow(path: string): boolean;
  /** Reads every file again; the paths whose rows changed. */
  followAll(): string[];
  list(query: CardQuery): CardList;
  /** The readable cards whose title or body has every word, a word's beginning counting, best first. */
  search(words: string, query: CardQuery): CardList;
  /** The answered cards that come back, and when, the soonest first. */
  putOffs(): { place: CardPlace; at: number }[];
  /** The answered cards that come back once a task has closed, by the task's id. */
  putOffsUntilClosed(): { place: CardPlace; task: string }[];
  /** Every place a card of this id is in. */
  placesOf(cardId: string): CardPlace[];
  close(): void;
};

/** Whose folder a path is in; null when its folder names no owner. */
export function ownerOfPath(path: string): CardOwner | null {
  return cardPlaceOf(`${path.slice(0, path.indexOf("/"))}/card${CARD_FILE_END}`)?.owner ?? null;
}

export const cardIdOfPath = (path: string): string => path.slice(path.indexOf("/") + 1, -CARD_FILE_END.length);

/** The words of a card's html body, for the search. */
export function bodyText(html: string): string {
  const text = html
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]*>/g, " ");
  return decodeEntities(text).replace(/\s+/g, " ").trim();
}

function rowOf(path: string, text: string): Values {
  const place = cardPlaceOf(path);
  const read = place
    ? parseCardFile(text, place)
    : ({ status: "broken", reason: `${path} is not where a card file goes: <owner>/<card-id>${CARD_FILE_END}.` } as const);
  const owner = ownerOfPath(path);
  const file = { owner_kind: owner?.kind ?? null, owner_id: owner?.id ?? null };
  if (read.status !== "ok") {
    const reason = read.status === "newer" ? `It is in format ${read.format}, which a newer version of Crew writes.` : read.reason;
    return { ...file, status: read.status, reason, card_id: cardIdOfPath(path) };
  }
  const entry = cardIndexEntry(read.saved);
  return {
    ...file,
    status: "ok",
    card_id: entry.cardId,
    title: entry.title,
    kind: shownKind(read.saved.card),
    state: entry.state,
    related_projects: JSON.stringify(entry.relatedProjects),
    task_id: entry.taskId,
    session: entry.session,
    revision: entry.revision,
    created_at: entry.createdAt,
    revised_at: entry.revisedAt,
    closed_at: entry.closedAt,
    answer_button: entry.answerButton,
    answer_label: entry.answerLabel,
    answer_words: entry.answerWords,
    comes_back_at: comesBackAt(read.saved) ?? null,
    comes_back_after: comesBackAfter(read.saved) ?? null,
  };
}

type StoredRow = {
  path: string;
  status: CardRow["status"];
  reason: string;
  card_id: string;
  owner_kind: CardOwner["kind"] | null;
  owner_id: string;
  title: string;
  kind: "note" | "decision" | "merge";
  state: CardState;
  related_projects: string;
  task_id: string | null;
  session: string;
  revision: number;
  created_at: number;
  revised_at: number;
  closed_at: number | null;
  answer_button: string | null;
  answer_label: string | null;
  answer_words: string | null;
};

function cardRowOf(row: StoredRow): CardRow {
  const file = { path: row.path, cardId: row.card_id, owner: row.owner_kind ? ({ kind: row.owner_kind, id: row.owner_id } as CardOwner) : null };
  if (row.status !== "ok") return { ...file, status: row.status, reason: row.reason };
  return {
    ...file,
    status: "ok",
    title: row.title,
    kind: row.kind,
    state: row.state,
    relatedProjects: JSON.parse(row.related_projects) as string[],
    taskId: row.task_id,
    session: row.session,
    revision: row.revision,
    createdAt: row.created_at,
    revisedAt: row.revised_at,
    closedAt: row.closed_at,
    answerButton: row.answer_button,
    answerLabel: row.answer_label,
    answerWords: row.answer_words,
  };
}

/** The words as a full-text query: each one quoted, so none is read as the query language. */
const queryOf = (words: string): string =>
  words
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word))
    .map((word) => `"${word.replaceAll('"', '""')}"*`)
    .join(" ");

/** Opens the index at `file`, made anew from the card files but for those of the engines. */
export function openCardIndex(file: string, files: CardFiles): CardIndex {
  const { db, follow, followAll, close } = openFileIndex(file, {
    table: "cards",
    schema: SCHEMA,
    files: withoutEngines(files, isEnginesCard),
    rowOf,
    added(cards, id, path, text) {
      const place = cardPlaceOf(path);
      const read = place && parseCardFile(text, place);
      if (read?.status === "ok") cards.prepare("INSERT INTO card_text (rowid, title, body) VALUES (?, ?, ?)").run(id, read.saved.card.title, bodyText(read.saved.card.body));
    },
    removing: (cards, id) => void cards.prepare("DELETE FROM card_text WHERE rowid = ?").run(id),
  });

  const select = (from: string, wheres: string[], values: SQLInputValue[], order: string, { owner, state, limit }: CardQuery): CardList => {
    const conditions = [...wheres];
    const bound = [...values];
    if (owner) {
      conditions.push("cards.owner_kind = ? AND cards.owner_id = ?");
      bound.push(owner.kind, owner.id);
    }
    if (state) {
      conditions.push("(cards.state = ? OR cards.status <> 'ok')");
      bound.push(state);
    }
    const source = `FROM ${from}${conditions.length > 0 ? ` WHERE ${conditions.join(" AND ")}` : ""}`;
    const { count } = db.prepare(`SELECT count(*) AS count ${source}`).get(...bound) as { count: number };
    const rows = db.prepare(`SELECT cards.* ${source} ORDER BY ${order} LIMIT ?`).all(...bound, limit ?? -1) as StoredRow[];
    return { count, cards: rows.map(cardRowOf) };
  };

  return {
    follow,
    followAll,
    // What waits comes first, a file nobody can read with it, then the newest.
    list: (query) => select("cards", [], [], "coalesce(cards.state, 'open') = 'open' DESC, coalesce(cards.closed_at, cards.revised_at) DESC, cards.path", query),
    search: (words, query) => {
      const match = queryOf(words);
      if (match === "") return { count: 0, cards: [] };
      return select("card_text JOIN cards ON cards.id = card_text.rowid", ["card_text MATCH ?"], [match], "bm25(card_text, 4.0, 1.0), cards.path", query);
    },
    putOffs: () =>
      (db.prepare("SELECT path, comes_back_at AS at FROM cards WHERE comes_back_at IS NOT NULL ORDER BY comes_back_at, path").all() as { path: string; at: number }[]).flatMap(({ path, at }) => {
        const place = cardPlaceOf(path);
        return place ? [{ place, at }] : [];
      }),
    putOffsUntilClosed: () =>
      (db.prepare("SELECT path, comes_back_after AS task FROM cards WHERE comes_back_after IS NOT NULL ORDER BY path").all() as { path: string; task: string }[]).flatMap(({ path, task }) => {
        const place = cardPlaceOf(path);
        return place ? [{ place, task }] : [];
      }),
    placesOf: (cardId) =>
      (db.prepare("SELECT path FROM cards WHERE card_id = ? ORDER BY path").all(cardId) as { path: string }[]).flatMap(({ path }) => {
        const place = cardPlaceOf(path);
        return place && cardPaths(place).card === path ? [place] : [];
      }),
    close,
  };
}
