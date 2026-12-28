import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it, onTestFinished, vi } from "vitest";

import { APP_ID } from "../../app.ts";
import type { CardList, ReadAnswer } from "../../cards/api.ts";
import type { MateAnswer } from "../../mates/api.ts";
import { gitOf } from "../git.ts";
import { testPomade } from "../cards.fixture.ts";
import { setMacHours } from "../macClock.ts";
import { STARTED_NEWS } from "./engines.ts";
import { AT, FEE, type FakeEngine, fakeEngine, PLAN, SHIPPING, SIGNED_IN } from "./engineCards.fixture.ts";
import { crewScreens } from "./screens.ts";
import { mateStates } from "../mates/mateState.ts";
import { terminalsCrew } from "./terminalsCrew.ts";
import { sessionFiles } from "./sessionFiles.ts";

async function crew(before: (engine: FakeEngine) => void = () => {}, endedAt = () => 0) {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "crew-screens-")));
  const { host } = await testPomade();
  const engine = fakeEngine();
  before(engine);
  const tryAgain = vi.fn(() => {
    engine.account = SIGNED_IN;
    screens.accountChanged();
  });
  const state = join(tmp, "app-state", APP_ID);
  mkdirSync(state, { recursive: true });
  const { id } = engine.running.group;
  const screens = crewScreens({ workspace: tmp, state, git: gitOf(), host: () => host, running: () => [engine.running], terminals: terminalsCrew({ workspace: tmp, mates: mateStates(state, () => {}) }), endedAt, files: sessionFiles(), account: { read: () => Promise.resolve(engine.account), tryAgain }, say: () => {} });
  onTestFinished(() => {
    screens.stop();
    host.close();
    rmSync(tmp, { recursive: true, force: true });
  });
  const counts = vi.spyOn(host.groupRow, "setCount").mockResolvedValue(undefined as never);
  const ask = async <T>(method: string, params: object = {}): Promise<T> => (await screens.handlers[method]?.(params as never, { from: APP_ID } as never)) as T;
  screens.heard(id, STARTED_NEWS, undefined);
  screens.started();
  return { engine, screens, tryAgain, counts, ask, list: (params: object) => ask<CardList>("cards.list", params) };
}

it("counts the engine's cards on the group's row", async () => {
  const { engine, screens, counts } = await crew((given) => (given.open = [FEE, PLAN]));
  await vi.waitFor(() => expect(counts).toHaveBeenLastCalledWith({ groupId: "g-shop", count: 2 }));
  engine.open = [PLAN];
  screens.heard("g-shop", "inf:cards", null);
  await vi.waitFor(() => expect(counts).toHaveBeenLastCalledWith({ groupId: "g-shop", count: 1 }));
});

it("a signed-out Claude is a card in every list, first, until it is signed in", async () => {
  const { engine, screens, ask, list, counts } = await crew((given) => {
    given.open = [FEE];
    given.board = [SHIPPING];
  });
  engine.account = { ...SIGNED_IN, login: { status: "signed-out" } };
  screens.accountChanged();
  await vi.waitFor(async () => expect((await list({ projectId: "p-shop" })).cards.map(({ cardId }) => cardId)).toEqual(["card-crew-signed-out", FEE.id]));
  expect((await list({ groupId: "g-shop" })).cards[0]).toMatchObject({ owner: { kind: "group", id: "g-shop" }, own: { byCrew: true, order: 0 } });
  await vi.waitFor(() => expect(counts).toHaveBeenLastCalledWith({ groupId: "g-shop", count: 2 }));
  const read = await ask<Extract<ReadAnswer, { status: "ok" }>>("cards.read", { projectId: "p-shop", cardId: "card-crew-signed-out" });
  expect(read.saved.card.body).toContain("The Group Leader and 1 crewmate stopped.");
  expect(read.own).toMatchObject({ replies: false, lane: null });
  expect(await ask("cards.answer", { projectId: "p-shop", cardId: "card-crew-signed-out", revision: 1, button: "sign-in" })).toMatchObject({ status: "answered", opens: "settings" });
  expect(await ask<MateAnswer>("mates.read", { groupId: "g-shop" })).toMatchObject({ doing: "signed out" });
  engine.account = SIGNED_IN;
  screens.accountChanged();
  await vi.waitFor(async () => expect((await list({ projectId: "p-shop" })).cards).toHaveLength(1));
  expect(await ask("cards.read", { projectId: "p-shop", cardId: "card-crew-signed-out" })).toEqual({ status: "missing", over: true });
});

it("a used-up allowance waits for its reset or a second look; one model's own limit is no card", async () => {
  setMacHours("h12");
  const { engine, screens, ask, list, tryAgain } = await crew();
  const until = new Date();
  until.setHours(23, 59, 0, 0);
  const limit = { kind: "reading", about: "five_hour", refused: true, resetsAt: until.getTime() } as const;
  engine.account = { ...SIGNED_IN, limits: [{ ...limit, about: "opus" }] };
  screens.accountChanged();
  await expect(list({ groupId: "g-shop" })).resolves.toMatchObject({ cards: [] });
  engine.account = { ...SIGNED_IN, limits: [limit] };
  screens.accountChanged();
  await vi.waitFor(async () => expect((await list({ groupId: "g-shop" })).cards[0]).toMatchObject({ title: "The allowance is used up until 11:59\u00a0PM" }));
  expect(await ask<MateAnswer>("mates.read", { groupId: "g-shop" })).toMatchObject({ doing: "waits until 11:59\u00a0PM" });
  await ask("cards.answer", { projectId: "group:g-shop", cardId: "card-crew-used-up", revision: 1, button: "again" });
  expect(tryAgain).toHaveBeenCalledOnce();
  await vi.waitFor(async () => expect((await list({ groupId: "g-shop" })).cards).toEqual([]));
});

