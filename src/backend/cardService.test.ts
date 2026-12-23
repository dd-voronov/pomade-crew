// The backend's API as a caller sees it: who is asked for, what is read, what is told, how a card is
// answered, and where "Open agent" goes.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { type CardPlace, cardPaths } from "pomade-kit/cards";
import type { FakeHost } from "pomade-kit/fake-host";
import type { JsonValue } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";
import { describe, expect, it } from "vitest";

import { APP_ID } from "../app.ts";
import { CARD_METHODS, type CardsChanged } from "../cards/api.ts";
import { answerText } from "../cards/answerText.ts";
import { taskRecord } from "../tasks/record.fixture.ts";
import type { TaskRecord } from "../tasks/record.ts";
import { AGENT, BAKERY, CHOICES, NO_LINKS, NOW, png, QUIZLAB, savedCard, testPomade, testStore, type TestStore, WORKSPACE } from "./cards.fixture.ts";
import { type AgentTabsCalls, cardService, type CardTasks } from "./cardService.ts";

const caller = { tabId: "tab-1", projectId: "bakery" };
const params = { title: "Flour is low", body: "<p>One bag left.</p>", id: "flour" };

/** Agents of no task. */
const NO_TASKS: CardTasks = {
  mates: { groupOf: () => undefined, writerOf: () => ({ role: "crewmate", scope: "", meta: "" }), refusalOf: () => undefined, withMerges: (_group, body) => ({ body, listed: () => {} }), answer: () => {}, of: () => null },
  newProjects: { isPress: () => false, press: () => "", emitRefusal: () => undefined },
  ownerActed: () => {},
  ownersWords: () => undefined,
  bringBack: () => Promise.reject(new Error("bringBack")),
  ownTask: () => undefined,
  named: () => undefined,
  groupOf: () => null,
  mergeCards: { offer: () => Promise.reject(new Error("offer")), shapeRefusal: () => undefined, keep: () => {} },
  landings: { kindOf: () => undefined, press: () => Promise.reject(new Error("press")), of: () => null, leftOut: () => [], pullRequestOf: () => null },
};

type Service = {
  store: TestStore;
  told: CardsChanged[];
  /** What was handed over for the agents. */
  handed: { place: CardPlace; text: string }[];
  said: string[];
  fake: FakeHost;
  host: HostClient;
  /** Calls as Crew's command and frames do, or as `from`. */
  call: (method: string, request: JsonValue, from?: string) => Promise<JsonValue>;
};

async function service(agentTabs?: AgentTabsCalls, refuses?: string, tasks: CardTasks = NO_TASKS): Promise<Service> {
  const store = testStore();
  const told: CardsChanged[] = [];
  const handed: Service["handed"] = [];
  const said: string[] = [];
  const { fake, host } = await testPomade();
  const handlers = cardService({
    store,
    workspace: WORKSPACE,
    agentTabs: () => agentTabs ?? host.agentTabs,
    delivery: {
      deliverAnswer(place, text) {
        if (refuses !== undefined) throw new Error(refuses);
        handed.push({ place, text });
      },
      of: () => null,
    },
    tasks,
    links: NO_LINKS,
    changed: (change) => told.push(change),
    say: (words) => said.push(words),
    now: () => NOW,
  });
  const call = async (method: string, request: JsonValue, from = APP_ID): Promise<JsonValue> => {
    const handler = handlers[method];
    if (!handler) throw new Error(method);
    return handler(request, { from });
  };
  return { store, told, handed, said, fake, host, call };
}
const silent: AgentTabsCalls = { list: () => Promise.reject(new Error("no answer")), focus: () => Promise.reject(new Error("focus")), resume: () => Promise.reject(new Error("resume")) };

