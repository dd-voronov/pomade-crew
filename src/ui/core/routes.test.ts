import { describe, expect, it } from "vitest";

import { cardRoute } from "../../cards/cardRoute";
import { mateRoute, parseRoute, SETTINGS_ROUTE } from "./routes";

describe("the routes of the tab", () => {
  it("reads back the card a route names", () => {
    expect(parseRoute(cardRoute("card-shelf-flour"))).toEqual({ page: "card", cardId: "card-shelf-flour" });
    expect(parseRoute(cardRoute("half a/card"))).toEqual({ page: "card", cardId: "half a/card" });
    expect(parseRoute(SETTINGS_ROUTE)).toEqual({ page: "settings" });
  });

  it("reads back the group whose first mate a route names", () => {
    expect(parseRoute(mateRoute("g-shop"))).toEqual({ page: "mate", groupId: "g-shop" });
    expect(parseRoute(mateRoute("half a/group"))).toEqual({ page: "mate", groupId: "half a/group" });
  });

  it("shows nothing for a route that names no page", () => {
    for (const route of ["", "card/", "card/%", "mate/", "mate/%", "elsewhere"]) expect(parseRoute(route)).toEqual({ page: "blank" });
  });
});
