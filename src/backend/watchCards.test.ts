// The cards folder followed on a real disk.

import { rmSync } from "node:fs";
import { join } from "node:path";

import { cardFileText } from "pomade-kit/cards";
import { expect, it, onTestFinished, vi } from "vitest";

import { savedCard, testStore } from "./cards.fixture.ts";
import { watchCards } from "./watchCards.ts";

const PATH = "project-quizlab/card-shelf-flour.card.json";

it("brings a file changed by another hand into the index, and says which card changed", { timeout: 20_000 }, async () => {
  const store = testStore();
  const heard: string[] = [];
  const watching = watchCards(store.files, store.index, (paths) => heard.push(...paths));
  onTestFinished(() => watching.stop());
  const count = (): number => store.index.list({}).count;
  const seen = (check: () => void) => vi.waitFor(check, { timeout: 8000, interval: 20 });

  store.drop(PATH, cardFileText(savedCard("flour")));
  await seen(() => expect(count()).toBe(1));
  expect(heard).toContain(PATH);

  heard.length = 0;
  store.drop("project-quizlab/card-shelf-flour.thread.jsonl", '{"kind":"message"}\n');
  await seen(() => expect(heard).toContain(PATH));

  store.drop(PATH, "{");
  await seen(() => expect(store.index.list({}).cards).toMatchObject([{ status: "broken" }]));

  rmSync(join(store.files.folder, "project-quizlab"), { recursive: true });
  await seen(() => expect(count()).toBe(0));

  // The whole folder replaced, as a sync or a restore does.
  rmSync(store.files.folder, { recursive: true });
  await new Promise((done) => setTimeout(done, 300));
  store.drop(PATH, cardFileText(savedCard("flour")));
  await seen(() => expect(count()).toBe(1));
});