it("puts a card in the project its tab is in now, tells it, and reads it back with its thread and agent", async () => {
  const { store, told, call } = await service();
  const made = (await call("cards.emit", { caller, params })) as { cardId: string };
  expect(made).toMatchObject({ status: "shown", title: "Flour is low", revision: 1 });
  expect(told).toEqual([{ cards: [{ cardId: made.cardId, owner: QUIZLAB }] }]);
  store.files.addMessage({ owner: QUIZLAB, cardId: made.cardId }, { who: "captain", text: "How many?", at: NOW + 1 });
  expect(await call("cards.read", { cardId: made.cardId, projectId: "quizlab" })).toMatchObject({
    status: "ok",
    saved: { state: "open", card: { title: "Flour is low" } },
    thread: [{ number: 1, who: "captain", text: "How many?", at: NOW + 1 }],
    agent: { tabId: "tab-1", sessionId: "s-1", agentId: "claude", cwd: `${WORKSPACE}/quizlab` },
    pictures: [],
    delivery: null,
    openAgent: { possible: true },
  });
  expect(await call("cards.list", { projectId: "quizlab" })).toMatchObject({ count: 1 });
  expect(await call("cards.list", { projectId: "bakery" })).toMatchObject({ count: 0 });
  expect(await call("cards.search", { words: "flour" })).toMatchObject({ count: 1 });
  expect(await call("cards.read", { cardId: "card-none" })).toEqual({ status: "missing" });
});

it("reads an agent's own card by its short id, and another agent's by the whole one alone", async () => {
  const { call } = await service();
  const { cardId } = (await call("cards.emit", { caller, params })) as { cardId: string };
  const other = { ...caller, tabId: "tab-2" };
  expect(await call("cards.read", { cardId: "flour", caller })).toMatchObject({ status: "ok", saved: { card: { id: cardId } } });
  expect(await call("cards.read", { cardId: "flour", caller: other })).toEqual({ status: "missing" });
  expect(await call("cards.read", { cardId, caller: other })).toMatchObject({ status: "ok" });
  expect(await call("cards.read", { cardId: "flour", projectId: "quizlab" })).toEqual({ status: "missing" });
  expect(await call("cards.read", { cardId: "Not an id", caller })).toEqual({ status: "missing" });
});

it("makes no card when Pomade cannot say whose tab it is", async () => {
  const { store, told, call } = await service(silent);
  await expect(call("cards.emit", { caller, params })).rejects.toThrow("no answer");
  expect(store.files.paths()).toEqual([]);
  expect(told).toEqual([]);
});

it("refuses parameters it cannot take", async () => {
  const { call } = await service();
  await expect(call("cards.list", { state: "lost" })).rejects.toMatchObject({ code: "invalid-params" });
  await expect(call("cards.list", { projectId: "../up" })).rejects.toMatchObject({ code: "invalid-params" });
  await expect(call("cards.emit", { params })).rejects.toMatchObject({ code: "invalid-params" });
  await expect(call("cards.emit", { caller, params, cwd: "shots" })).rejects.toMatchObject({ code: "invalid-params" });
  await expect(call("cards.emit", { caller, params: { title: 3 } })).resolves.toEqual({ status: "invalid", message: "emit_card refused: title must be text" });
});

it("reads a card's pictures by their place in the workspace, and gives their bytes", async () => {
  const { store, call } = await service();
  mkdirSync(join(store.tmp, "shots"));
  writeFileSync(join(store.tmp, "shots/shelf.png"), png(640, 400));
  const { cardId } = (await call("cards.emit", { caller, cwd: store.tmp, params: { ...params, body: '<img src="shots/shelf.png" alt="The shelf">' } })) as { cardId: string };
  const { pictures } = (await call("cards.read", { cardId })) as { pictures: { src: string; path: string }[] };
  const [picture] = pictures;
  const name = picture?.src.replace("crew-picture:", "");
  expect(name).toMatch(/^[0-9a-f]{32}\/shelf\.png$/);
  expect(pictures).toEqual([{ src: picture?.src, path: `Apps/pomade-crew/cards/project-quizlab/${cardId}/${name}`, alt: "The shelf", width: 640, height: 400 }]);
  expect(await call("cards.picture", { cardId, src: picture?.src ?? "" })).toEqual({ status: "ok", type: "image/png", base64: png(640, 400).toString("base64") });
  for (const src of ["shots/shelf.png", "crew-picture:../card.png", `crew-picture:${"0".repeat(32)}/../card.png`, `crew-picture:${"0".repeat(32)}/a/b.png`, `crew-picture:${"0".repeat(32)}.png`]) {
    expect(await call("cards.picture", { cardId, src })).toEqual({ status: "missing" });
  }
});

