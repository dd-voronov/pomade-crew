// Creating a card: the file, the writer's tab and session and the index entry in one step, or the refusal
// and nothing written.

import { mkdirSync, truncateSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { answerCard, cardFileText, type EmitCardParams } from "pomade-kit/cards";
import { describe, expect, it } from "vitest";

import { writerOf } from "./caller.ts";
import { AGENT, CHOICES, NOW, png, QUIZLAB, testStore, type TestStore } from "./cards.fixture.ts";
import { type Emitted, emitCard, type EmitInput } from "./emitCard.ts";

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
    expect(emit(store, { id: "flour", title: "Buy flour?", actions: CHOICES }, { now: NOW + 1000, agent: { ...AGENT, tabId: "tab-9" } })).toMatchObject({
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
    expect(refusalOf(emit(store, { id: ID }, { writer: other }))).toContain("another agent put it up, and in Crew a card is its author's alone. Put up a card of your own under another id");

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

  it("puts a reply on the thread of an answered card too, where the captain's words closed it", () => {
    const store = testStore();
    emit(store, { id: "flour", actions: CHOICES });
    expect(store.files.answer(place, { button: "buy", revision: 1, words: "Two bags?", at: NOW + 1 })).toMatchObject({ ok: true });
    expect(refusalOf(emit(store, { id: "flour", reply: "x".repeat(4001) }))).toContain("reply is at most 4000 characters");
    expect(emit(store, { id: "flour", reply: " Yes, two. " }, { now: NOW + 2 })).toMatchObject({ status: "shown", saved: { revision: 2, state: "open" } });
    expect(store.files.thread(place)).toMatchObject([{ kind: "version" }, { kind: "message", message: { who: "crewmate", text: "Yes, two.", at: NOW + 2 } }]);
  });

  it("keeps the buttons in the writer's order, the default where the writer put it", () => {
    const store = testStore();
    const made = emit(store, { id: "flour", actions: [...CHOICES, { id: "ask", label: "Ask the mill" }] });
    expect(made).toMatchObject({ saved: { card: { actions: [{ id: "buy", default: true }, { id: "wait" }, { id: "ask" }] } } });
    expect(store.files.read(place)).toMatchObject({ saved: made.status === "shown" ? made.saved : {} });
  });

  it.each<[string, Partial<NonNullable<EmitCardParams["actions"]>[number]>, string]>([
    ["opens a page", { effect: { kind: "open", target: "settings" } }, "Crew opens none from a card. Drop its effect"],
    ["sends a write", { effect: { kind: "request_write", ask: "w-1" } }, "Crew sends none. Drop its effect"],
    ["waits for an event", { until: { kind: "event", integration: "github", event: "merged" } }, "Crew hears of none. Give its until kind date"],
    ["waits for the captain's word", { until: { kind: "word" } }, "no way for them to ask. Give its until kind date"],
  ])("refuses a button that %s, since its press would do nothing", (_what, over, words) => {
    const store = testStore();
    const refusal = refusalOf(emit(store, { id: "flour", actions: [CHOICES[0]!, { ...CHOICES[1]!, ...over }] }));
    expect(refusal).toMatch(/^Card refused: action "wait" .* Nothing was shown\.$/);
    expect(refusal).toContain(words);
    expect(store.files.paths()).toEqual([]);
  });

  it("takes a button that puts the card off until a task closes, when there is that task", () => {
    const awaitedTask = (ref: string) => (ref === "QUIZ-2" ? { id: "00000002", key: "QUIZ-2", closed: false } : undefined);
    const after = (task: string): Emitted => emit(testStore(), { id: "flour", actions: [CHOICES[0]!, { ...CHOICES[1]!, until: { kind: "close", task } }] }, { facts: { awaitedTask } });
    expect(after("QUIZ-2")).toMatchObject({ status: "shown" });
    expect(refusalOf(after("QUIZ-9"))).toContain("QUIZ-9");
  });

  it("takes a button that puts the card off to a time still to come", () => {
    const store = testStore();
    const later = (at: string): Emitted => emit(store, { id: "flour", actions: [CHOICES[0]!, { ...CHOICES[1]!, until: { kind: "date", at } }] });
    expect(refusalOf(later(new Date(NOW).toISOString()))).toContain("has already passed");
    expect(refusalOf(later("Monday"))).toContain("is not a time");
    expect(later(new Date(NOW + 1000).toISOString())).toMatchObject({ status: "shown", saved: { card: { actions: [{ id: "buy" }, { until: { kind: "date", at: NOW + 1000 } }] } } });
  });

  it("writes the Group Leader's reply alone on the thread of any card", () => {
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

  it("copies a picture named by path into the card's folder, and rewrites its tag alone", () => {
    const store = testStore();
    mkdirSync(join(store.tmp, "shots"));
    writeFileSync(join(store.tmp, "shots/after.png"), png(640, 400));
    const absolute = join(store.tmp, "before & old.png");
    writeFileSync(absolute, png(320, 200, 1));
    const body = `<p>Look:</p><figure class="inf-pictures"><img  alt="The &amp; new" src='shots/after.png'><img src="${absolute.replace("&", "&amp;")}" alt="Old" width="900"></figure><img src="shots/after.png" alt="Again"><img alt="i" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">`;
    const made = emit(store, { id: "flour", body }, { cwd: store.tmp });
    if (made.status !== "shown") throw new Error(refusalOf(made));
    // A file the body names twice is one copy.
    expect(made.pictures).toBe(2);
    const { card } = made.saved;
    const [after, before, again] = card.pictures ?? [];
    expect(card.pictures).toHaveLength(3);
    expect(after).toMatchObject({ alt: "The & new", width: 640, height: 400, group: 0 });
    expect(before).toMatchObject({ alt: "Old", width: 320, height: 200, group: 0 });
    expect(again).toMatchObject({ id: after?.id, alt: "Again", group: 1 });
    expect(card.body).toBe(
      `<p>Look:</p><figure class="inf-pictures"><img  alt="The &amp; new" src="crew-picture:${after?.id}/after.png" width="640" height="400"><img src="crew-picture:${before?.id}/before-old.png" alt="Old" width="320" height="200"></figure><img src="crew-picture:${after?.id}/after.png" alt="Again" width="640" height="400"><img alt="i" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">`,
    );
    expect(store.files.picture(place, `${after?.id}/after.png`)).toEqual(png(640, 400));
    expect(store.files.picture(place, `${before?.id}/before-old.png`)).toEqual(png(320, 200, 1));
    expect(store.files.paths()).toHaveLength(1);

    // The agent revises from the body it reads back; its own files may be gone by then.
    const revised = emit(store, { id: "flour", body: `${card.body}<p>More.</p>` });
    expect(revised).toMatchObject({ status: "shown", saved: { revision: 2, card: { pictures: card.pictures, body: `${card.body}<p>More.</p>` } } });
    // Another card does not have them.
    expect(refusalOf(emit(store, { id: "sugar", body: card.body }))).toBe(`Card picture refused: file not found: crew-picture:${after?.id}/after.png`);
  });

  it("refuses what it cannot keep in the ported words, and writes nothing", () => {
    const store = testStore();
    const file = (name: string, bytes: Buffer | string): void => writeFileSync(join(store.tmp, name), bytes);
    file("a.png", png(4, 4));
    file("cut.png", png(4, 4).subarray(0, 40));
    file("a.gif", "GIF89a");
    file("huge.png", png(4, 4));
    truncateSync(join(store.tmp, "huge.png"), 8 * 1024 * 1024 + 1);
    const refused = (body: string, cwd: string | undefined = store.tmp): string => refusalOf(emit(store, { body }, cwd === "" ? {} : { cwd }));
    expect(refused('<img src="none.png" alt="x">')).toBe("Card picture refused: file not found: none.png");
    expect(refused('<img src="a.png">')).toBe("Card picture refused: a.png needs alt text saying what it proves.");
    expect(refused('<img src="a.png" alt=" ">')).toContain("needs alt text");
    expect(refused('<img src="cut.png" alt="x">')).toBe("Card picture refused: cut.png is not a structurally valid PNG, JPEG or WebP.");
    expect(refused('<img src="a.gif" alt="x">')).toContain("a.gif is not a structurally valid PNG, JPEG or WebP.");
    expect(refused('<img src="huge.png" alt="x">')).toBe("Card picture refused: huge.png must be a regular file no larger than 8MB.");
    expect(refused('<img src="." alt="x">')).toContain(". must be a regular file");
    expect(refused('<img src="a.png" alt="x">', "")).toContain("there is no working copy here to name a picture from");
    expect(refused('<figure data-inf-demo="run.mp4"><img src="a.png" alt="x"></figure>')).toContain("Card demo refused: this app cannot play a recording here");
    expect(refused('<figure data-inf-sound="ring.mp3"></figure>')).toContain("Card sound refused: this app cannot play a sound clip here");
    expect(refused('<script type="application/json" src="map.json"></script>')).toBe("Card data refused: this task cannot keep data files.");
    // A card the kit refuses keeps no picture either.
    expect(refusalOf(emit(store, { body: '<img src="a.png" alt="x">', actions: [{ id: "buy", label: "Buy flour" }] }, { cwd: store.tmp }))).toContain("a decision gives 2 or 3 actions");
    expect(store.files.paths()).toEqual([]);
    expect(store.files.text("project-quizlab")).toBeUndefined();
  });

  it("refuses pictures of more than 64 MB together, a file named twice counting once", () => {
    const store = testStore();
    const big = (name: string, fill: number): void => {
      const picture = png(4, 4, fill);
      // One chunk more before the end, to fill the file up to the limit.
      const length = 8 * 1024 * 1024 - picture.length - 12;
      const pad = Buffer.alloc(length + 12);
      pad.writeUInt32BE(length);
      pad.write("tEXt", 4, "ascii");
      writeFileSync(join(store.tmp, name), Buffer.concat([picture.subarray(0, -12), pad, picture.subarray(-12)]));
    };
    const names = Array.from({ length: 9 }, (_, at) => `p${at}.png`);
    names.forEach(big);
    const body = (shown: string[]): string => shown.map((name) => `<img src="${name}" alt="${name}">`).join("");
    expect(refusalOf(emit(store, { body: body(names) }, { cwd: store.tmp }))).toContain("may total at most 64MB; show fewer or smaller ones.");
    expect(emit(store, { body: body([...names.slice(0, 8), "p0.png"]) }, { cwd: store.tmp })).toMatchObject({ status: "shown" });
  });
});

it("names a writer by its session, and by its tab while no session is known", () => {
  expect(writerOf(AGENT, "x").scope).toBe(writerOf({ tabId: "tab-9", sessionId: "s-1" }, "y").scope);
  expect(writerOf({ tabId: "tab-1", sessionId: null }, undefined)).toMatchObject({ session: "tab:tab-1", meta: "" });
  expect(writerOf({ tabId: "tab-1", sessionId: null }, undefined).scope).not.toBe(WRITER.scope);
});
