import { CardStore } from "@core/storage/cardStore";
import { openInMemoryDatabase } from "@core/storage/db";
import { InboxStore } from "@core/storage/inboxStore";
import type { TaskRecord } from "@core/storage/taskRecords";
import type { Card } from "@shared/cards";
import { describe, expect, it } from "vitest";
import { closedCards } from "./closedCards";

const card = (id: string, more: Partial<Card> = {}): Card => ({
  id,
  taskId: "t1",
  author: "crewmate",
  priority: 30,
  title: "Which shipping fee?",
  meta: "SHOP-9",
  body: "<p>Two ways.</p>",
  actions: [{ id: "flat", label: "Flat rate", variant: "primary" }],
  status: "ready",
  createdAt: 1000,
  ...more,
});
const MERGE = [
  { id: "merge", label: "Merge", variant: "primary", effect: { kind: "merge", after: "close" } },
] as unknown as Card["actions"];

function given(tasks: Record<string, unknown> = {}) {
  const db = openInMemoryDatabase();
  return {
    store: new CardStore(db),
    inbox: new InboxStore(db),
    closed: closedCards(
      db,
      (id) => tasks[id] as TaskRecord | undefined,
      ({ taskId }) => (taskId === "t1" ? { at: 900, text: "Count the shipping" } : undefined),
      (taskId) => taskId === "of-a-crew",
    ),
  };
}

describe("the cards that are off the stage", () => {
  it("lists the closed ones alone, and gives each whole with how it ended", () => {
    const { store, closed } = given();
    store.upsert(card("card-t1-open"));
    store.upsert(card("card-t1-fee"));
    store.resolve("card-t1-fee", "flat");
    expect(closed.closed(10)).toEqual([
      { id: "card-t1-fee", at: expect.any(Number) as number, unheard: false },
    ]);
    expect(closed.whole("card-t1-fee")).toMatchObject({
      card: {
        title: "Which shipping fee?",
        createdAt: 1000,
        asked: { at: 900, text: "Count the shipping" },
      },
      past: { ending: { how: "chose", label: "Flat rate" } },
    });
    expect(closed.whole("card-t1-open")).toBeUndefined();
    expect(closed.closed(0)).toEqual([]);
  });

  it("leaves out what a team lead settled by itself, and still gives as many as asked for", () => {
    const { store, closed } = given();
    for (const [id, taskId] of [
      ["card-1", "t1"],
      ["card-2", "of-a-crew"],
      ["card-3", "of-a-crew"],
    ] as const) {
      store.upsert(card(id, { taskId, lifecycleId: `showing-${id}` }));
      store.resolve(id, "flat");
    }
    expect(closed.closed(1).map(({ id }) => id)).toEqual(["card-1"]);
  });

  it("tells an answer that its crewmate, or the first mate, has not read yet", () => {
    const { store, inbox, closed } = given();
    for (const [id, lane] of [
      ["card-t1-fee", "t1"],
      ["card-fm-plan", "firstmate"],
    ] as const) {
      store.upsert(card(id));
      store.resolve(id, "flat");
      expect(closed.closed(10).find((each) => each.id === id)?.unheard).toBe(false);
      inbox.enqueue(
        lane,
        { facts: { kind: "card-choice", card: { id } } } as never,
        undefined,
        "captain" as never,
      );
      expect(closed.closed(10).find((each) => each.id === id)?.unheard).toBe(true);
    }
  });

  it("tells a request that closed as its page was given back", () => {
    const { store, closed } = given();
    store.upsert(card("card-t1-sign-in"));
    store.resolve("card-t1-sign-in", "browser-returned");
    expect(closed.closed(10)[0]?.pageReturned).toBe(true);
    store.upsert(card("card-t1-fee"));
    store.resolve("card-t1-fee", "browser-gone");
    expect(closed.closed(10).find(({ id }) => id === "card-t1-fee")).not.toHaveProperty(
      "pageReturned",
    );
  });

  it("tells the task of a card, also a closed one", () => {
    const task = { key: "SHOP-9", title: "Shipping", repoId: "r1", status: "done", activity: null };
    const { closed } = given({ t1: task, t2: { ...task, status: "active", activity: "running" } });
    const told = { key: "SHOP-9", title: "Shipping", project: "r1" };
    expect(closed.taskOf("t1")).toEqual({ ...told, closed: true, works: false });
    expect(closed.taskOf("t2")).toEqual({ ...told, closed: false, works: true });
    expect(closed.taskOf("t3")).toBeUndefined();
  });

  it("tells what a merge waits for, and then its commit", () => {
    const task = {
      delivery: {
        mergeAuthorization: {
          status: "standing",
          card: { id: "card-t1-merge" },
          waiting: { on: "checks" },
        },
        checks: {
          items: [
            { name: "lint", state: "success" },
            { name: "screen tests", state: "pending" },
          ],
        },
      } as Record<string, unknown>,
      pendingSettle: null as unknown,
    };
    const { store, closed } = given({ t1: task });
    store.upsert(card("card-t1-merge", { actions: MERGE }));
    store.resolve("card-t1-merge", "merge");
    const merge = () => closed.closed(10)[0]?.merge;
    expect(merge()).toEqual({ is: "waiting", on: "checks", checks: ["screen tests"] });
    task.delivery = {};
    task.pendingSettle = { mode: "land" };
    expect(merge()).toEqual({ is: "waiting", on: "turn", checks: [] });
    task.pendingSettle = null;
    task.delivery = { mergedSha: "abc" };
    expect(merge()).toEqual({ is: "merged", sha: "abc" });
    store.upsert(card("card-t1-later", { createdAt: 2000 }));
    expect(merge()).toBeUndefined();
  });
});