describe("answering", () => {
  const place = { owner: QUIZLAB, cardId: savedCard("flour").card.id };
  const { cardId } = place;
  const ask = { cardId, projectId: "quizlab", revision: 1, button: "buy" };
  const decision = savedCard("flour", { actions: CHOICES });

  async function withCard(saved = decision, refuses?: string): Promise<Service> {
    const given = await service(undefined, refuses);
    given.store.files.put(saved);
    given.store.index.followAll();
    return given;
  }
  /** The call was turned down and nothing followed from it. */
  function expectUntouched({ store, told, handed }: Service, before = decision): void {
    expect(store.files.read(place)).toEqual({ status: "ok", saved: before });
    expect(told).toEqual([]);
    expect(handed).toEqual([]);
  }

  it("writes the answer into the file and the index, tells it, and hands its text over for the agent", async () => {
    const { store, told, handed, call } = await withCard();
    const answers = [{ name: "bags", values: ["2"], labels: ["Two bags"], changed: true }];
    const answered = { button: { id: "buy", label: "Buy flour" }, words: "The mill on the corner.", answers, at: NOW, revision: 1 };
    const saved = { ...decision, state: "answered" as const, answered };
    expect(await call("cards.answer", { ...ask, words: " The mill on the corner. ", answers })).toEqual({ status: "answered", saved });
    expect(store.files.read(place)).toEqual({ status: "ok", saved });
    expect(store.index.list({ state: "answered" })).toMatchObject({ count: 1, cards: [{ cardId, answerLabel: "Buy flour" }] });
    expect(told).toEqual([{ cards: [{ cardId, owner: QUIZLAB }] }]);
    expect(handed).toEqual([{ place, text: answerText(saved, answered) }]);
  });

  it.each([
    ["the app's Decline", decision, "app-decline", "Decline"],
    ["a note's button", savedCard("flour"), "note-done", "Got it"],
  ])("takes %s", async (_what, saved, button, label) => {
    const { handed, call } = await withCard(saved);
    expect(await call("cards.answer", { ...ask, button })).toMatchObject({ status: "answered", saved: { answered: { button: { id: button, label } } } });
    expect(handed).toEqual([{ place, text: expect.stringContaining(label) }]);
  });

  it.each([
    ["a button of no card", decision, "sell"],
    ["a note's button on a decision", decision, "note-done"],
    ["Decline on a note", savedCard("flour"), "app-decline"],
    ["Decline on a decision with a way out of its own", savedCard("flour", { actions: [CHOICES[0]!, { id: "wait", label: "Wait", declines: true }] }), "app-decline"],
  ])("refuses %s", async (_what, saved, button) => {
    const given = await withCard(saved);
    expect(await given.call("cards.answer", { ...ask, button })).toEqual({ status: "refused", reason: `The card has no button "${button}".` });
    expectUntouched(given, saved);
  });

  it("refuses an answer to a revision that was replaced", async () => {
    const given = await withCard();
    const revised = { ...decision, revision: 2, revisedAt: NOW + 1 };
    given.store.files.put(revised);
    expect(await given.call("cards.answer", ask)).toEqual({ status: "refused", reason: "The answer is to revision 1, and the card is at revision 2." });
    expectUntouched(given, revised);
  });

  it("refuses a second answer and keeps the first", async () => {
    const { store, told, handed, call } = await withCard();
    await call("cards.answer", ask);
    expect(await call("cards.answer", { ...ask, button: "wait" })).toEqual({ status: "refused", reason: "The card is already answered." });
    expect(store.files.read(place)).toMatchObject({ saved: { answered: { button: { id: "buy" } } } });
    expect([told.length, handed.length]).toEqual([1, 1]);
  });

  it("answers the card of the project it is asked for", async () => {
    const { store, handed, call } = await withCard();
    store.files.put({ ...decision, owner: BAKERY });
    store.index.followAll();
    await call("cards.answer", ask);
    expect(handed.map((one) => one.place)).toEqual([place]);
    expect(store.files.read({ owner: BAKERY, cardId })).toMatchObject({ saved: { state: "open" } });
  });

  it("says when there is no card, and why a file that cannot be read takes no answer", async () => {
    const { store, call } = await withCard();
    expect(await call("cards.answer", { ...ask, cardId: "card-none" })).toEqual({ status: "missing" });
    store.drop(cardPaths(place).card, "{");
    expect(await call("cards.answer", ask)).toEqual({ status: "refused", reason: expect.stringContaining("is broken") });
  });

  it.each([
    ["no revision", { revision: undefined }],
    ["half a revision", { revision: 1.5 }],
    ["no button", { button: undefined }],
    ["words that are no text", { words: 3 }],
    ["answers of another shape", { answers: [{ name: "bags" }] }],
  ])("takes no call with %s", async (_what, over) => {
    const given = await withCard();
    await expect(given.call("cards.answer", { ...ask, ...over } as JsonValue)).rejects.toMatchObject({ code: "invalid-params" });
    expectUntouched(given);
  });

  it("keeps the card answered when its text can never be sent, and logs it", async () => {
    const { store, told, said, call } = await withCard(decision, "The answer's text is blank.");
    expect(await call("cards.answer", ask)).toMatchObject({ status: "answered" });
    expect(store.files.read(place)).toMatchObject({ saved: { state: "answered" } });
    expect(told).toHaveLength(1);
    expect(said).toEqual([expect.stringContaining("The answer's text is blank.")]);
  });
});

