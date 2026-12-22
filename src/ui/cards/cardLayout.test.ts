import { describe, expect, it } from "vitest";

import { wantedWidth } from "./cardLayout";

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
