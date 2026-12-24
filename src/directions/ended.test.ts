import { expect, it } from "vitest";

import { endedDirections as inTheEngine } from "../../engine/src/core/knowledge/endedDirections.ts";
import { endedDirections, type HeldDirection } from "./ended.ts";

const line = (id: string, text: string, scopeName = "This group"): HeldDirection => ({ id, text, scopeName });

it("names each direction that ended, changed or moved by its old words, in the engine's words too", () => {
  const told = [line("a", "Two at most."), line("b", "Be brief."), line("c", "Test in Safari.", "QuizLab"), line("d", "Ask first."), line("e", "Written anew.")];
  const now = [line("b", "Be very brief."), line("c", "Test in Safari."), line("d", "Ask first."), line("f", "Written anew."), line("g", "New.")];
  const text = endedDirections(told, now);
  expect(text?.split("\n").slice(1)).toEqual(['- taken back: "Two at most."', '- changed: "Be brief." is now "Be very brief."', '- "Test in Safari." was for QuizLab and is now for This group']);
  expect(inTheEngine(told, now)).toBe(text);
});

it("says nothing when all still hold, and to one that was told none", () => {
  expect(endedDirections([line("a", "One.")], [line("a", "One."), line("b", "Two.")])).toBeUndefined();
  expect(endedDirections(undefined, [])).toBeUndefined();
});