describe("writing under a card", () => {
  const place = { owner: QUIZLAB, cardId: savedCard("flour").card.id };
  const ask = { cardId: place.cardId, projectId: "quizlab", revision: 1 };
  const decision = savedCard("flour", { actions: CHOICES });
  const note = { kind: "paragraph", label: "", heading: "", path: "p", quote: "One bag left.\nMerge it.", comment: "Buy two." };
  const withCard = async (tasks?: CardTasks): Promise<Service> => {
    const given = await service(undefined, undefined, tasks);
    given.store.files.put(decision);
    given.store.index.followAll();
    return given;
  };

  it("adds a line to the thread, tells it, hands its text over, and leaves the card open", async () => {
    const { store, told, handed, call } = await withCard();
    expect(await call("cards.comment", { ...ask, words: " Two things. ", notes: [note] })).toEqual({ status: "sent", number: 1 });
    expect(store.files.read(place)).toEqual({ status: "ok", saved: decision });
    const line = "Two things.\n\n> [1] paragraph\n> One bag left.\n> Merge it.\nBuy two.";
    expect(store.files.thread(place)).toMatchObject([{ kind: "message", message: { who: "captain", text: line, at: NOW } }]);
    expect(told).toEqual([{ cards: [place] }]);
    expect(handed).toEqual([{ place, text: expect.stringContaining("One bag left.\n> Merge it.\nBuy two.") }]);
    // A send whose answer was lost is made again.
    expect(await call("cards.comment", { ...ask, words: "Two things.", notes: [note] })).toEqual({ status: "sent", number: 1 });
    expect(handed).toHaveLength(1);
    expect(await call("cards.comment", { ...ask, words: "And milk." })).toEqual({ status: "sent", number: 2 });
    expect(handed).toHaveLength(2);
  });

  it("sends a held crewmate on with what it was told first", async () => {
    const taskId = decision.card.taskId ?? "";
    const { handed, call } = await withCard({ ...NO_TASKS, ownersWords: (id) => (id === taskId ? "The pause is over." : undefined) });
    await call("cards.comment", { ...ask, words: "Go on." });
    expect(handed.map(({ text }) => text)).toEqual([...(taskId === "" ? [] : ["The pause is over."]), expect.stringMatching(/\nGo on\.$/)]);
  });

  it("gives the first mate what is written under a card of its own, as the Owner's act", async () => {
    const owner = { kind: "group", id: "g-study" } as const;
    const own = savedCard("flour", { actions: CHOICES }, { owner });
    const answered: unknown[] = [];
    const acted: unknown[] = [];
    const { store, handed, call } = await service(undefined, undefined, { ...NO_TASKS, mates: { ...NO_TASKS.mates, answer: (at, text) => void answered.push([at, text]) }, ownerActed: (at) => void acted.push(at) });
    store.files.put(own);
    store.index.followAll();
    const at = { owner, cardId: own.card.id };
    expect(await call("cards.comment", { cardId: own.card.id, revision: 1, words: "Go on." })).toEqual({ status: "sent", number: 1 });
    expect(answered).toEqual([[at, expect.stringMatching(/\nGo on\.$/)]]);
    expect(acted).toEqual([at]);
    expect(handed).toEqual([]);
  });

  it("puts the notes that came with an answer in the thread and in the answer's text", async () => {
    const { store, handed, call } = await withCard();
    expect(await call("cards.answer", { ...ask, button: "buy", words: "Yes.", notes: [note] })).toMatchObject({ status: "answered", saved: { answered: { words: "Yes." } } });
    expect(store.files.thread(place)).toMatchObject([{ message: { who: "captain", text: "> [1] paragraph\n> One bag left.\n> Merge it.\nBuy two.", at: NOW } }]);
    expect(handed).toEqual([{ place, text: expect.stringMatching(/Buy flour[^]*With the answer the captain sent a note[^]*\n> Merge it\.\nBuy two\.$/) }]);
    expect(await call("cards.comment", { ...ask, words: "Wait." })).toEqual({ status: "refused", reason: "The card is already answered." });
    expect(handed).toHaveLength(1);
  });

  it("writes no notes with an answer that is refused", async () => {
    const { store, call } = await withCard();
    expect(await call("cards.answer", { ...ask, button: "sell", notes: [note] })).toMatchObject({ status: "refused" });
    expect(store.files.thread(place)).toEqual([]);
  });

  it("takes nothing blank, too long or of another shape", async () => {
    const { store, handed, call } = await withCard();
    for (const wrong of [{}, { words: " " }, { words: "x".repeat(4001) }, { notes: "x" }, { notes: [{ ...note, comment: "" }] }, { notes: Array.from({ length: 21 }, () => note) }, { words: "Hi", revision: "1" }]) {
      await expect(call("cards.comment", { ...ask, ...wrong } as JsonValue)).rejects.toMatchObject({ code: "invalid-params" });
    }
    expect(await call("cards.comment", { ...ask, cardId: "card-none", words: "Hi" })).toEqual({ status: "missing" });
    expect([store.files.thread(place), handed]).toEqual([[], []]);
  });
});

