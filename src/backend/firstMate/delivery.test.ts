import { expect, it, vi } from "vitest";

import type { EngineState } from "../../engine/api.ts";
import type { EngineRequest } from "../../engine/contract.ts";
import { deliveryTo } from "./delivery.ts";

const SHOP = { id: "g-shop", name: "Shop" };
const message = { askId: "a-1", group: SHOP, text: "Fix the price", files: () => ({ files: { files: [{ name: "a.md", text: "3" }] } }), isLeft: false };
const running = (...lanes: string[]): EngineState => ({ groupId: SHOP.id, name: SHOP.name, status: "running", waiting: lanes.map((lane) => ({ lane, crashed: false })) }) as unknown as EngineState;

function world(state: EngineState | undefined, { isNew = false } = {}) {
  const had = new Map<string, EngineRequest>();
  const take = vi.fn(({ id }: { id: string }) => {
    had.set(id, { state: "waiting", cards: [], tasks: [] });
    return Promise.resolve();
  });
  const at = { state };
  const mate = { take, request: (id: string) => had.get(id), present: () => (isNew ? undefined : "session-1"), callBack: () => Promise.resolve("cancelled" as const), calledBack: () => [], stopWork: () => Promise.resolve() };
  const delivery = deliveryTo({ states: () => (at.state ? [at.state] : []), engineOf: () => (at.state?.status === "running" ? { engine: { ask: () => Promise.resolve({ outcomeSummary: "Done well." }), sessions: { mate } } } : undefined) });
  return { at, take, had, delivery };
}

it("hands a message to the group's engine once, whatever holds its leader", async () => {
  const { delivery, take } = world(running("firstmate"));
  expect(await delivery.handOver(message)).toBe("there");
  expect(await delivery.handOver(message)).toBe("there");
  expect(await delivery.handOver({ ...message, isLeft: true })).toBe("there");
  expect(take.mock.calls).toEqual([[{ id: "a-1", text: "Fix the price", files: [{ name: "a.md", text: "3" }] }]]);
});

it("reads the files of a message only when it is to go, and takes nothing without them", async () => {
  const { at, delivery, take, had } = world(undefined);
  const gone = [{ id: "f", name: "a.md", kind: "text" as const, size: 1 }];
  const files = vi.fn(() => ({ gone }));
  await delivery.handOver({ ...message, files });
  expect(files).not.toHaveBeenCalled();
  at.state = running();
  expect(await delivery.handOver({ ...message, files })).toEqual({ gone });
  expect(take).not.toHaveBeenCalled();
  // The engine has it from before a stop.
  had.set("a-1", { state: "waiting", cards: [], tasks: [] });
  expect(await delivery.handOver({ ...message, files })).toBe("there");
});

it("says why one is not there yet, and what of it is known meanwhile", async () => {
  const { at, delivery, take } = world(undefined);
  expect(await delivery.handOver(message)).toEqual({ waits: "The sessions of Shop are starting." });
  at.state = { groupId: SHOP.id, name: SHOP.name, status: "starting" };
  expect(await delivery.handOver(message)).toEqual({ waits: "The sessions of Shop are starting." });
  at.state = { groupId: SHOP.id, name: SHOP.name, status: "failed", reason: "No room." };
  expect(await delivery.handOver(message)).toEqual({ waits: "The sessions of Shop did not start: No room." });
  expect(delivery.became("a-1", SHOP.id)).toBeUndefined();
  expect(await delivery.outcomeOf("t-1", SHOP.id)).toBeUndefined();
  at.state = running();
  expect(delivery.became("a-1", SHOP.id)).toBe("gone");
  expect(await delivery.outcomeOf("t-1", SHOP.id)).toBe("Done well.");
  expect(take).not.toHaveBeenCalled();
  expect(await delivery.handOver(message)).toBe("there");
  expect(delivery.became("a-1", SHOP.id)).toEqual({ state: "waiting", cards: [], tasks: [] });
});

it("keeps one that a restart left over until its leader goes on, but not from a leader that has begun nothing", async () => {
  const left = { ...message, isLeft: true };
  const { at, delivery, take } = world(running("firstmate", "t-1"));
  expect(await delivery.handOver(left)).toEqual({ waits: "The Group Leader of Shop waits for your Continue." });
  expect(take).not.toHaveBeenCalled();
  at.state = running("t-1");
  expect(await delivery.handOver(left)).toBe("there");
  expect(await world(running("firstmate"), { isNew: true }).delivery.handOver(left)).toBe("there");
});
