import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";

import type { EngineState } from "../../engine/api.ts";
import type { EngineRequest } from "../../engine/contract.ts";
import { STARTED_NEWS } from "../engine/engines.ts";
import { tempFolder } from "../tasks.fixture.ts";
import { workspaceMate } from "./mate.ts";
import type { Router } from "./router.ts";
import type { GroupName } from "./shapes.ts";

const [SHOP, QUIZ, MONEY] = [{ id: "g-shop", name: "Shop" }, { id: "g-quiz", name: "QuizLab" }, { id: "g-money", name: "Money" }] as const;
const all = [SHOP, QUIZ, MONEY];

/** The First Mate over three groups' engines. `start` is a new process on the same files. */
function world() {
  const workspace = tempFolder();
  const had = new Map<string, Map<string, string>>(all.map(({ id }) => [id, new Map()]));
  const at = { isOn: true, isUp: true, isStuck: false, to: SHOP as GroupName, next: QUIZ as GroupName | undefined, runs: 0, tried: [] as string[][], sorts: Promise.resolve() as Promise<void> };
  const router: Router = {
    sort: async ({ message }) => {
      at.runs += 1;
      await at.sorts;
      return { ok: true, sorted: { requests: [{ words: message, goes: { to: at.to, by: "first-mate" } }], answers: [], costUsd: 0 } };
    },
    again: ({ tried }) => {
      at.runs += 1;
      at.tried.push(tried.map(({ name, said }) => `${name}: ${said}`));
      return Promise.resolve({ ok: true, likely: [], why: "It could be any.", costUsd: 0, ...(at.next ? { to: at.next } : {}) });
    },
  };
  const start = (isOn = true) => {
    at.isOn = isOn;
    const mate = workspaceMate({
      workspace,
      isOn: () => at.isOn,
      router,
      answerer: { answer: () => Promise.reject(new Error("nobody asked it")) },
      groups: () => Promise.resolve({ groups: [], ungrouped: [] }),
      knows: () => Promise.resolve({ groups: [], ungrouped: [] }),
      waiting: () => new Set(),
      states: () => all.map(({ id: groupId, name }) => (at.isUp ? { groupId, name, status: "running", waiting: [] } : { groupId, name, status: "starting" }) as unknown as EngineState),
      engineOf: (groupId) => {
        const asks = had.get(groupId);
        if (!at.isUp || !asks) return undefined;
        const request = (id: string): EngineRequest | undefined => (asks.has(id) ? { state: "waiting", cards: [], tasks: [] } : undefined);
        return { engine: { ask: () => Promise.resolve(null), sessions: { mate: { take: ({ id, text }) => Promise.resolve(void asks.set(id, text)), request, present: () => "s", callBack: (id) => (asks.delete(id), at.isStuck ? new Promise(() => {}) : Promise.resolve("cancelled" as const)), calledBack: () => [], stopWork: () => Promise.resolve() } } } };
      },
      changed: () => {},
      say: () => {},
    });
    onTestFinished(mate.stop);
    return mate;
  };
  const idIn = (group: GroupName): string => [...(had.get(group.id)?.keys() ?? [])].at(-1) ?? "";
  return { workspace, at, had, start, idIn };
}
type Mate = ReturnType<ReturnType<typeof world>["start"]>;
const lineOf = (mate: Mate) => mate.kept.request(mate.kept.lists().requests[0]?.id ?? "");

it("takes a request from group to group with the reasons, and asks the Owner after two", async () => {
  const { at, had, start, idIn } = world();
  const mate = start();
  mate.send("Fix the price");
  await vi.waitFor(() => expect(lineOf(mate)).toMatchObject({ state: "on-its-way", to: SHOP }));
  const first = idIn(SHOP);
  await vi.waitFor(() => expect(mate.passedOf(SHOP.id).state(first)).toBe("open"));
  expect(mate.openIn(SHOP.id)).toEqual([first]);
  expect(mate.openIn(QUIZ.id)).toEqual([]);
  // Its own, and no other group's.
  expect(mate.passedOf(QUIZ.id).state(first)).toBeUndefined();
  mate.passedOf(SHOP.id).sendBack(first, "We sell nothing.");
  expect(mate.passedOf(SHOP.id).state(first)).toBe("back");
  expect(mate.openIn(SHOP.id)).toEqual([]);
  await vi.waitFor(() => expect(lineOf(mate)).toMatchObject({ state: "on-its-way", to: QUIZ, way: [{ name: "Shop", said: "We sell nothing." }, {}] }));
  await vi.waitFor(() => expect(had.get(QUIZ.id)?.size).toBe(1));
  mate.passedOf(QUIZ.id).sendBack(idIn(QUIZ), "Not a quiz.");
  await vi.waitFor(() => expect(lineOf(mate)).toMatchObject({ state: "needs-you", asks: { why: "Shop and QuizLab sent it back." } }));
  expect(at.tried).toEqual([["Shop: We sell nothing."]]);
  void mate.pick(lineOf(mate)?.id ?? "", MONEY);
  await vi.waitFor(() => expect([...(had.get(MONEY.id)?.values() ?? [])]).toEqual(["Fix the price"]));
});

it("asks the Owner when it is not sure of the next group", async () => {
  const { at, start, idIn } = world();
  at.next = undefined;
  const mate = start();
  mate.send("Fix the price");
  await vi.waitFor(() => expect(idIn(SHOP)).not.toBe(""));
  mate.passedOf(SHOP.id).sendBack(idIn(SHOP), "We sell nothing.");
  await vi.waitFor(() => expect(lineOf(mate)).toMatchObject({ state: "needs-you", asks: { why: "It could be any." } }));
});