describe("another caller", () => {
  const READS: string[] = [CARD_METHODS.list, CARD_METHODS.search, CARD_METHODS.read, CARD_METHODS.picture];
  const flour = savedCard("flour", { actions: CHOICES });
  const { id: cardId } = flour.card;
  const requests: Record<string, JsonValue> = {
    [CARD_METHODS.emit]: { caller, params },
    [CARD_METHODS.answer]: { cardId, projectId: "quizlab", revision: 1, button: "buy" },
    [CARD_METHODS.openAgent]: { cardId },
  };

  it.each(["pomade-runner", "pomade"])("is refused everything but the reads: %s", async (from) => {
    const { store, told, handed, said, fake, call } = await service();
    store.files.put(flour);
    store.index.followAll();
    store.agents.keep({ owner: flour.owner, cardId }, AGENT);
    const paths = store.files.paths();
    for (const method of Object.values(CARD_METHODS).filter((each) => !READS.includes(each))) {
      await expect(call(method, requests[method] ?? {}, from)).rejects.toMatchObject({ code: "capability-denied", message: `Crew alone may call ${method}.` });
    }
    expect(store.files.paths()).toEqual(paths);
    expect(store.files.read({ owner: flour.owner, cardId })).toEqual({ status: "ok", saved: flour });
    expect([told, handed, said, fake.focusedAgentTabs, fake.openedAgentTabs]).toEqual([[], [], [], [], []]);
  });

  it.each(["pomade-runner", "pomade"])("reads the cards and their pictures: %s", async (from) => {
    const { store, call } = await service();
    writeFileSync(join(store.tmp, "shelf.png"), png(640, 400));
    const made = (await call("cards.emit", { caller, cwd: store.tmp, params: { ...params, body: '<img src="shelf.png" alt="The shelf">' } })) as { cardId: string };
    expect(await call("cards.list", {}, from)).toMatchObject({ count: 1 });
    expect(await call("cards.search", { words: "flour" }, from)).toMatchObject({ count: 1 });
    const read = (await call("cards.read", { cardId: made.cardId }, from)) as { status: string; pictures: { src: string }[] };
    expect(read.status).toBe("ok");
    expect(await call("cards.picture", { cardId: made.cardId, src: read.pictures[0]?.src ?? "" }, from)).toMatchObject({ status: "ok", type: "image/png" });
  });
});

