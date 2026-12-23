/** The answers Crew's own tests stand on (`src/backend/engine/*.fixture.ts`) have the shapes the core gives. */

import { cardSchema, cardThreadSchema, pastCardSchema } from "@shared/cards";
import { describe, expect, it } from "vitest";
import * as cards from "../../../src/backend/engine/engineCards.fixture";

/** Undefined where the schema takes it, else what it says. */
const problemOf = (
  schema: { safeParse: (value: unknown) => { success: boolean; error?: { message: string } } },
  value: unknown,
): string | undefined => schema.safeParse(JSON.parse(JSON.stringify(value))).error?.message;

describe("the answers Crew's tests give for the core", () => {
  it.each(["FEE", "FEE_CHANGED", "PLAN", "STUCK", "ENDED", "NOT_YET", "MERGE"] as const)("%s is a card", (name) => {
    expect(problemOf(cardSchema, cards[name])).toBeUndefined();
  });

  it("a closed card and a thread are the core's too", () => {
    expect(problemOf(pastCardSchema, cards.FEE_PAST)).toBeUndefined();
    expect(problemOf(cardThreadSchema, { cardId: cards.FEE.id, messages: cards.SAID })).toBeUndefined();
  });
});
