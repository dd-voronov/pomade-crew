import { expect, it } from "vitest";

import { setMacHours } from "../core/macClock";
import { discardedWords, guardWords, listed, nameOfKept, tickWords } from "./workWords";

// These sentences are read with 24 hours; `src/ui/core/time.test.ts` holds both.
setMacHours("h23");

it("lists names as a sentence does", () => {
  expect([[], ["Notes"], ["Notes", "Recipes"], ["Notes", "Recipes", "Plans"]].map(listed)).toEqual(["", "Notes", "Notes and Recipes", "Notes, Recipes and Plans"]);
});

it("names kept work by its task, and by the id of one that no engine knows", () => {
  expect(nameOfKept({ key: "SHOP-9", title: "Shipping", task: "9f2c1a7b" })).toBe("SHOP-9 · Shipping");
  expect(nameOfKept({ key: null, title: null, task: "9f2c1a7b" })).toBe("9f2c1a7b · A task that is gone");
});

it("says when work was discarded", () => {
  const now = new Date(2026, 8, 24, 10, 0).getTime();
  const at = (...when: [number, number, number, number, number]) => discardedWords(new Date(...when).getTime(), now);
  expect([at(2026, 8, 24, 9, 5), at(2026, 8, 23, 23, 0), at(2026, 8, 19, 9, 0), at(2025, 8, 19, 9, 0)]).toEqual(["discarded today 09:05", "discarded yesterday", "discarded 19 Sep", "discarded 19 Sep 2025"]);
});

it("says at a tick what it takes away, for one read-only project and for several", () => {
  expect(tickWords(false, ["Notes"])).toBe("Its checks start a browser or an app");
  expect(tickWords(true, ["Notes"])).toBe("Its checks start a browser or an app. Notes is looked through after each turn here.");
  expect(tickWords(true, ["Notes", "Recipes"])).toBe("Its checks start a browser or an app. Notes and Recipes are looked through after each turn here.");
  expect(guardWords(["Notes"])).toBe(
    "Notes is read-only: Crew keeps every command of this crew from writing there. A browser or an app can’t start under that guard. Where you tick it, commands run without the guard. Crew then looks through Notes after each turn, and a card tells you if anything in it changed.",
  );
  expect(guardWords(["Notes", "Recipes"])).toBe(
    "Notes and Recipes are read-only: Crew keeps every command of this crew from writing in them. A browser or an app can’t start under that guard. Where you tick it, commands run without the guard. Crew then looks through Notes and Recipes after each turn, and a card tells you if anything in them changed.",
  );
});