it("sends what waited for an engine once it has started", async () => {
  const { at, had, start } = world();
  at.isUp = false;
  const mate = start();
  mate.send("Fix the price");
  await vi.waitFor(() => expect(lineOf(mate)).toMatchObject({ state: "on-its-way", waits: "The sessions of Shop are starting." }));
  at.isUp = true;
  mate.heard(SHOP.id, STARTED_NEWS);
  await vi.waitFor(() => expect(had.get(SHOP.id)?.size).toBe(1));
  await vi.waitFor(() => expect(lineOf(mate)?.waits).toBeUndefined());
});

it("switched off takes nothing, asks no model, tells no group of it and writes no file", async () => {
  const { workspace, at, start } = world();
  const mate = start(false);
  expect(mate.send("Fix the price")).toEqual({ status: "refused", reason: "The First Mate is switched off." });
  const off = { status: "refused", reason: "The First Mate is switched off." };
  expect([mate.draft("c"), mate.dropDraft("c"), mate.sendDraft("c", "d", "Fix it", SHOP), await mate.switchTo("c", "request")]).toEqual([off, off, off, off]);
  mate.look();
  mate.groupsAre(all);
  mate.heard(SHOP.id, STARTED_NEWS);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect([mate.kept.lists(), mate.hindrance(), mate.passedOf(SHOP.id).isServed?.(), mate.openIn(SHOP.id), mate.besideIn(SHOP.id), at.runs]).toEqual([{ sorting: [], requests: [], conversations: [] }, undefined, false, [], "", 0]);
  expect(existsSync(join(workspace, "Apps"))).toBe(false);
  expect(readdirSync(workspace)).toEqual([]);
});

it("switched off, what a group has already can still come back, and no model is asked where to", async () => {
  const { at, start, idIn } = world();
  const on = start();
  on.send("Fix the price");
  await vi.waitFor(() => expect(on.openIn(SHOP.id)).toEqual([idIn(SHOP)]));
  on.stop();
  const runs = at.runs;
  const mate = start(false);
  expect(mate.passedOf(SHOP.id).isServed?.()).toBe(true);
  mate.passedOf(SHOP.id).sendBack(idIn(SHOP), "We sell nothing.");
  expect(mate.passedOf(SHOP.id).isServed?.()).toBe(false);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(at.runs).toBe(runs);
});

it("switched off in the middle of a run, lets it end, begins no other, and goes on with all that waits once it is on", async () => {
  const { at, had, start } = world();
  const mate = start(false);
  expect(mate.passedOf(SHOP.id).isServed?.()).toBe(false);
  at.isOn = true;
  mate.turned();
  expect(mate.passedOf(SHOP.id).isServed?.()).toBe(true);
  let release = (): void => {};
  at.sorts = new Promise((resolve) => (release = resolve));
  expect(mate.send("Fix the price")).toMatchObject({ status: "done" });
  expect(mate.send("Fix the tax")).toMatchObject({ status: "done" });
  await vi.waitFor(() => expect(at.runs).toBe(1));
  at.isOn = false;
  mate.turned();
  expect(mate.send("Fix the door")).toEqual({ status: "refused", reason: "The First Mate is switched off." });
  release();
  await vi.waitFor(() => expect([...(had.get(SHOP.id)?.values() ?? [])]).toEqual(["Fix the price"]));
  await vi.waitFor(() => expect(mate.kept.lists().sorting).toMatchObject([{ text: "Fix the tax", stage: "waits", why: "The First Mate is switched off." }]));
  expect([at.runs, mate.hindrance()]).toEqual([1, undefined]);
  at.isOn = true;
  mate.turned();
  expect(mate.hindrance()).toBeUndefined();
  await vi.waitFor(() => expect([...(had.get(SHOP.id)?.values() ?? [])]).toEqual(["Fix the price", "Fix the tax"]));
  expect(at.runs).toBe(2);
});

it("tells the group's engine from the press on that a request is called back, also when it ends with the First Mate switched off", async () => {
  const { at, start, idIn } = world();
  const on = start();
  on.send("Fix the price");
  await vi.waitFor(() => expect(on.openIn(SHOP.id)).toEqual([idIn(SHOP)]));
  await vi.waitFor(() => expect(on.passedOf(SHOP.id).state(idIn(SHOP))).toBe("open"));
  const [askId, request] = [idIn(SHOP), lineOf(on)?.id ?? ""];
  at.isStuck = true;
  void on.callBack(request);
  expect(on.passedOf(SHOP.id).state(askId)).toBe("called-back");
  expect(on.openIn(SHOP.id)).toEqual([]);
  on.stop();
  at.isStuck = false;
  const off = start(false);
  expect(off.passedOf(SHOP.id).state(askId)).toBe("called-back");
  expect(await off.pick(request, QUIZ)).toEqual({ status: "refused", reason: "The First Mate is switched off." });
  off.look();
  await vi.waitFor(() => expect(off.passedOf(SHOP.id).isServed?.()).toBe(false));
});

it("calls a request back while the First Mate is switched off", async () => {
  const { at, had, start, idIn } = world();
  const mate = start();
  mate.send("Fix the price");
  await vi.waitFor(() => expect(mate.passedOf(SHOP.id).state(idIn(SHOP))).toBe("open"));
  const request = lineOf(mate)?.id ?? "";
  at.isOn = false;
  mate.turned();
  expect(await mate.callBack(request)).toEqual({ status: "called-back", left: [] });
  expect([...(had.get(SHOP.id)?.values() ?? [])]).toEqual([]);
});
