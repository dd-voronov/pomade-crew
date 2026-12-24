import type { DecisionState } from "@shared/decisions";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bindDirections,
  fakeClockEachTest,
  setup,
  tick,
  toolsOf,
} from "../../../tests/helpers/firstmateHarness";
import { CardStore } from "../storage/cardStore";
import { FIRSTMATE_RECIPIENT, InboxStore } from "../storage/inboxStore";
import { CORRECTION_QUESTION } from "./correctionQuestion";
import type { DecisionModels } from "./decisionModel";
import { repliedSince } from "./repliedSince";
import { startCorrections } from "./startCorrections";

/**
 * Intent: a reply the first mate has plainly dealt with costs no second turn
 * on its model, and the line beside the captain's message stays the answer to
 * it. The real first mate, its records and the reply checks run together; only
 * the two models are stand-ins, and the small one always answers "review".
 */
fakeClockEachTest();
const stops: (() => void)[] = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
});

function crew() {
  const late: { turnEnded?: () => void } = {};
  const h = setup({ silent: true, turnEnded: () => late.turnEnded?.() });
  if (!h.knowledge) throw new Error("No knowledge.");
  bindDirections(h.agent, h.knowledge);
  const inbox = new InboxStore(h.db);
  const asked: DecisionState[] = [];
  const decide = vi.fn(async (_call: unknown, state: DecisionState) => {
    asked.push(state);
    return {
      correction: { value: "review", outcome: "answered", version: CORRECTION_QUESTION.version },
    };
  });
  const corrections = startCorrections({
    db: h.db,
    inbox,
    cards: new CardStore(h.db),
    tasks: h.tasks,
    models: { allowsUse: () => true, decide } as unknown as DecisionModels,
    settings: h.settings,
    supervisor: h.supervisor,
    knowledge: h.knowledge,
    repos: h.repos,
    ticker: { now: () => Date.now(), register: () => {} } as never,
  });
  late.turnEnded = () => void corrections.consumer.drain();
  stops.push(corrections.stop);
  const say = async (text: string) => {
    await h.agent.converse({ text, captainText: text });
    await tick();
  };
  const show = (id: string, title: string, body: string) =>
    toolsOf(h.specs).get("emit_card")?.execute(id, {
      id,
      title,
      body: `<p>${body}</p>`,
      actions: [
        { id: "yes", label: "Save it", default: true },
        { id: "no", label: "Leave it" },
      ],
    });
  const end = async (words: string) => {
    h.session.emitTurnEnd(words);
    h.session.resolveNextPrompt();
    await tick();
    await tick();
    h.agent.pokeInbox();
    await tick();
  };
  const reviews = () =>
    [...inbox.allFor(FIRSTMATE_RECIPIENT), ...inbox.inFlight(FIRSTMATE_RECIPIENT)].filter(
      (row) => row.facts?.kind === "correction-review",
    );
  const line = () => h.tasks.capture.lastTurn()?.reply?.text;
  return { ...h, decide, asked, say, show, end, reviews, line, tools: () => toolsOf(h.specs) };
}

describe("a reply check after the first mate's turn", () => {
  it("asks no model and wakes nobody about a reply a direction was saved from", async () => {
    const h = crew();
    await h.say("From now on run the tests before every card.");
    expect(h.decide).not.toHaveBeenCalled();
    await h.tools().get("app_change")?.execute("d1", {
      action: "direction",
      value: { op: "add", id: "tests-first", text: "Run the tests before every card." },
      evidence: "captain said so",
    });
    await h.show("fm-saved", "Saved", "Tests run before every card.");
    await h.end("Saved: tests before every card.");
    expect(h.decide).not.toHaveBeenCalled();
    expect(h.reviews()).toEqual([]);
    expect(h.session.prompts).toHaveLength(1);
    expect(h.line()).toBe("Saved: tests before every card.");
  });

  it("asks nothing about an answer on a card once the directions on it were saved from it", () => {
    const at = 1_000;
    const lane: { facts: unknown }[] = [{ facts: { kind: "card-choice", card: { id: "card-1" } } }];
    const rows = [{ updatedAt: at + 5, heard: { from: "card", card: "card-1" } }];
    const uses = {
      inbox: { allFor: () => lane, inFlight: () => [] },
      cards: { get: () => undefined },
      capture: { getAsk: () => undefined, listOpenAsks: () => [], askReply: () => undefined },
      directions: () => rows,
    } as unknown as Parameters<typeof repliedSince>[0];
    const source = { key: "card:o", kind: "card" as const, cardId: "card-1", at };
    expect(repliedSince(uses, source)).toEqual({ state: "waiting" });
    lane.length = 0;
    expect(repliedSince(uses, source)).toEqual({ state: "kept" });
    expect(repliedSince(uses, { ...source, cardId: "card-2" })).toEqual({ state: "answered" });
    expect(repliedSince(uses, { ...source, at: at + 6 })).toEqual({ state: "answered" });
  });

  it("tells the small model what the first mate showed, once its turn has ended", async () => {
    const h = crew();
    await h.say("Make standing directions from my file.");
    expect(h.decide).not.toHaveBeenCalled();
    await h.show("fm-directions", "Two directions", "Run the tests before a card. Save it?");
    await h.end("Two directions proposed on a card.");
    expect(h.decide).toHaveBeenCalledTimes(1);
    const did = String(h.asked[0]?.facts.first_mate_did);
    expect(did).toContain("Two directions proposed on a card.");
    expect(did).toContain("Run the tests before a card. Save it?");
  });

  it("keeps the answer beside the message when a flagged reply does get its own turn", async () => {
    const h = crew();
    await h.say("Reviews should always look at the tests too.");
    await h.show("fm-noted", "Noted", "This review looks at the tests.");
    await h.end("Noted for this review.");
    expect(h.reviews()).toHaveLength(1);
    expect(h.session.prompts).toHaveLength(2);
    await h.end("Nothing more to save.");
    expect(h.line()).toBe("Noted for this review.");
  });
});
