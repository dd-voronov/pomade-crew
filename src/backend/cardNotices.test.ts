// The notices of the open cards, against the kit's fake Pomade: one a card, taken back, and posted again
// for a new run alone.

import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { answerCard, cardFileText, cardPaths, type SavedCard } from "pomade-kit/cards";
import type { FakeHost } from "pomade-kit/fake-host";
import type { NoticeParams } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";
import { expect, it, vi } from "vitest";

import { type CardNotices, cardNotices, noticeOf } from "./cardNotices.ts";
import { BAKERY, NOW, savedCard, testPomade, testStore, type TestStore } from "./cards.fixture.ts";

const pathOf = ({ owner, card }: SavedCard): string => cardPaths({ owner, cardId: card.id }).card;

type World = {
  store: TestStore;
  userData: string;
  put: (saved: SavedCard) => void;
  /** The backend as a start makes it, on the state the last one left. */
  start: () => CardNotices;
  /** A run of Pomade to connect to; its posts are counted. */
  pomade: (startId: string) => Promise<{ fake: FakeHost; posts: NoticeParams[] }>;
  disconnect: () => void;
};

function world(): World {
  const store = testStore();
  const state = join(store.tmp, "state");
  const userData = join(store.tmp, "ud");
  mkdirSync(state, { recursive: true });
  let host: HostClient | undefined;
  return {
    store,
    userData,
    put(saved) {
      store.drop(pathOf(saved), cardFileText(saved));
      store.index.followAll();
    },
    start: () => cardNotices({ state, index: store.index, files: store.files, host: () => host, source: "pomade-crew", userData, say: (words) => expect.unreachable(words) }),
    async pomade(startId) {
      const { fake, host: connected } = await testPomade({ startId });
      host = connected;
      const posts: NoticeParams[] = [];
      const post = connected.notices.post.bind(connected.notices);
      vi.spyOn(connected.notices, "post").mockImplementation((notice) => {
        posts.push(notice);
        return post(notice);
      });
      return { fake, posts };
    },
    disconnect: () => (host = undefined),
  };
}
const keysOf = (fake: FakeHost): (string | undefined)[] => fake.notices.map(({ key }) => key).sort();

function answered(saved: SavedCard): SavedCard {
  const made = answerCard(saved, { button: "note-done", revision: saved.revision, at: NOW + 1 });
  if (!made.ok) throw new Error(made.message);
  return made.saved;
}

it("posts an open card once Pomade is ready, naming agent and card, and takes it back when it is answered", async () => {
  const { store, put, start, pomade } = world();
  const flour = savedCard("flour");
  put(flour);
  const notices = start();
  const { fake, posts } = await pomade("run-1");
  notices.follow();
  await notices.settled();
  expect(posts).toEqual([]);
  notices.ready("run-1");
  await notices.settled();
  expect(fake.notices).toEqual([
    { title: "Count the shelf: Flour is low", key: flour.card.id, action: { kind: "openApp", route: `card/${flour.card.id}`, projectId: "quizlab" } },
  ]);
  const sugar = savedCard("sugar", {}, { owner: BAKERY });
  put(sugar);
  notices.follow();
  notices.follow();
  await notices.settled();
  expect(posts).toHaveLength(2);
  expect(fake.notices.find(({ key }) => key === sugar.card.id)?.action).toMatchObject({ projectId: "bakery" });

  put(answered(flour));
  notices.follow();
  await notices.settled();
  expect(keysOf(fake)).toEqual([sugar.card.id]);
  // Whether an unreadable card is still open is not known; a card whose file is gone is not there.
  store.drop(pathOf(sugar), "{");
  store.index.followAll();
  notices.follow();
  await notices.settled();
  expect(keysOf(fake)).toEqual([sugar.card.id]);
});

it("posts the open cards again for a new run, and nothing for a reconnect or a restarted backend", async () => {
  const { put, start, pomade, disconnect } = world();
  put(savedCard("flour"));
  const notices = start();
  await pomade("run-1");
  notices.ready("run-1");
  await notices.settled();

  notices.away();
  disconnect();
  put(savedCard("sugar"));
  notices.follow();
  await notices.settled();
  const same = await pomade("run-1");
  notices.ready("run-1");
  await notices.settled();
  // What became open meanwhile is news; what the run was told is not said again.
  expect(same.posts.map(({ key }) => key)).toEqual([savedCard("sugar").card.id]);

  const restarted = start();
  restarted.ready("run-1");
  await restarted.settled();
  expect(same.posts).toHaveLength(1);

  const next = await pomade("run-2");
  restarted.ready("run-2");
  await restarted.settled();
  expect(keysOf(next.fake)).toEqual([savedCard("flour").card.id, savedCard("sugar").card.id]);
});

it("leaves the withdrawal for Pomade when it is closed", async () => {
  const { put, start, pomade, disconnect, userData } = world();
  const flour = savedCard("flour");
  put(flour);
  const notices = start();
  await pomade("run-1");
  notices.ready("run-1");
  await notices.settled();
  notices.away();
  disconnect();
  put(answered(flour));
  notices.follow();
  await notices.settled();
  const queue = join(userData, "notices/queue");
  const [file = ""] = readdirSync(queue);
  expect(JSON.parse(readFileSync(join(queue, file), "utf8"))).toMatchObject({ withdraw: flour.card.id, source: "pomade-crew" });
});

it("keeps a notice's title to one line Pomade takes", () => {
  const saved = savedCard("flour");
  const long = { ...saved, card: { ...saved.card, title: `Flour\n${"x".repeat(300)}` } };
  const { title } = noticeOf(long);
  expect(title).toHaveLength(200);
  expect(title).toMatch(/^Count the shelf: Flour x+…$/);
  expect(noticeOf({ ...saved, card: { ...saved.card, meta: "" } }).title).toBe("Flour is low");
  expect(noticeOf({ ...saved, card: { ...saved.card, meta: "", title: "Merge `average`" } }).title).toBe("Merge average");
});
