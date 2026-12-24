import type { Card } from "@shared/cards";
import { expect, it } from "vitest";
import { freshDatabase } from "../../../tests/helpers/database";
import { InboxStore } from "../storage/inboxStore";
import { TaskService } from "../tasks/taskService";
import { askedAgain, noticeAskIds } from "./answerDelivery";
import { AnswerDeliveryCheck } from "./answerDeliveryCheck";
import { askEndingOf } from "./askEnding";

/** The check over a stack of cards that outlives it, as the saved cards do; `cut` ends the app in that write. */
function fixture() {
  const db = freshDatabase();
  let at = 1_000;
  const tasks = new TaskService({ db, strict: true, now: () => at });
  const inbox = new InboxStore(db);
  const up = new Map<string, Card>();
  const down: string[] = [];
  let cut: "before-card" | "after-card" | undefined;
  let check: AnswerDeliveryCheck;
  const boot = () => {
    check = new AnswerDeliveryCheck({
      tasks,
      inbox,
      now: () => at,
      raiseNotice: (card) => {
        if (cut === "before-card") throw new Error("the app ended");
        const createdAt = up.get(card.id)?.createdAt ?? at;
        up.set(card.id, { ...card, author: "host", priority: 1, status: "ready", createdAt });
        if (cut === "after-card") throw new Error("the app ended");
        // As the app does at each card it puts up.
        check.withdrawNotices();
      },
      withdrawNotice: (id) => {
        up.delete(id);
        down.push(id);
      },
      cardTitle: () => undefined,
      ending: askEndingOf(tasks, {
        values: () => up.values(),
        stored: (id) => up.get(id),
        shownAt: (card) => card.createdAt,
        seenCards: () => [],
      }),
    });
    return check;
  };
  boot();
  const notices = () => [...up.values()].filter((card) => noticeAskIds(card));
  return {
    tasks,
    boot,
    up,
    down,
    notices,
    cutAt: (where: typeof cut) => {
      cut = where;
    },
    tick: () => (at += 1_000),
    /** Asked, not answered, asked once more and not answered again. */
    missed(id: string) {
      at += 1_000;
      tasks.capture.openAsk({ id, text: `message ${id}` });
      tasks.capture.closeAsk(id, "closed");
      check.endTurn({ asks: [id], held: false, unread: [] });
      inbox.ack(inbox.allFor("firstmate").map((row) => row.id));
      check.endTurn({ asks: [id], held: false, unread: [] });
    },
    answered(id: string) {
      at += 1_000;
      const card: Card = {
        id: `card-firstmate-${id}`,
        author: "firstmate",
        priority: 30,
        title: "Yes",
        meta: "",
        body: "<p>Yes.</p>",
        actions: [],
        status: "ready",
        createdAt: at,
        answersAsk: id,
      } as Card;
      up.set(card.id, card);
      tasks.capture.markAnswered(id, card.id);
      check.withdrawNotices();
    },
    on: () => notices().map((card) => [card.id, noticeAskIds(card)]),
  };
}

it("puts every missed message on the one open notice, oldest first", () => {
  const f = fixture();
  f.missed("m1");
  expect(f.notices()[0]?.title).toBe("Your first mate may have missed your message");
  f.missed("m2");
  f.missed("m3");
  expect(f.on()).toEqual([["card-ask-m1", ["m1", "m2", "m3"]]]);
  const [card] = f.notices();
  expect(card?.title).toBe("Your first mate may have missed 3 messages");
  expect(card?.body.match(/message m\d/g)).toEqual(["message m1", "message m2", "message m3"]);
  expect(card?.actions.map(({ id, label }) => [id, label])).toEqual([
    ["ask-again", "Ask again"],
    ["leave-it", "Leave it"],
  ]);
  for (const id of ["m1", "m2", "m3"])
    expect(f.tasks.capture.getAsk(id)).toMatchObject({
      delivery: "unresolved",
      noticeCardId: "card-ask-m1",
    });
});

it("lets an answered or a taken back message leave, and the last one closes the notice", () => {
  const f = fixture();
  for (const id of ["m1", "m2", "m3"]) f.missed(id);
  f.answered("m1");
  expect(f.on()).toEqual([["card-ask-m1", ["m2", "m3"]]]);
  f.tasks.capture.takeBack("m2");
  f.boot().takenBack("m2");
  f.answered("m3");
  expect(f.on()).toEqual([]);
  expect(f.down).toEqual(["card-ask-m1"]);
});

it("neither doubles nor loses a message when the app ends while it joins", () => {
  for (const where of ["before-card", "after-card"] as const) {
    const f = fixture();
    f.missed("m1");
    f.cutAt(where);
    f.missed("m2");
    f.cutAt(undefined);
    f.boot().reconcile([]);
    f.boot().reconcile([]);
    expect(f.on()).toEqual([["card-ask-m1", ["m1", "m2"]]]);
    expect(f.tasks.capture.getAsk("m2")?.noticeCardId).toBe("card-ask-m1");
  }
});

it("puts back what was pressed and not sent again, and only that", () => {
  const f = fixture();
  for (const id of ["m1", "m2", "m3"]) f.missed(id);
  // The press closes the card and owes the ticked ones in one write; the app ends after the first is sent.
  f.up.delete("card-ask-m1");
  f.tasks.capture.oweAskAgain(["m1", "m2"]);
  f.tasks.capture.openAsk({ id: "m1-again", text: "message m1", retryOf: "m1" });
  f.boot().reconcile([]);
  expect(f.on().map(([, asks]) => asks)).toEqual([["m2"]]);
  f.up.clear();
  f.boot().reconcile([]);
  expect(f.on()).toEqual([]);
});

it("makes one notice of several that each hold a message", () => {
  const f = fixture();
  f.missed("m1");
  const first = f.up.get("card-ask-m1") as Card;
  f.up.clear();
  f.missed("m2");
  f.up.set("card-ask-m1", first);
  f.boot().reconcile([]);
  expect(f.on()).toEqual([["card-ask-m1", ["m1", "m2"]]]);
  expect(f.down).toEqual(["card-ask-m2"]);
});

it("sends the ticked ones in the notice's order, and one alone without a tick", () => {
  const ticked = [{ name: "messages", values: ["m3", "m1", "other"], changed: true }];
  expect(askedAgain("m1,m2,m3", ticked)).toEqual(["m1", "m3"]);
  expect(askedAgain("m1,m2")).toEqual([]);
  expect(askedAgain("m1")).toEqual(["m1"]);
});
