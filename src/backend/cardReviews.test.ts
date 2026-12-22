import { readdirSync } from "node:fs";
import { join } from "node:path";

import { afterEach, expect, it, vi } from "vitest";

import { cardTimes } from "../cards/times.ts";
import { cardTimeWords } from "../tasks/timeWords.ts";
import { cardFiles } from "./cardFiles.ts";
import { cardReviews } from "./cardReviews.ts";
import { NOW, QUIZLAB, savedCard } from "./cards.fixture.ts";
import { tempFolder } from "./tasks.fixture.ts";

const FLOUR = { owner: QUIZLAB, cardId: "card-shelf-flour" };
const span = (from: number, to: number) => ({ from: NOW + from, to: NOW + to });

afterEach(() => {
  vi.useRealTimers();
});

function shelf() {
  const tmp = tempFolder();
  const files = cardFiles(join(tmp, "cards"));
  return { files, on: (mac: string) => cardReviews({ files, state: join(tmp, mac) }), names: () => readdirSync(join(files.folder, "project-quizlab")).sort() };
}

it("keeps a span as one line once it is over, and tells of one that goes on", () => {
  const { files, on } = shelf();
  const reviews = on("mac");
  reviews.raised(FLOUR, NOW);
  expect(reviews.of(FLOUR)).toEqual({ whole: true, spans: [] });
  reviews.seen(FLOUR, "v1", span(10, 20), false);
  reviews.seen(FLOUR, "v1", span(10, 40), false);
  expect(reviews.of(FLOUR).spans).toEqual([span(10, 40)]);
  expect(files.reviews(FLOUR)).toHaveLength(1);
  reviews.seen(FLOUR, "v1", span(10, 50), true);
  expect(files.reviews(FLOUR)).toEqual([{ kind: "raised", at: NOW }, { kind: "review", ...span(10, 50) }]);
  expect(reviews.of(FLOUR).spans).toEqual([span(10, 50)]);
});

it("ends a span whose frame went silent, and one a stop of the backend left, where it was last told", () => {
  vi.useFakeTimers();
  const { files, on } = shelf();
  const reviews = on("mac");
  reviews.seen(FLOUR, "v1", span(10, 20), false);
  vi.advanceTimersByTime(30_000);
  expect(files.reviews(FLOUR)).toEqual([{ kind: "review", ...span(10, 20) }]);
  reviews.seen(FLOUR, "v2", span(100, 120), false);
  // Killed: nothing is said to it.
  const again = on("mac");
  expect(files.reviews(FLOUR)).toHaveLength(2);
  expect(again.of(FLOUR)).toEqual({ whole: false, spans: [span(10, 20), span(100, 120)] });
});

it("has a file a Mac, and reads them all", () => {
  const { on, names } = shelf();
  const [one, two] = [on("one"), on("two")];
  one.raised(FLOUR, NOW);
  one.seen(FLOUR, "v1", span(0, 10), true);
  two.seen(FLOUR, "v1", span(20, 30), true);
  on("one").seen({ ...FLOUR, cardId: "card-shelf-flour2" }, "v1", span(0, 99), true);
  expect(names()).toHaveLength(3);
  expect(one.of(FLOUR)).toEqual({ whole: true, spans: expect.arrayContaining([span(0, 10), span(20, 30)]) });
  expect(two.of(FLOUR).spans).toHaveLength(2);
});

it("gives a card's times, and says what was not recorded", () => {
  const saved = savedCard("flour");
  const times = cardTimes(saved, { whole: true, spans: [span(2000, 5000), span(4000, 9000)] });
  expect(times).toEqual({ raisedAt: NOW, firstShownAt: NOW + 2000, answeredAt: null, reviewing: 7000, whole: true });
  const answered = { ...saved, state: "answered", answered: { at: NOW + 9000 } } as unknown as typeof saved;
  expect(cardTimes(answered, { whole: true, spans: [] })).toMatchObject({ firstShownAt: null, answeredAt: NOW + 9000, reviewing: 0 });
  expect(cardTimeWords(cardTimes(saved, { whole: true, spans: [] }))).toMatchObject({ first_shown: "not yet", answered: "not yet", reviewing: "0s" });
  expect(cardTimeWords(cardTimes(saved, { whole: false, spans: [] }))).toMatchObject({ first_shown: "not recorded", reviewing: "not recorded" });
  // Shown since, and nobody knows whether it was before.
  expect(cardTimeWords(cardTimes(saved, { whole: false, spans: [span(0, 1000)] }))).toMatchObject({ first_shown: "not recorded", reviewing: "1s" });
});
