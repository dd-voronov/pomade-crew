import { answerCard, type Card, createCard, type EmitCardParams, type SavedCard } from "pomade-kit/cards";
import { describe, expect, it } from "vitest";

import { declineButtonOf, noteButtonOf } from "./answerButtons.ts";

function open(params: Partial<EmitCardParams> = {}): SavedCard {
  const made = createCard({
    params: { title: "Flour is low", body: "<p>One bag left.</p>", ...params },
    writer: { role: "crewmate", session: "s-1", scope: "shelf", meta: "Count the shelf" },
    owner: { kind: "project", id: "bakery" },
    now: 1_800_000_000_000,
    newId: "a1",
  });
  if (!made.ok || made.kind !== "card") throw new Error(made.ok ? "a reply" : made.refusal);
  return made.saved;
}

const BUY = { id: "buy", label: "Buy flour", default: true };
const decision = open({ actions: [BUY, { id: "wait", label: "Wait" }] });
const note = open();

const labelSavedFor = (saved: SavedCard, button: string): string | undefined => {
  const change = answerCard(saved, { button, revision: 1, at: 1 });
  return change.ok && change.saved.state === "answered" ? change.saved.answered.button.label : undefined;
};

describe("the app's Decline", () => {
  it("is added to a decision, under an id the kit accepts", () => {
    const button = declineButtonOf(decision.card);
    expect(button).toEqual({ id: "app-decline", label: "Decline" });
    expect(labelSavedFor(decision, button?.id ?? "")).toBe("Decline");
  });

  it.each<[string, Pick<Card, "author" | "actions">]>([
    ["a note", { author: "crewmate", actions: [] }],
    ["a decision with its own way to say no", { author: "crewmate", actions: [BUY, { id: "no", label: "No", declines: true }] }],
    ["a merge card", { author: "crewmate", actions: [{ id: "merge", label: "Merge", effect: { kind: "merge", after: "close" } }] }],
    ["a team lead's test card", { author: "crewmate", actions: [{ id: "tested", label: "I have tested it, it is done", default: true, effect: { kind: "host", op: "owner-tested", arg: "t-1" } as never }] }],
    ["the app's own question", { author: "host", actions: [BUY] }],
  ])("is not added to %s", (_name, card) => {
    expect(declineButtonOf(card)).toBeUndefined();
  });
});

describe("a note's button", () => {
  it("is Got it, under an id the kit accepts and the label it saves", () => {
    const button = noteButtonOf(note.card);
    expect(button).toEqual({ id: "note-done", label: "Got it" });
    expect(labelSavedFor(note, button?.id ?? "")).toBe("Got it");
  });

  it("is Done when its press closes the task it answers", () => {
    expect(noteButtonOf(note.card, true)).toEqual({ id: "note-done", label: "Done" });
  });

  it("is on no card that asks", () => {
    expect(noteButtonOf(decision.card)).toBeUndefined();
  });
});
