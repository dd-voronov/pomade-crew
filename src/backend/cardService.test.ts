// The backend's API as a caller sees it: who is asked for, what is read, what is told, and where "Open
// agent" goes.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { FakeHost } from "pomade-kit/fake-host";
import type { JsonValue } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";
import { describe, expect, it } from "vitest";

import type { CardsChanged } from "../cards/api.ts";
import { AGENT, NOW, png, QUIZLAB, savedCard, testPomade, testStore, type TestStore, WORKSPACE } from "./cards.fixture.ts";
import { type AgentTabsCalls, cardService } from "./cardService.ts";

const caller = { tabId: "tab-1", projectId: "bakery" };
const params = { title: "Flour is low", body: "<p>One bag left.</p>", id: "flour" };

type Service = { store: TestStore; told: CardsChanged[]; fake: FakeHost; host: HostClient; call: (method: string, request: JsonValue) => Promise<JsonValue> };

async function service(agentTabs?: AgentTabsCalls): Promise<Service> {
  const store = testStore();
  const told: CardsChanged[] = [];
  const { fake, host } = await testPomade();
  const handlers = cardService({
    store,
    workspace: WORKSPACE,
    agentTabs: () => agentTabs ?? host.agentTabs,
    deliveryOf: () => null,
    changed: (change) => told.push(change),
    now: () => NOW,
  });
  const call = (method: string, request: JsonValue): Promise<JsonValue> => handlers[method]?.(request) ?? Promise.reject(new Error(method));
  return { store, told, fake, host, call };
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
  expect(name).toMatch(/^[0-9a-f]{32}\.png$/);
  expect(pictures).toEqual([{ src: picture?.src, path: `Apps/pomade-crew/cards/project-quizlab/${cardId}/${name}`, alt: "The shelf", width: 640, height: 400 }]);
  expect(await call("cards.picture", { cardId, src: picture?.src ?? "" })).toEqual({ status: "ok", type: "image/png", base64: png(640, 400).toString("base64") });
  for (const src of ["shots/shelf.png", "crew-picture:../card.png", `crew-picture:${"0".repeat(32)}.png`]) {
    expect(await call("cards.picture", { cardId, src })).toEqual({ status: "missing" });
  }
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
