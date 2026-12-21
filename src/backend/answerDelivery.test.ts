// An answer on its way to its agent: kept until sent, sent once, tried again when it can be.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { FakeHost } from "pomade-kit/fake-host";
import { type HostClient, HostError } from "pomade-kit/sdk";
import { expect, it, onTestFinished, vi } from "vitest";

import { type AnswerDelivery, answerDelivery, type AnswerDeliveryOptions, answerTextProblem } from "./answerDelivery.ts";
import type { WantedAgent } from "./cardAgents.ts";
import { NOW, QUIZLAB, testPomade, testStore } from "./cards.fixture.ts";

const FLOUR = { owner: QUIZLAB, cardId: "card-shelf-flour" };
const SUGAR = { owner: QUIZLAB, cardId: "card-shelf-sugar" };
const SESSION: WantedAgent = { tabId: "tab-1", sessionId: "s-1" };

type World = { fake: FakeHost; host: HostClient; state: string; told: string[]; start: (over?: Partial<AnswerDeliveryOptions>) => AnswerDelivery };

async function world(): Promise<World> {
  const { tmp } = testStore();
  const { fake, host } = await testPomade();
  const state = join(tmp, "state");
  mkdirSync(state, { recursive: true });
  const told: string[] = [];
  const start: World["start"] = (over = {}) => {
    const delivery = answerDelivery({
      state,
      agentOf: () => SESSION,
      agentTabs: () => host.agentTabs,
      changed: ({ cardId }) => told.push(cardId),
      say: () => {},
      now: () => NOW,
      retryMs: 60_000,
      ...over,
    });
    onTestFinished(() => delivery.stop());
    return delivery;
  };
  const sub = { current: undefined as AnswerDelivery | undefined };
  await host.events.subscribe("agentTab.changed", ({ tab }) => sub.current?.tabChanged(tab));
  return { fake, host, state, told, start: (over) => (sub.current = start(over)) };
}
const waits = (delivery: AnswerDelivery, why: string): Promise<void> =>
  vi.waitFor(() => expect(delivery.of(FLOUR)).toEqual({ status: "waiting", why, reason: expect.stringMatching(/\.$/) }));
const arrives = (delivery: AnswerDelivery): Promise<void> => vi.waitFor(() => expect(delivery.of(FLOUR)).toEqual({ status: "delivered", at: NOW }));

it("sends an answer once to the tab its session is in, and tells the card changed", async () => {
  const { fake, host, told, start } = await world();
  fake.updateAgentTab("tab-1", { sessionId: "s-2" });
  const { tabId } = await host.agentTabs.resume({ agentId: "claude", sessionId: "s-1", projectId: "quizlab", background: true });
  const delivery = start();
  expect(delivery.of(FLOUR)).toBeNull();
  delivery.deliverAnswer(FLOUR, "The captain chose Buy flour.");
  expect(delivery.of(FLOUR)).toMatchObject({ status: "waiting", why: "sending" });
  await arrives(delivery);
  delivery.tryAll();
  fake.updateAgentTab(tabId, { state: "working" });
  expect(told).toEqual([FLOUR.cardId]);
  expect(fake.sentAgentTexts).toEqual([{ tabId, text: "The captain chose Buy flour." }]);
  // A new start knows it was delivered and sends nothing.
  const again = start();
  expect(again.of(FLOUR)).toEqual({ status: "delivered", at: NOW });
  again.tryAll();
  expect(fake.sentAgentTexts).toHaveLength(1);
});

it("tries again when the agent's tab changes, and says why it waits until then", async () => {
  const { fake, told, start } = await world();
  fake.updateAgentTab("tab-1", { state: "needs-you" });
  const delivery = start();
  delivery.deliverAnswer(FLOUR, "Yes.");
  await waits(delivery, "needs-you");
  fake.updateAgentTab("tab-1", { state: "exited" });
  await waits(delivery, "exited");
  fake.updateAgentTab("tab-1", { sessionId: null, state: "idle" });
  // The session is in no tab now; the tab it was in may be on another one, so it gets nothing.
  delivery.tryAll();
  await waits(delivery, "closed");
  expect(fake.sentAgentTexts).toEqual([]);
  fake.updateAgentTab("tab-1", { sessionId: "s-1" });
  await arrives(delivery);
  expect(fake.sentAgentTexts).toEqual([{ tabId: "tab-1", text: "Yes." }]);
  expect(told).toEqual(Array(4).fill(FLOUR.cardId));
});

