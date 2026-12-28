/** The plan Crew's own tests stand on (`src/cards/planCard.fixture.ts`) is the one the core makes. */

import { cardSchema } from "@shared/cards";
import { critiqueActionFor, critiqueLine, withCritiqueLine } from "@core/orchestrator/planCritiques";
import type { PlanCritiqueRun } from "@core/storage/taskRecordTypes";
import { expect, it } from "vitest";
import { PLAN_DECLARED, planCard } from "../../../src/cards/planCard.fixture";
import { fakeCrewTimersEachTest } from "../../tests/helpers/crewHarness";
import { plannerWithPlanCard } from "../../tests/helpers/planCards";

fakeCrewTimersEachTest();

/** Without the facts behind the words. */
const plain = (body: string) => body.replace(/ data-inf-said="[^"]*"/g, "");

it("draws the plan as Crew's tests have it, with a button for its critique", async () => {
  const h = await plannerWithPlanCard(PLAN_DECLARED as unknown as Parameters<typeof plannerWithPlanCard>[0]);
  const shown = h.cardStore.listOpen().find((card) => card.taskId === h.taskId);
  expect(shown?.body).toBe(planCard().body);
  expect(shown?.actions.find(({ id }) => id === "critique")).toEqual(planCard().actions.find(({ id }) => id === "critique"));
});

it("says what became of the critique in the line Crew's tests have", () => {
  const run = { cardId: "card", at: 0, version: "one" };
  const done = { ...run, state: "done", model: "Opus", counts: { serious: 0, worthRaising: 2 } } as const;
  const lineOf = (state: PlanCritiqueRun, version = "one") => plain(withCritiqueLine(planCard().body, critiqueLine(state, version)));
  expect(lineOf({ ...run, state: "running" })).toBe(plain(planCard("starting").body));
  expect(lineOf({ ...run, state: "running", model: "Opus" })).toBe(plain(planCard("running").body));
  expect(lineOf(done)).toBe(plain(planCard("done").body));
  expect(lineOf(done, "two")).toBe(plain(planCard("earlier").body));
  expect(lineOf({ ...run, state: "not-run", notRun: "no-model" })).toBe(plain(planCard("failed").body));
  const again = critiqueActionFor(done, "two");
  expect(planCard("earlier").actions[0]).toMatchObject({ ...again });
});

it.each(["none", "running", "done", "earlier", "failed"] as const)("%s is a card", (state) => {
  expect(cardSchema.safeParse(JSON.parse(JSON.stringify(planCard(state)))).error?.message).toBeUndefined();
});