it("tells what the Group Leader does and the last exchange, and sends it the Owner's words", async () => {
  const { engine, ask } = await crew();
  const read = () => ask<MateAnswer>("mates.read", { groupId: "g-shop" });
  engine.answers["inf:conversation:last-turn"] = () => null;
  expect(await read()).toEqual({ doing: "starts with your first message", own: true, exchange: [] });
  engine.answers["inf:conversation:last-turn"] = () => ({ you: "Codes first.", reply: null, sentAt: AT, previous: { you: "Hello", reply: { text: "Hi." } } });
  engine.board = [SHIPPING];
  expect(await read()).toEqual({ doing: "watching the crew", own: true, exchange: [{ who: "you", text: "Hello" }, { who: "mate", text: "Hi." }, { who: "you", text: "Codes first." }] });
  engine.waiting = [{ lane: "firstmate", crashed: false }];
  expect(await read()).toMatchObject({ cutOff: true, doing: "cut off when Pomade quit" });
  expect(await ask("mates.send", { groupId: "g-shop", text: " Go on. " })).toEqual({ status: "done" });
  expect(engine.asked.at(-1)).toEqual(["inf:converse", "Go on."]);
  engine.answers["inf:converse"] = () => {
    throw new Error("No room.");
  };
  expect(await ask("mates.send", { groupId: "g-shop", text: "Again" })).toEqual({ status: "refused", reason: "No room." });
});

it("shows the Owner's answer on a card and what the Group Leader said to it, in the order they came", async () => {
  let endedAt = 0;
  const { engine, ask } = await crew(undefined, () => endedAt);
  const { sessions } = engine.running.engine;
  const shown = async (answered: object | undefined, turn: object): Promise<string[]> => {
    engine.answers["inf:conversation:last-turn"] = () => ({ ...turn, previous: null });
    Object.assign(engine.running.engine, { sessions: { ...sessions, mate: { ...sessions.mate, answered: () => answered } } });
    return (await ask<MateAnswer>("mates.read", { groupId: "g-shop" })).exchange.map(({ who, text }) => `${who}: ${text}`);
  };
  const SAVED = { at: AT, you: "Save all three", text: "Saved all three." };
  const HELLO = { you: "What is saved?", reply: { text: "None yet." }, sentAt: AT - 1 };
  const LATER = { you: "And now?", reply: null, sentAt: AT + 1 };
  expect(await shown(undefined, HELLO)).toEqual(["you: What is saved?", "mate: None yet."]);
  expect(await shown(SAVED, HELLO)).toEqual(["you: What is saved?", "mate: None yet.", "you: Save all three", "mate: Saved all three."]);
  expect(await shown(SAVED, LATER)).toEqual(["you: Save all three", "mate: Saved all three.", "you: And now?"]);
  // A message sent before the answer's words came had its reply first: the engine keeps an answer only while nothing later was said.
  expect(await shown(SAVED, { ...LATER, reply: { text: "On it." } })).toEqual(["you: And now?", "mate: On it.", "you: Save all three", "mate: Saved all three."]);
  endedAt = AT + 1;
  expect(await shown(SAVED, HELLO)).toEqual([]);
});

it("shows each message that waits once, after what was said", async () => {
  const { engine, ask } = await crew();
  engine.answers["inf:conversation:last-turn"] = () => ({ askId: "a-2", you: "Codes first.", reply: null, sentAt: AT, previous: { askId: "a-1", you: "Hello", reply: null } });
  const { sessions } = engine.running.engine;
  Object.assign(engine.running.engine, { sessions: { ...sessions, mate: { ...sessions.mate, waiting: () => [{ id: "a-2", at: AT, text: "Codes first.", cancels: true }, { id: "a-3", at: AT, text: "On the card", cancels: false }] } } });
  expect((await ask<MateAnswer>("mates.read", { groupId: "g-shop" })).exchange).toEqual([{ who: "you", text: "Hello" }, { who: "you", text: "Codes first.", queued: true, cancel: "a-2" }, { who: "you", text: "On the card", queued: true }]);
});

it("refuses what only a Group Leader in a terminal asks", async () => {
  const { ask } = await crew();
  const caller = { projectId: "quizlab", tabId: "tab-1", sessionId: "s-1", cwd: "/Users/me/ws" };
  for (const [method, params] of [["directions.change", { op: "add", scope: "group", text: "Ask first." }], ["directions.read", {}], ["projects.prepare", {}]] as const) expect(await ask(method, { caller, params })).toMatchObject({ status: "refused" });
});
