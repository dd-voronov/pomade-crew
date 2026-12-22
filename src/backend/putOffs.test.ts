// A put-off card raised again at its time: once, as its next revision, whoever answered it and whether or not
// Crew ran when the time came.

import type { CardPlace, SavedCard } from "pomade-kit/cards";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";

import type { CardsChanged } from "../cards/api.ts";
import { CHOICES, NOW, QUIZLAB, savedCard, testStore, type TestStore } from "./cards.fixture.ts";
import { type PutOffs, putOffs } from "./putOffs.ts";

const HOUR = 3_600_000;
const card = (id: string, at: number): SavedCard =>
  savedCard(id, { actions: [CHOICES[0]!, { id: "later", label: "Not until later", until: { kind: "date", at: new Date(at).toISOString() } }] });
const placeOf = (saved: SavedCard): CardPlace => ({ owner: QUIZLAB, cardId: saved.card.id });

type World = { store: TestStore; told: CardsChanged[]; said: string[]; answer: (saved: SavedCard, button: string) => void; start: (index?: TestStore["index"]) => PutOffs };

function world(): World {
  const store = testStore();
  const told: CardsChanged[] = [];
  const said: string[] = [];
  return {
    store,
    told,
    said,
    answer(saved, button) {
      store.files.put(saved);
      expect(store.files.answer(placeOf(saved), { button, revision: 1, at: Date.now() })).toMatchObject({ ok: true });
      store.index.followAll();
    },
    start(index = store.index) {
      const made: PutOffs = putOffs({
        taskClosed: () => false,
        store: { files: store.files, index },
        // As the backend has it: a change is followed at once.
        changed(change) {
          told.push(change);
          made.follow();
        },
        say: (words) => said.push(words),
      });
      onTestFinished(() => made.stop());
      made.follow();
      return made;
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  onTestFinished(() => void vi.useRealTimers());
});

it("raises the same card at its time and not before, and keeps the answer in the thread", () => {
  const { store, told, answer, start } = world();
  const flour = card("flour", NOW + HOUR);
  const place = placeOf(flour);
  const waiting = start();
  answer(flour, "later");
  waiting.follow();
  vi.advanceTimersByTime(HOUR - 1);
  expect(store.files.read(place)).toMatchObject({ saved: { state: "answered" } });
  expect(told).toEqual([]);
  vi.advanceTimersByTime(1);
  expect(store.files.read(place)).toEqual({ status: "ok", saved: { ...flour, revision: 2, revisedAt: NOW + HOUR } });
  expect(store.index.list({ state: "open" })).toMatchObject({ count: 1, cards: [{ cardId: place.cardId, revision: 2 }] });
  expect(store.files.thread(place)).toMatchObject([{ kind: "version", saved: { revision: 1, answered: { button: { id: "later" } } } }]);
  expect(told).toEqual([{ cards: [{ cardId: place.cardId, owner: QUIZLAB }] }]);
  vi.advanceTimersByTime(HOUR);
  expect(store.files.read(place)).toMatchObject({ saved: { revision: 2 } });
});

it("raises at a start what came due while nothing ran, and waits on for the rest", () => {
  const { store, told, answer, start } = world();
  const [flour, sugar] = [card("flour", NOW + HOUR), card("sugar", NOW + 3 * HOUR)];
  answer(flour, "later");
  answer(sugar, "later");
  vi.setSystemTime(NOW + 2 * HOUR);
  start(store.reopen());
  expect(store.files.read(placeOf(flour))).toMatchObject({ saved: { state: "open", revision: 2 } });
  expect(store.files.read(placeOf(sugar))).toMatchObject({ saved: { state: "answered" } });
  expect(told).toHaveLength(1);
  vi.advanceTimersByTime(HOUR);
  expect(store.files.read(placeOf(sugar))).toMatchObject({ saved: { state: "open", revision: 2 } });
});

it("raises no card answered with another button, and none its agent has replaced", () => {
  const { store, told, answer, start } = world();
  const [flour, sugar] = [card("flour", NOW + HOUR), card("sugar", NOW + HOUR)];
  answer(flour, "buy");
  answer(sugar, "later");
  const waiting = start();
  store.files.put({ ...savedCard("sugar"), revision: 2, revisedAt: NOW + 1 });
  store.index.followAll();
  waiting.follow();
  vi.advanceTimersByTime(2 * HOUR);
  expect(store.files.read(placeOf(flour))).toMatchObject({ saved: { state: "answered", revision: 1 } });
  expect(store.files.read(placeOf(sugar))).toMatchObject({ saved: { state: "open", revision: 2 } });
  expect(told).toEqual([]);
});

it("tries again a card that could not be written, and says so", () => {
  const { store, said, answer, start } = world();
  const flour = card("flour", NOW + HOUR);
  answer(flour, "later");
  const put = vi.spyOn(store.files, "put").mockImplementationOnce(() => {
    throw new Error("the disk is full");
  });
  start();
  vi.advanceTimersByTime(HOUR);
  expect(put).toHaveBeenCalledTimes(1);
  expect(said).toEqual([expect.stringContaining("the disk is full")]);
  vi.advanceTimersByTime(60_000);
  expect(store.files.read(placeOf(flour))).toMatchObject({ saved: { state: "open", revision: 2 } });
});
