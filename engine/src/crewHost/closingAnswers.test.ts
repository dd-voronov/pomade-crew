/**
 * What the captain answered in a card's body, when the press beside it ends
 * the work and no word is typed: Merge, Discard and a note's Done. The
 * crewmate is gone by then, so the first mate reads the answers at once. A
 * merge or a Done with nothing answered wakes nobody.
 */

import type { Card, CardAction, CardAnswer } from "@shared/cards";
import { withAnythingElse } from "@shared/cards";
import { describe, expect, it, vi } from "vitest";
import { crewCard, fakeClockEachTest, setup, tick } from "../../tests/helpers/firstmateHarness";

fakeClockEachTest();

/** The option the card recommends, picked: the same as proposed, and an answer all the same. */
const PICKED: CardAnswer = {
  name: "bell",
  values: ["loud"],
  labels: ["The loud bell"],
  changed: false,
};
/** A question the captain may skip, left alone. */
const SKIPPED: CardAnswer = {
  name: "colour",
  values: ["red"],
  labels: ["Red"],
  changed: false,
  skipped: true,
};
/** One left open, and a text field as the card filled it. */
const UNTOUCHED: CardAnswer[] = [
  { name: "size", values: [], changed: false },
  { name: "name", values: ["Timer"], changed: false },
];
const HEARD = '- bell: "The loud bell" (loud), as proposed';
const HOURS = 60 * 60 * 1000;

const MERGE = {
  id: "merge",
  label: "Merge",
  default: true,
  effect: { kind: "merge", after: "close" },
} as const;
const GO_ON = { ...MERGE, effect: { kind: "merge", after: "continue" } } as const;
const DISCARD = {
  id: "discard",
  label: "Discard",
  danger: true,
  effect: { kind: "settle", mode: "discard" },
} as const;

/** A task with a card of its crewmate's up. What becomes of the branch is not this test's. */
function crewmatesCard(card: Partial<Card>, shape?: { kind: "research"; deliverable: "answer" }) {
  return setup({
    seedTasks: [
      { id: "timer", title: "Add a timer", status: "idle", ...(shape ? { shape } : {}) },
    ],
    seedCards: [
      { ...crewCard("card-timer-1", "timer", "The timer is ready", "<p>It rings.</p>"), ...card },
    ],
  });
}

/** The same with a merge that goes through, of which the host tells nobody. */
function mergeCard(action: CardAction) {
  const at = crewmatesCard({ actions: [action] });
  const settled = vi
    .spyOn(at.supervisor.settling.settle, "reportCardSettle")
    .mockResolvedValue(undefined as never);
  return { ...at, settled };
}

const MERGES = [
  { name: "Merge", action: MERGE },
  { name: "Merge, after which the task goes on", action: GO_ON },
];

describe("answers beside a press that ends the work", () => {
  it.each(MERGES)("$name: reach the first mate at once, and once", async ({ action }) => {
    const { supervisor, session, settled } = mergeCard(action);
    supervisor.cardActions.act("card-timer-1", action.id, "chrome", {
      answers: [PICKED, SKIPPED],
    });
    await tick();
    expect(settled).toHaveBeenCalledOnce();
    expect(session.prompts).toHaveLength(1);
    expect(session.prompts[0]).toContain("The app already carried out this choice");
    expect(session.prompts[0]).toContain(HEARD);
  });

  it.each(MERGES)("$name: with nothing answered wake nobody", async ({ action }) => {
    const { supervisor, session, settled } = mergeCard(action);
    supervisor.cardActions.act("card-timer-1", action.id, "chrome", {
      answers: [SKIPPED, ...UNTOUCHED],
    });
    await tick();
    expect(settled).toHaveBeenCalledOnce();
    expect(session.prompts).toHaveLength(0);
  });

  it("are read by a first mate that has no other turn for a night", async () => {
    const { agent, supervisor, session } = mergeCard(MERGE);
    supervisor.cardActions.act("card-timer-1", "merge", "chrome", { answers: [PICKED] });
    await tick();
    if (session.prompts.length > 0) {
      session.emitTurnEnd("Noted.");
      session.resolveNextPrompt();
      await tick();
    }
    vi.setSystemTime(Date.now() + 7 * HOURS);
    void agent.converse("what is new?");
    await tick();
    expect(session.prompts.join("\n")).toContain(HEARD);
  });
});

it("answers beside Discard are in the turn that its own news wakes", async () => {
  const { supervisor, session, tasks } = crewmatesCard({ actions: [DISCARD] });
  supervisor.cardActions.act("card-timer-1", "discard", "chrome", { answers: [PICKED] });
  await vi.waitFor(() => expect(tasks.get("timer")?.status).toBe("dropped"));
  await tick();
  expect(session.prompts).toHaveLength(1);
  expect(session.prompts[0]).toContain("chose discard for task timer");
  // As the context's own line, whose encoding escapes the quotes.
  expect(session.prompts[0]).toContain(HEARD.replaceAll('"', '\\"'));
});

describe("answers on a note", () => {
  const done = { answering: true } as Partial<Card>;
  const research = { kind: "research", deliverable: "answer" } as const;

  it.each([
    ["alone", ""],
    ["with words", "Order two."],
  ])("%s go with its Done to the first mate, once", async (_what, words) => {
    const { supervisor, session, tasks } = crewmatesCard(done, research);
    supervisor.pressNote("card-timer-1", undefined, {
      answers: withAnythingElse([PICKED, SKIPPED], words),
    });
    await tick();
    expect(tasks.get("timer")?.closedReason).toBe("answered");
    expect(session.prompts).toHaveLength(1);
    expect(session.prompts[0]).toContain(HEARD);
    expect(session.prompts[0]).toContain(words);
  });

  it("wake nobody when nothing was answered", async () => {
    const { supervisor, session, tasks } = crewmatesCard(done, research);
    supervisor.pressNote("card-timer-1", undefined, { answers: [SKIPPED, ...UNTOUCHED] });
    await tick();
    expect(tasks.get("timer")?.closedReason).toBe("answered");
    expect(session.prompts).toHaveLength(0);
    expect(supervisor.cards.thread("card-timer-1").messages).toEqual([]);
  });

  it("go with Got it to the crewmate that wrote it", async () => {
    const { supervisor } = crewmatesCard({});
    const steered = vi
      .spyOn(supervisor.steer, "steerReplyWithFiles")
      .mockResolvedValue(undefined as never);
    supervisor.pressNote("card-timer-1", undefined, { answers: [PICKED] });
    await tick();
    expect(steered).toHaveBeenCalledOnce();
    const [to, wake] = steered.mock.calls[0] ?? [];
    expect(to).toBe("timer");
    expect(wake?.()).toMatchObject({ facts: { kind: "thread-reply", answers: [PICKED] } });
  });
});
