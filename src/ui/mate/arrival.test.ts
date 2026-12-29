import { expect, it } from "vitest";

import { arrivalOf, arrivalRoute } from "./arrival";

it("names the card, whatever follows it", () => {
  for (const route of ["card/card-a1", "card/card-a1/", "card/card-a1/7", "card/card-a1/7/x"]) expect(arrivalOf(route)).toEqual({ cardId: "card-a1" });
  expect(arrivalOf(arrivalRoute("7", "card a/1"))).toEqual({ cardId: "card a/1" });
});

it("comes to the group alone without a card", () => {
  for (const route of ["from-first-mate", arrivalRoute("7")]) expect(arrivalOf(route)).toEqual({});
});

it("is none for an empty route and any other", () => {
  for (const route of ["", "card", "card/", "card//7", "card/%", "settings", "from-first-mates"]) expect(arrivalOf(route)).toBeUndefined();
});
