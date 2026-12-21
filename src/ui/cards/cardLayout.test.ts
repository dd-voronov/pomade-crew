import { describe, expect, it } from "vitest";

import { cardLayout, wantedWidth } from "./cardLayout";

describe("wantedWidth", () => {
  it.each([
    [560, undefined, 560],
    [560, "regular", 560],
    [560, "wide", 800],
    [560, "full", 1040],
    [800, undefined, 800],
    [800, "regular", 800],
    [800, "wide", 800],
    [800, "full", 1040],
  ] as const)("the user's %i and a card's %s make %i", (chosen, asked, wanted) => {
    expect(wantedWidth(chosen, asked)).toBe(wanted);
  });
});

describe("cardLayout", () => {
  it("gives a card alone what it wants, never more than the room", () => {
    expect(cardLayout(1400, 1040, false)).toEqual({ card: 1040, thread: 0, home: "none" });
    expect(cardLayout(700, 1040, false)).toEqual({ card: 700, thread: 0, home: "none" });
  });

  it("puts the thread beside the card while the card keeps 400 px", () => {
    expect(cardLayout(1400, 560, true)).toEqual({ card: 560, thread: 360, home: "beside" });
    expect(cardLayout(1000, 800, true)).toEqual({ card: 640, thread: 360, home: "beside" });
    expect(cardLayout(800, 560, true)).toEqual({ card: 480, thread: 320, home: "beside" });
    expect(cardLayout(688, 560, true)).toEqual({ card: 400, thread: 288, home: "beside" });
  });

  it("puts the thread in the card in less room", () => {
    expect(cardLayout(687, 560, true)).toEqual({ card: 560, thread: 0, home: "in-place" });
    expect(cardLayout(420, 560, true)).toEqual({ card: 420, thread: 0, home: "in-place" });
  });
});
