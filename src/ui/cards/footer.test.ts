import type { Card, CardAction } from "pomade-kit/cards";
import { describe, expect, it } from "vitest";

import { footerButtons } from "./footer";

const looks = (actions: CardAction[], more: Partial<Card> = {}): string => {
  const { quiet, own } = footerButtons({ author: "crewmate", actions, ...more });
  return [...quiet.map(({ label, look }) => `${label}:${look}`), "|", ...own.map(({ label, look }) => `${label}:${look}`)].join(" ");
};

describe("a card's buttons", () => {
  it("puts the recommended choice last and the app's Decline at the left", () => {
    expect(looks([{ id: "flour", label: "Flour", default: true }, { id: "butter", label: "Butter" }])).toBe("Decline:ghost | Butter:plain Flour:primary");
  });

  it("keeps a destructive choice in its colour, recommended or not", () => {
    expect(looks([{ id: "a", label: "Discard", danger: true }, { id: "b", label: "Keep", default: true }])).toMatch(/\| Discard:danger Keep:primary$/);
    expect(looks([{ id: "a", label: "Discard", danger: true, default: true }, { id: "b", label: "Keep" }])).toMatch(/\| Keep:plain Discard:danger$/);
  });

  it("gives a note one button", () => {
    expect(looks([])).toBe("| Got it:primary");
    expect(looks([], { noteDone: { label: "Done" } as NonNullable<Card["noteDone"]> })).toBe("| Done:primary");
  });
});
