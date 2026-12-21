import { describe, expect, it } from "vitest";

import { cardRoute } from "../../cards/cardRoute";
import { parseRoute, SETTINGS_ROUTE } from "./routes";

describe("the routes of the tab", () => {
  it("reads back the card a route names", () => {
    expect(parseRoute(cardRoute("card-shelf-flour"))).toEqual({ page: "card", cardId: "card-shelf-flour" });
    expect(parseRoute(cardRoute("half a/card"))).toEqual({ page: "card", cardId: "half a/card" });
    expect(parseRoute(SETTINGS_ROUTE)).toEqual({ page: "settings" });
  });

  it("shows nothing for a route that names no page", () => {
    for (const route of ["", "card/", "card/%", "elsewhere"]) expect(parseRoute(route)).toEqual({ page: "blank" });
  });
});
