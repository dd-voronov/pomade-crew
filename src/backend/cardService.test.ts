// The backend's API as a caller sees it: who is asked for, what is read, what is told.

import type { AgentTabInfo, JsonValue } from "pomade-kit/protocol";
import { expect, it } from "vitest";

import type { CardsChanged } from "../cards/api.ts";
import { NOW, QUIZLAB, testStore } from "./cards.fixture.ts";
import { cardService } from "./cardService.ts";

const TAB: AgentTabInfo = { tabId: "tab-1", projectId: "quizlab", agentId: "claude", sessionId: "s-1", title: "Count the shelf", titleSource: "default", unnamed: false, cwd: "/Users/me/quizlab", launchedAt: "2027-01-15T08:00:00.000Z", state: "idle" };
const caller = { tabId: "tab-1", projectId: "bakery" };
const params = { title: "Flour is low", body: "<p>One bag left.</p>", id: "flour" };

function service(agentTabs: () => Promise<AgentTabInfo[]> = () => Promise.resolve([TAB])) {
  const store = testStore();
  const told: CardsChanged[] = [];
  const handlers = cardService({ store, agentTabs, changed: (change) => told.push(change), now: () => NOW });
  const call = (method: string, request: JsonValue): Promise<JsonValue> => handlers[method]?.(request) ?? Promise.reject(new Error(method));
  return { store, told, call };
}

it("puts a card in the project its tab is in now, tells it, and reads it back with its thread and agent", async () => {
  const { store, told, call } = service();
  const made = (await call("cards.emit", { caller, params })) as { cardId: string };
  expect(made).toMatchObject({ status: "shown", title: "Flour is low", revision: 1 });
  expect(told).toEqual([{ cards: [{ cardId: made.cardId, owner: QUIZLAB }] }]);
  store.files.addMessage({ owner: QUIZLAB, cardId: made.cardId }, { who: "captain", text: "How many?", at: NOW + 1 });
  expect(await call("cards.read", { cardId: made.cardId, projectId: "quizlab" })).toMatchObject({
    status: "ok",
    saved: { state: "open", card: { title: "Flour is low" } },
    thread: [{ number: 1, who: "captain", text: "How many?", at: NOW + 1 }],
    agent: { tabId: "tab-1", sessionId: "s-1" },
  });
  expect(await call("cards.list", { projectId: "quizlab" })).toMatchObject({ count: 1 });
  expect(await call("cards.list", { projectId: "bakery" })).toMatchObject({ count: 0 });
  expect(await call("cards.search", { words: "flour" })).toMatchObject({ count: 1 });
  expect(await call("cards.read", { cardId: "card-none" })).toEqual({ status: "missing" });
});

it("makes no card when Pomade cannot say whose tab it is", async () => {
  const { store, told, call } = service(() => Promise.reject(new Error("no answer")));
  await expect(call("cards.emit", { caller, params })).rejects.toThrow("no answer");
  expect(store.files.paths()).toEqual([]);
  expect(told).toEqual([]);
});

it("refuses parameters it cannot take", async () => {
  const { call } = service();
  await expect(call("cards.list", { state: "lost" })).rejects.toMatchObject({ code: "invalid-params" });
  await expect(call("cards.list", { projectId: "../up" })).rejects.toMatchObject({ code: "invalid-params" });
  await expect(call("cards.emit", { params })).rejects.toMatchObject({ code: "invalid-params" });
  await expect(call("cards.emit", { caller, params: { title: 3 } })).resolves.toEqual({ status: "invalid", message: "emit_card refused: title must be text" });
});
