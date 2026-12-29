import type { Card, CardAction } from "pomade-kit/cards";
import { describe, expect, it } from "vitest";

import { planCard } from "../../cards/planCard.fixture";
import { footerButtons } from "./footer";

const looks = (actions: CardAction[], more: Partial<Card> = {}): string => {
  return footerButtons({ author: "crewmate", actions, ...more })
    .map(({ label, look }) => `${label}:${look}`)
    .join(" ");
};

describe("a card's buttons", () => {
  it("puts the recommended choice last and the app's Decline first", () => {
    expect(looks([{ id: "flour", label: "Flour", default: true }, { id: "butter", label: "Butter" }])).toBe("Decline:plain Butter:plain Flour:primary");
  });

  it("keeps a destructive choice in its colour, recommended or not", () => {
    expect(looks([{ id: "a", label: "Discard", danger: true }, { id: "b", label: "Keep", default: true }])).toMatch(/ Discard:danger Keep:primary$/);
    expect(looks([{ id: "a", label: "Discard", danger: true, default: true }, { id: "b", label: "Keep" }])).toMatch(/ Keep:plain Discard:danger$/);
  });

  it("holds only the default for the questions the card needs answered", () => {
    const buttons = footerButtons({ author: "crewmate", actions: [{ id: "a", label: "Go", default: true }, { id: "b", label: "Ask again", variant: "primary" }] });
    expect(buttons.filter(({ waits }) => waits).map(({ id }) => id)).toEqual(["a"]);
  });

  it("tells the app's ways out from the author's choices", () => {
    const waysOut = (actions: CardAction[]) => footerButtons({ author: "crewmate", actions }).flatMap(({ label, wayOut }) => (wayOut ? [label] : []));
    expect(waysOut([{ id: "a", label: "Flour", default: true }, { id: "b", label: "Butter" }])).toEqual(["Decline"]);
    expect(waysOut([{ id: "merge", label: "Merge", default: true }, { id: "discard", label: "Discard", danger: true, effect: { kind: "settle", mode: "discard" } }])).toContain("Discard");
    expect(waysOut([{ id: "a", label: "Throw it away", danger: true }, { id: "not-now", label: "Not now" }])).not.toContain("Throw it away");
  });

  it("has one button on a team lead's test card, and says what it does", () => {
    const tested = { id: "tested", label: "I have tested it, it is done", default: true, effect: { kind: "host", op: "owner-tested", arg: "t-1" } } as unknown as CardAction;
    expect(footerButtons({ author: "crewmate", actions: [tested] })).toEqual([{ id: "tested", label: "I have tested it, it is done", look: "primary", waits: true, hint: "The team lead closes the ticket and ends" }]);
  });

  it("puts a plan's critique beside its approval, and says what it does", () => {
    const buttons = footerButtons(planCard());
    expect(buttons.map(({ label }) => label)).toEqual(["Decline", "Critique", "Approve plan"]);
    expect(buttons[1]?.hint).toMatch(/^Another agent reads the plan/);
  });

  it("gives a note one button", () => {
    expect(looks([])).toBe("Got it:primary");
    expect(looks([], { noteDone: { closesTask: true } as NonNullable<Card["noteDone"]> })).toBe("Done:primary");
  });
});
