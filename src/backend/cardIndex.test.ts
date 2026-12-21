// The index made from a folder of card files, whatever they hold, and kept with them.

import { rmSync } from "node:fs";
import { join } from "node:path";

import { answerCard, cardFileText } from "pomade-kit/cards";
import { describe, expect, it } from "vitest";

import type { CardList } from "../cards/api.ts";
import { bodyText } from "./cardIndex.ts";
import { BAKERY, CHOICES, NOW, QUIZLAB, savedCard, testStore } from "./cards.fixture.ts";

const ids = ({ cards }: CardList): string[] => cards.map(({ cardId }) => cardId);

describe("the card index", () => {
  it("is made from every card file, a newer and a broken one too, and no file being written", () => {
    const store = testStore();
    store.drop("project-quizlab/card-shelf-flour.card.json", cardFileText(savedCard("flour")));
    store.drop("project-quizlab/card-shelf-later.card.json", JSON.stringify({ format: 99, wonders: true }));
    store.drop("project-quizlab/card-shelf-half.card.json", '{ "format": 1, "card": ');
    store.drop("project-quizlab/card-shelf-moved.card.json", cardFileText(savedCard("other")));
    store.drop("project-quizlab/Not An Id.card.json", cardFileText(savedCard("flour")));
    store.drop("lost folder/card-shelf-a.card.json", cardFileText(savedCard("flour")));
    store.drop("project-quizlab/card-shelf-new.card.json.123.tmp", cardFileText(savedCard("new")));
    store.drop("project-quizlab/card-shelf-flour.thread.jsonl", "");

    const index = store.reopen();
    const rows = Object.fromEntries(index.list({}).cards.map((row) => [row.path, row]));
    expect(Object.keys(rows).sort()).toEqual([
      "lost folder/card-shelf-a.card.json",
      "project-quizlab/Not An Id.card.json",
      "project-quizlab/card-shelf-flour.card.json",
      "project-quizlab/card-shelf-half.card.json",
      "project-quizlab/card-shelf-later.card.json",
      "project-quizlab/card-shelf-moved.card.json",
    ]);
    expect(rows["project-quizlab/card-shelf-flour.card.json"]).toEqual({
      path: "project-quizlab/card-shelf-flour.card.json",
      cardId: "card-shelf-flour",
      owner: QUIZLAB,
      status: "ok",
      title: "Flour is low",
      kind: "note",
      state: "open",
      relatedProjects: [],
      taskId: null,
      session: "s-1",
      revision: 1,
      createdAt: NOW,
      revisedAt: NOW,
      closedAt: null,
      answerButton: null,
      answerLabel: null,
      answerWords: null,
    });
    expect(rows["project-quizlab/card-shelf-later.card.json"]).toMatchObject({ status: "newer", cardId: "card-shelf-later", owner: QUIZLAB, reason: expect.stringContaining("format 99") as string });
    expect(rows["project-quizlab/card-shelf-half.card.json"]).toMatchObject({ status: "broken", reason: expect.stringContaining("not JSON") as string });
    expect(rows["project-quizlab/card-shelf-moved.card.json"]).toMatchObject({ status: "broken", reason: expect.stringContaining("the card inside is") as string });
    expect(rows["project-quizlab/Not An Id.card.json"]).toMatchObject({ status: "broken", owner: QUIZLAB });
    expect(rows["lost folder/card-shelf-a.card.json"]).toMatchObject({ status: "broken", owner: null });
    // A file nobody can read is in the project's list whatever state is asked for.
    expect(index.list({ owner: QUIZLAB, state: "answered" }).count).toBe(4);
  });

  it("comes back whole after the database is deleted", () => {
    const store = testStore();
    store.files.put(savedCard("flour"));
    store.files.put(savedCard("sugar", { title: "Sugar is low" }));
    const before = store.reopen().list({});
    expect(before.count).toBe(2);
    rmSync(join(store.tmp, "index.sqlite"));
    expect(store.reopen().list({})).toEqual(before);
  });

  it("follows a file that changed, came or went, and tells a touched one from a changed one", () => {
    const store = testStore();
    const path = "project-quizlab/card-shelf-flour.card.json";
    const card = savedCard("flour", { actions: CHOICES });
    store.drop(path, cardFileText(card));
    expect(store.index.follow(path)).toBe(true);
    expect(store.index.follow(path)).toBe(false);

    const answered = answerCard(card, { button: "buy", revision: 1, words: "Two bags.", at: NOW + 1000 });
    if (!answered.ok) throw new Error(answered.message);
    store.drop(path, cardFileText(answered.saved));
    expect(store.index.followAll()).toEqual([path]);
    expect(store.index.list({}).cards).toMatchObject([{ state: "answered", answerLabel: "Buy flour", answerWords: "Two bags.", closedAt: NOW + 1000 }]);

    rmSync(join(store.files.folder, "project-quizlab"), { recursive: true });
    expect(store.index.followAll()).toEqual([path]);
    expect(store.index.list({})).toEqual({ count: 0, cards: [] });
    expect(store.index.search("flour", {}).count).toBe(0);
  });

  it("lists the open cards first, then the newest, by owner and state and up to a limit", () => {
    const store = testStore();
    const done = answerCard(savedCard("done", {}, { now: NOW + 9000 }), { button: "note-done", revision: 1, at: NOW + 9500 });
    if (!done.ok) throw new Error(done.message);
    store.drop("project-quizlab/card-shelf-done.card.json", cardFileText(done.saved));
    store.files.put(savedCard("old", {}, { now: NOW }));
    store.files.put(savedCard("new", {}, { now: NOW + 5000 }));
    store.files.put(savedCard("bread", {}, { owner: BAKERY }));
    const index = store.reopen();
    expect(ids(index.list({ owner: QUIZLAB }))).toEqual(["card-shelf-new", "card-shelf-old", "card-shelf-done"]);
    expect(ids(index.list({ owner: QUIZLAB, state: "answered" }))).toEqual(["card-shelf-done"]);
    expect(ids(index.list({ owner: BAKERY }))).toEqual(["card-shelf-bread"]);
    expect(index.list({ limit: 1 })).toMatchObject({ count: 4, cards: [{ cardId: "card-shelf-new" }] });
  });

  it("searches the words of the title and the body, a title's first, and never the markup", () => {
    const store = testStore();
    store.files.put(savedCard("flour"));
    store.files.put(savedCard("cafe", { title: "Café list", body: '<p class="zebra">Coffee &amp; a <b>flour</b> bag</p>' }));
    const index = store.reopen();
    expect(ids(index.search("flour", {}))).toEqual(["card-shelf-flour", "card-shelf-cafe"]);
    expect(ids(index.search("cafe flo", {}))).toEqual(["card-shelf-cafe"]);
    expect(index.search("flour", { owner: BAKERY }).count).toBe(0);
    expect(index.search("zebra", {}).count).toBe(0);
    // Words that mean something to the query language are words like any other.
    for (const words of ['"', "a OR", "NEAR(", "title:flour", "*", "-flour"]) expect(() => index.search(words, {})).not.toThrow();
  });
});

it("reads a body's words out of its markup", () => {
  expect(bodyText("<style>p{color:red}</style><h3>Why</h3><p>1&nbsp;&lt; 2 &#8212; caf&#xe9; &unknown;</p><!-- not this -->")).toBe("Why 1 < 2 — café &unknown;");
});
