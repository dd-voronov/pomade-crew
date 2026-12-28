import { describe, expect, it } from "vitest";

import { countWords } from "./questionWords";

describe("the count of a card's questions", () => {
  it("says how many are picked, and how many go with their default", () => {
    expect(countWords({ all: 3, picked: 1, defaults: 2 }, 0)).toEqual({ words: "1 of 3 picked · 2 defaults", waits: "" });
    expect(countWords({ all: 2, picked: 1, defaults: 1 }, 0).words).toBe("1 of 2 picked · 1 default");
    expect(countWords({ all: 1, picked: 1, defaults: 0 }, 0).words).toBe("1 of 1 picked");
  });

  it("says apart what a button waits for", () => {
    expect(countWords({ all: 3, picked: 0, defaults: 2 }, 1)).toEqual({ words: "0 of 3 picked · 2 defaults", waits: "1 to answer" });
  });
});
