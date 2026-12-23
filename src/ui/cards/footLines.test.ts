import { describe, expect, it } from "vitest";

import { footLines } from "./footLines";

// As wide as they are on the screen.
const [DISCARD, MERGE, DECLINE, THIS, NEXT, SEND] = [70, 128, 69, 84, 86, 122];
const COLUMN = 327;
const NARROW = 274;

describe("the lines of a foot's buttons", () => {
  it("is one line where they all fit, to the pixel", () => {
    expect(footLines([THIS, NEXT, DECLINE, SEND], 2, 84 + 86 + 69 + 122 + 24)).toEqual([4]);
    expect(footLines([THIS, NEXT, DECLINE, SEND], 2, 84 + 86 + 69 + 122 + 23)).toEqual([2, 2]);
  });

  it("keeps Discard and Decline with what sends", () => {
    for (const room of [COLUMN, NARROW]) {
      expect(footLines([MERGE, DISCARD, SEND], 1, room)).toEqual([1, 2]);
      expect(footLines([THIS, NEXT, DECLINE, SEND], 2, room)).toEqual([2, 2]);
    }
  });

  it("leaves no button alone in a line that need not be, and takes no line more for it", () => {
    expect(footLines([98, 147, 100, SEND], 3, COLUMN)).toEqual([2, 2]);
    expect(footLines([100, 147, 100, DECLINE, SEND], 3, COLUMN)).toEqual([2, 3]);
    expect(footLines([100, 147, 100, DECLINE, SEND], 3, NARROW)).toEqual([1, 2, 2]);
  });

  it("gives a button wider than the room a line of its own", () => {
    expect(footLines([400, 60, SEND], 2, COLUMN)).toEqual([1, 2]);
    expect(footLines([], 0, COLUMN)).toEqual([]);
  });
});
