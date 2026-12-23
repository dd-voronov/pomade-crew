import { expect, it } from "vitest";

import type { CardRow } from "../../cards/api";
import { seenWith } from "./seen";

const card = (cardId: string, state: string): CardRow => ({ status: "ok", cardId, state }) as CardRow;

it("forgets a card that closed, and keeps one of the crew's other way of working, which is not in the list", () => {
  const cards = [card("card-a", "open"), card("card-b", "answered"), card("card-c", "open")];
  expect(seenWith({ "card-b": 1, "card-c": 2, "card-other": 4 }, cards, "card-a", 3)).toEqual({ "card-a": 3, "card-c": 2, "card-other": 4 });
});

it("marks no card that closed meanwhile", () => {
  expect(seenWith({}, [card("card-a", "answered")], "card-a", 1)).toBeUndefined();
});
