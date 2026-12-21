// Creating a card: the file, the writer's tab and session and the index entry in one step, or the refusal
// and nothing written.

import { answerCard, cardFileText, type EmitCardParams } from "pomade-kit/cards";
import { describe, expect, it } from "vitest";

import { writerOf } from "./caller.ts";
import { CHOICES, NOW, QUIZLAB, testStore, type TestStore } from "./cards.fixture.ts";
import { type Emitted, emitCard, type EmitInput } from "./emitCard.ts";

const AGENT = { tabId: "tab-1", sessionId: "s-1" };
const WRITER = writerOf(AGENT, "Count the shelf");
const ID = `card-${WRITER.scope}-flour`;

const emit = (store: TestStore, params: Partial<EmitCardParams>, over: Partial<EmitInput> = {}): Emitted =>
  emitCard(store, {
    params: { title: "Flour is low", ...("body" in params ? {} : { body: "<p>One bag left.</p>" }), ...params },
    writer: WRITER,
    owner: QUIZLAB,
    agent: AGENT,
    now: NOW,
    newId: "a1",
    ...over,
  });
const refusalOf = (made: Emitted): string => (made.status === "refused" ? made.refusal : `not refused: ${made.status}`);
const place = { owner: QUIZLAB, cardId: ID };

describe("emitCard", () => {
  it("writes the file, keeps the writer's tab and session, and indexes the card", () => {
    const store = testStore();
    expect(emit(store, { id: "flour" })).toMatchObject({ status: "shown", saved: { revision: 1, session: "s-1", card: { id: ID, meta: "Count the shelf" } } });
    expect(store.files.read(place)).toMatchObject({ status: "ok" });
    expect(store.agents.of(place)).toEqual(AGENT);
    expect(store.index.list({})).toMatchObject({ count: 1, cards: [{ cardId: ID, state: "open" }] });
  });

  it("writes nothing for a refused card, and gives the kit's words with the command an agent can run", () => {
    const store = testStore();
    expect(refusalOf(emit(store, { id: "flour", actions: [{ id: "buy", label: "Buy flour" }] }))).toMatch(/^Card refused: a decision gives 2 or 3 actions/);
    expect(refusalOf(emit(store, { id: `card-other-flour` }))).toContain("names no card on the record");
    expect(store.files.paths()).toEqual([]);
    expect(store.index.list({}).count).toBe(0);
    expect(store.agents.of(place)).toBeNull();
  });

  it("revises the writer's own card, by its short id or its whole one, wherever the writer's tab is now", () => {
    const store = testStore();
    emit(store, { id: "flour" });
    expect(emit(store, { id: "flour", title: "Buy flour?", actions: CHOICES }, { now: NOW + 1000, agent: { tabId: "tab-9", sessionId: "s-1" } })).toMatchObject({
      status: "shown",
      saved: { revision: 2, card: { id: ID, createdAt: NOW } },
    });
    expect(emit(store, { id: ID, title: "Buy two bags?", actions: CHOICES }, { owner: { kind: "project", id: "bakery" } })).toMatchObject({ saved: { revision: 3, owner: QUIZLAB } });
    expect(store.files.paths()).toHaveLength(1);
    expect(store.files.thread(place).map(({ kind }) => kind)).toEqual(["version", "version"]);
    expect(store.agents.of(place)).toEqual(AGENT);
    expect(store.index.list({}).cards).toMatchObject([{ title: "Buy two bags?", revision: 3, kind: "decision" }]);
  });

  it("refuses to revise another writer's card, an answered one with a question, and one it cannot read", () => {
    const store = testStore();
    emit(store, { id: "flour", actions: CHOICES });
    const other = writerOf({ tabId: "tab-2", sessionId: "s-2" }, undefined);
    expect(refusalOf(emit(store, { id: ID }, { writer: other }))).toContain("is someone else's");

    const read = store.files.read(place);
    if (read.status !== "ok") throw new Error(read.status);
    const answered = answerCard(read.saved, { button: "buy", revision: 1, at: NOW + 1 });
    if (!answered.ok) throw new Error(answered.message);
    store.drop(`project-quizlab/${ID}.card.json`, cardFileText(answered.saved));
    expect(refusalOf(emit(store, { id: "flour", actions: CHOICES }))).toContain("already answered card");

    store.drop(`project-quizlab/${ID}.card.json`, "{");
    expect(refusalOf(emit(store, { id: "flour" }))).toContain("cannot be read, so it cannot be revised");
    expect(store.files.text(`project-quizlab/${ID}.card.json`)).toBe("{");
  });

  it("asks for an answer to the captain's message that waits, and puts the reply on the thread", () => {
    const store = testStore();
    emit(store, { id: "flour" });
    store.files.addMessage(place, { who: "captain", text: "How many bags?", at: NOW + 1 });
    const silent = refusalOf(emit(store, { id: "flour" }));
    expect(silent).toContain("waits on your answer");
    expect(silent).toContain("Call pomade-crew-card emit again");
    expect(emit(store, { id: "flour", reply: "Two; it is on the card now.", answers_message: 1 })).toMatchObject({ status: "shown" });
    expect(store.files.thread(place)).toMatchObject([{ kind: "message" }, { kind: "version" }, { kind: "message", message: { who: "crewmate", text: "Two; it is on the card now." } }]);
    expect(emit(store, { id: "flour" })).toMatchObject({ status: "shown", saved: { revision: 3 } });
  });

  it("writes the first mate's reply alone on the thread of any card", () => {
    const store = testStore();
    emit(store, { id: "flour" });
    const firstmate = { role: "firstmate", session: "s-0" } as const;
    expect(emitCard(store, { params: { title: "", id: ID, reply: "Noted." }, writer: firstmate, owner: QUIZLAB, agent: AGENT, now: NOW, newId: "a2" })).toEqual({
      status: "replied",
      place,
      line: 1,
    });
    expect(store.files.read(place)).toMatchObject({ saved: { revision: 1 } });
  });

  it("refuses a picture it would not keep, and takes one that is in the body", () => {
    const store = testStore();
    expect(refusalOf(emit(store, { body: "<p>Look:</p><img alt='a' src='shots/after.png'>" }))).toContain('the body\'s picture "shots/after.png" would not show');
    expect(store.files.paths()).toEqual([]);
    expect(emit(store, { body: '<p>Look:</p><img alt="a" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">' })).toMatchObject({ status: "shown" });
  });
});

it("names a writer by its session, and by its tab while no session is known", () => {
  expect(writerOf(AGENT, "x").scope).toBe(writerOf({ tabId: "tab-9", sessionId: "s-1" }, "y").scope);
  expect(writerOf({ tabId: "tab-1", sessionId: null }, undefined)).toMatchObject({ session: "tab:tab-1", meta: "" });
  expect(writerOf({ tabId: "tab-1", sessionId: null }, undefined).scope).not.toBe(WRITER.scope);
});