it("tries again on a timer, since no event says a draft is gone", async () => {
  const { fake, start } = await world();
  fake.setAgentDraft("tab-1", true);
  const delivery = start({ retryMs: 20 });
  delivery.deliverAnswer(FLOUR, "Yes.");
  await waits(delivery, "draft");
  fake.setAgentDraft("tab-1", false);
  await arrives(delivery);
  expect(fake.sentAgentTexts).toHaveLength(1);
});

it("goes by the tab, and names no session, while none is known", async () => {
  const { fake, host, start } = await world();
  const sendText = vi.fn(host.agentTabs.sendText);
  const delivery = start({ agentOf: () => ({ tabId: "tab-1", sessionId: null }), agentTabs: () => ({ list: host.agentTabs.list, sendText }) });
  delivery.deliverAnswer(FLOUR, "Yes.");
  await arrives(delivery);
  expect(sendText.mock.calls).toEqual([[{ tabId: "tab-1", text: "Yes." }]]);
  fake.closeAgentTab("tab-1");
  delivery.deliverAnswer(FLOUR, "And now?");
  await waits(delivery, "closed");
});

it.each([
  ["Pomade still restores its tabs", new HostError("not-ready", "restoring"), "not-ready"],
  ["the tab closed on the way", new HostError("not-found", "no tab"), "closed"],
  ["the connection ended", new Error("client is closed"), "no-pomade"],
  ["Pomade refuses the call", new HostError("capability-denied", "no"), "failed"],
])("keeps the answer when %s", async (_when, error, why) => {
  const { fake, host, start } = await world();
  let fails = true;
  const delivery = start({
    retryMs: 50,
    agentTabs: () => ({ list: host.agentTabs.list, sendText: (call) => (fails ? Promise.reject(error) : host.agentTabs.sendText(call)) }),
  });
  delivery.deliverAnswer(FLOUR, "Yes.");
  await waits(delivery, why);
  fails = false;
  await arrives(delivery);
  expect(fake.sentAgentTexts).toHaveLength(1);
});

it("keeps answers on disk while Pomade is away, over a new start, in the order given", async () => {
  const { fake, state, start } = await world();
  const away = start({ agentTabs: () => undefined });
  away.deliverAnswer(FLOUR, "First.");
  away.deliverAnswer(FLOUR, "Second.");
  away.deliverAnswer(SUGAR, "Sugar.");
  await waits(away, "no-pomade");
  away.stop();
  expect(JSON.parse(readFileSync(join(state, "answers/project-quizlab/card-shelf-flour.json"), "utf8"))).toEqual({ waiting: ["First.", "Second."], deliveredAt: null });
  writeFileSync(join(state, "answers/project-quizlab/card-shelf-salt.json"), "{");
  const delivery = start();
  expect(delivery.of(FLOUR)).toMatchObject({ status: "waiting" });
  delivery.tryAll();
  await vi.waitFor(() => expect(fake.sentAgentTexts.map(({ text }) => text).sort()).toEqual(["First.", "Second.", "Sugar."]));
  const texts = fake.sentAgentTexts.map(({ text }) => text);
  expect(texts.indexOf("First.")).toBeLessThan(texts.indexOf("Second."));
});

it("takes only a text Pomade can send", async () => {
  const delivery = (await world()).start();
  for (const text of [" \n", "/clear", "  /clear", "x".repeat(16_385)]) {
    expect(answerTextProblem(text)).toBeDefined();
    expect(() => delivery.deliverAnswer(FLOUR, text)).toThrow("The answer's text");
  }
  expect(answerTextProblem("x".repeat(16_384))).toBeUndefined();
  expect(delivery.of(FLOUR)).toBeNull();
});