describe("cards.review", () => {
  it("keeps how long the card was in front of the Owner, and the card's times have it", async () => {
    const { store, told, call } = await service();
    const { cardId } = (await call("cards.emit", { caller, params })) as { cardId: string };
    const about = { projectId: "quizlab", cardId, view: "v1" };
    told.length = 0;
    // The frame's clock may be ahead of the backend's.
    expect(await call("cards.review", { ...about, from: NOW - 5000, to: NOW + 1000, over: true })).toEqual({ status: "kept" });
    expect(await call("cards.read", { cardId })).toMatchObject({ times: { raisedAt: NOW, firstShownAt: NOW - 5000, answeredAt: null, reviewing: 5000 } });
    expect(await call("cards.review", { ...about, cardId: "card-shelf-rice", from: 1, to: 2, over: true })).toEqual({ status: "missing" });
    await expect(call("cards.review", { ...about, from: 1.5, to: 2, over: true })).rejects.toMatchObject({ code: "invalid-params" });
    // Nobody reads the cards again for it.
    expect(told).toEqual([]);
    expect(store.files.paths()).toHaveLength(1);
  });
});

describe("Open agent", () => {
  /** Asks for the agent of a card on file, `null` when this Mac kept nothing about it. */
  const open = async (given: Service, over: Partial<typeof AGENT> | null = {}): Promise<{ reach: JsonValue; answer: JsonValue }> => {
    const saved = savedCard("flour");
    given.store.files.put(saved);
    given.store.index.followAll();
    const cardId = saved.card.id;
    if (over) given.store.agents.keep({ owner: saved.owner, cardId }, { ...AGENT, ...over });
    const { openAgent } = (await given.call("cards.read", { cardId })) as { openAgent: JsonValue };
    return { reach: openAgent, answer: await given.call("cards.openAgent", { cardId }) };
  };

  it("focuses the tab the session is in now, not the one it was in", async () => {
    const given = await service();
    given.fake.updateAgentTab("tab-1", { sessionId: "s-2" });
    const { tabId } = await given.host.agentTabs.resume({ agentId: "claude", sessionId: "s-1", projectId: "quizlab" });
    expect(await open(given)).toEqual({ reach: { possible: true }, answer: { status: "opened", tabId } });
    expect(given.fake.focusedAgentTabs).toEqual([tabId]);
  });

  it("resumes a session no tab is on, in the folder it ran in", async () => {
    const given = await service();
    given.fake.closeAgentTab("tab-1");
    expect(await open(given, { cwd: `${WORKSPACE}/quizlab` })).toMatchObject({ reach: { possible: true }, answer: { status: "opened" } });
    expect(given.fake.openedAgentTabs).toMatchObject([{ agentId: "claude", sessionId: "s-1", projectId: "quizlab", cwd: "quizlab" }]);
  });

  /** A card written in `s-1` by the crewmate of a task that is in the session `c-2` now, after `/clear`. */
  const ofCrewmate = async (task: Partial<TaskRecord>, kept: typeof AGENT | null = AGENT) => {
    const back: string[] = [];
    const record = { ...taskRecord({ crewmate: { agentId: "claude", tabId: "tab-9", sessionId: "c-2" } }), ...task };
    const tasks: CardTasks = { ...NO_TASKS, named: (ref) => (ref === record.id ? record : undefined), bringBack: ({ key }) => (back.push(key), Promise.resolve({ ok: true, tabId: "tab-1" })) };
    const given = await service(undefined, undefined, tasks);
    const saved = savedCard("flour");
    saved.card.taskId = record.id;
    given.store.files.put(saved);
    given.store.index.followAll();
    if (kept) given.store.agents.keep({ owner: saved.owner, cardId: saved.card.id }, kept);
    return { ...given, back, open: () => given.call("cards.openAgent", { cardId: saved.card.id }) };
  };

  it("goes to the crewmate of the card's task in the session it is in now, not to the one that wrote the card", async () => {
    const { fake, back, open } = await ofCrewmate({});
    fake.updateAgentTab("tab-1", { sessionId: "c-2" }, "clear");
    expect(await open()).toEqual({ status: "opened", tabId: "tab-1" });
    expect([fake.focusedAgentTabs, fake.openedAgentTabs, back]).toEqual([["tab-1"], [], []]);
  });

  it("brings a crewmate at work back as Continue does when its session is in no tab, and shows it", async () => {
    // `tab-1` is on the session that wrote the card.
    const { fake, back, open } = await ofCrewmate({});
    expect(await open()).toEqual({ status: "opened", tabId: "tab-1" });
    expect([back, fake.focusedAgentTabs, fake.openedAgentTabs]).toEqual([["QUIZ-1"], ["tab-1"], []]);
  });

  it("resumes the last session of a crewmate whose task has closed, marked as a crewmate's, to be read", async () => {
    const { fake, back, open } = await ofCrewmate({ status: "done", crewmate: { agentId: "claude", tabId: "tab-9", sessionId: "s-1" } });
    fake.closeAgentTab("tab-1");
    expect(await open()).toMatchObject({ status: "opened" });
    expect(fake.openedAgentTabs).toMatchObject([{ sessionId: "s-1", crewmate: true }]);
    expect(back).toEqual([]);
  });

  it("does not resume a crewmate of another Mac, which its task's record names", async () => {
    const { back, open } = await ofCrewmate({}, null);
    expect(await open()).toEqual({ status: "unavailable", reason: expect.stringContaining("does not know which agent") });
    expect(back).toEqual([]);
  });

  it("goes by the tab while no session is known", async () => {
    const given = await service();
    given.fake.updateAgentTab("tab-1", { sessionId: null });
    expect(await open(given, { sessionId: null })).toEqual({ reach: { possible: true }, answer: { status: "opened", tabId: "tab-1" } });
  });

  it.each([
    ["the tab is closed and no session known", { sessionId: null }, "does not know its session"],
    ["the card is from another Mac", null, "does not know which agent"],
    ["the agent ran outside the workspace", { cwd: "/private/tmp/x" }, "outside the workspace"],
  ])("says why it cannot when %s", async (_when, agent, reason) => {
    const given = await service();
    given.fake.closeAgentTab("tab-1");
    const { reach, answer } = await open(given, agent);
    expect(reach).toEqual({ possible: false, reason: expect.stringContaining(reason) });
    expect(answer).toEqual({ status: "unavailable", reason: expect.stringContaining(reason) });
  });

  it("says when Pomade does not find the session, and when there is no card", async () => {
    const given = await service();
    given.fake.closeAgentTab("tab-1");
    expect((await open(given, { sessionId: "s-gone" })).answer).toEqual({ status: "unavailable", reason: expect.stringContaining("could not resume the agent's session") });
    expect(await given.call("cards.openAgent", { cardId: "card-none" })).toEqual({ status: "unavailable", reason: "There is no such card." });
  });

  it("does not keep a card from being read when Pomade cannot list its tabs", async () => {
    const given = await service(silent);
    given.store.files.put(savedCard("flour"));
    given.store.index.followAll();
    expect(await given.call("cards.read", { cardId: savedCard("flour").card.id })).toMatchObject({ status: "ok", openAgent: { possible: false } });
  });
});
