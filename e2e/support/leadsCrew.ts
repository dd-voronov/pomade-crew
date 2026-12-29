// A crew with team leads for the screens over Crew's own sessions (`ownCrew.ts`): the made-up shop of the design, as the
// engine tells it. A unit is written once here and becomes its board's row, its facts and its card.

import type { EngineCard } from "../../src/backend/engine/cardShapes";
import { AT, FEE, type FakeEngine, MERGE, SHIPPING } from "../../src/backend/engine/engineCards.fixture";
import type { EngineTaskWhole } from "../../src/backend/engine/taskShapes";
import type { EngineCrewFacts } from "../../src/engine/contract";

export type Unit = {
  key: string;
  title: string;
  project?: "r-shop" | "r-quiz";
  specialist?: string;
  /** What it does now. `reported`: its turn is over with nothing under way. */
  does?: "works" | "reported" | "asks" | "finished" | "queued" | "paused" | "tested" | "at-limit";
  says?: string;
  plan?: [done: number, of: number];
  cost?: [own: number, total: number];
  program?: { name: string; parts: number; done: number };
  crew?: readonly Unit[];
};

const idOf = ({ key }: Unit): string => key.toLowerCase();

function cardFor(unit: Unit): EngineCard[] {
  const { key, title, does } = unit;
  if (does !== "asks" && does !== "finished" && does !== "tested" && does !== "at-limit") return [];
  const words = { asks: "Who may write a review?", finished: title, tested: `Try it: ${title}`, "at-limit": `${title}: at its cost limit` }[does];
  return [{ ...(does === "finished" ? MERGE : { ...FEE, body: "<p>It waits for you.</p>", pictures: undefined }), id: `card-${idOf(unit)}`, taskId: idOf(unit), title: words, meta: key } as unknown as EngineCard];
}

/** Puts them on the engine's board, in this order. */
export function setCrew(engine: FakeEngine, units: readonly Unit[]): void {
  const everybody = units.flatMap((unit) => [{ unit, lead: undefined as Unit | undefined }, ...(unit.crew ?? []).map((each) => ({ unit: each, lead: unit as Unit | undefined }))]);
  engine.tasks = Object.fromEntries(everybody.map(({ unit }) => [idOf(unit), { key: unit.key, title: unit.title, project: unit.project ?? "r-shop", closed: false, works: unit.does === "works" }]));
  engine.board = everybody.map(({ unit }, at): EngineTaskWhole => {
    const { key, title, does = "works", says = "changes the code", plan: [done, of] = [1, 3] } = unit;
    const items = Array.from({ length: of }, (_, step) => ({ label: `Step ${step + 1}`, short: does === "works" ? says : `Step ${step + 1}`, state: step < done ? ("done" as const) : step === done ? ("current" as const) : ("next" as const) }));
    return {
      ...SHIPPING,
      id: idOf(unit),
      key,
      title,
      status: does === "queued" ? "open" : "active",
      activity: does === "works" ? "running" : does === "queued" ? null : "idle",
      ...(does === "queued" ? { startedAt: null, queueWait: { line: says } } : {}),
      waits: unit.program ? [{ kind: "job", label: "background work" }] : [],
      ...(cardFor(unit).length > 0 ? { waitingCardId: `card-${idOf(unit)}` } : {}),
      createdAt: SHIPPING.createdAt + at,
      plan: { items, at: AT },
      said: { at: AT, text: says },
      cost: { usd: unit.cost?.[0] ?? 2.4 },
    };
  });
  engine.crew = new Map(
    everybody.map(({ unit, lead }): [string, EngineCrewFacts] => {
      const { key, title, does = "works", plan: [done, of] = [1, 3], program, crew, specialist, cost: [own, total] = [2.4, 2.4], says = "changes the code" } = unit;
      const limited = does === "at-limit" ? idOf(unit) : lead?.does === "at-limit" ? idOf(lead) : undefined;
      return [
        idOf(unit),
        {
          id: idOf(unit),
          key,
          title,
          status: does === "queued" ? "open" : "active",
          createdAt: AT,
          startedAt: does === "queued" ? null : AT,
          ...(lead ? { lead: idOf(lead) } : {}),
          ...(specialist === undefined ? {} : { specialist }),
          plan: { done, of, now: says },
          ...(crew ? { crew: crew.map(idOf) } : {}),
          ...(program ? { programs: [{ id: `p-${idOf(unit)}`, ...program }] } : {}),
          ...(does === "tested" ? { waitsForTest: true as const } : {}),
          said: says,
          cost: { ownUsd: own, totalUsd: total, limitUsd: 50, ...(limited === undefined ? {} : { heldBy: limited }) },
        },
      ];
    }),
  );
  engine.waiting = everybody.filter(({ unit, lead }) => unit.does === "paused" || lead?.does === "paused").map(({ unit }) => ({ lane: idOf(unit), crashed: false, held: "paused" as const }));
  engine.open = everybody.flatMap(({ unit }) => cardFor(unit));
}

const PAGES: Unit = { key: "SHOP-24", title: "Product pages in dark", says: "puts the product pictures on a light plate" };
const BASKET: Unit = { key: "SHOP-25", title: "Basket and payment in dark", says: "runs the tests of the basket" };
const EMAILS: Unit = { key: "SHOP-26", title: "Order emails in dark", does: "reported", says: "asked: the logo has no light version, may I draw one?" };
export const THEME: Unit = { key: "SHOP-21", title: "A dark theme for the whole shop", does: "reported", says: "merges SHOP-24 and SHOP-25 when they are done", plan: [4, 6], cost: [12.8, 31.4], crew: [PAGES, BASKET, EMAILS] };
const OFFLINE: Unit = { key: "COUR-10", project: "r-quiz", title: "Couriers who lose their connection in a tunnel still see the last stops they had, with a sign that these may be old", says: "keeps the last list on the phone" };
const LAWYER: Unit = { key: "COUR-11", project: "r-quiz", title: "May a courier see the customer’s phone number?", specialist: "lawyer", says: "reads the rules on personal data in three countries" };
export const STOPS: Unit = { key: "COUR-8", project: "r-quiz", title: "Couriers see their next three stops", says: "reviews the list of stops of COUR-9", plan: [1, 5], cost: [7.2, 12.8], crew: [OFFLINE, LAWYER] };
export const RESEARCH: Unit = { key: "HELP-5", title: "Find the help pages nobody reads any more", does: "reported", program: { name: "Research", parts: 6, done: 4 } };
const RETURNS: Unit = { key: "STOC-12", title: "The count is wrong after a return", does: "finished" };
export const MAP: readonly Unit[] = [THEME, RESEARCH, STOPS, RETURNS];

const SHELVES: Unit = {
  key: "STOC-14",
  title: "Count the shelves with a phone",
  does: "reported",
  plan: [2, 6],
  cost: [5.5, 11.9],
  crew: [
    { key: "STOC-15", title: "Count a whole shelf", does: "reported", program: { name: "Tests", parts: 4, done: 1 } },
    { key: "STOC-16", title: "Work with no connection", says: "keeps the counts on the phone" },
  ],
};
export const CROWD: readonly Unit[] = [
  { ...THEME, crew: [PAGES, BASKET, EMAILS, { key: "SHOP-27", title: "The menu and the search in dark", does: "queued", says: "waits for a free place" }, { key: "SHOP-28", title: "Follow the system’s theme, and change with it at sunset" }] },
  { ...STOPS, crew: [{ key: "COUR-9", project: "r-quiz", title: "The list of stops", says: "mends what the lead found" }, OFFLINE, LAWYER, { key: "COUR-12", project: "r-quiz", title: "The map opens at the next stop", does: "reported", says: "finished, to be merged" }] },
  SHELVES,
];
export const SPECIALISTS: readonly Unit[] = [STOPS, RETURNS, { key: "SHOP-30", title: "Which tax applies to gift cards sold abroad?", specialist: "tax-advisor", does: "asks" }];
export const STATES: readonly Unit[] = [
  STOPS,
  THEME,
  { key: "SHOP-33", title: "Customers write reviews", does: "asks", plan: [0, 5], crew: [] },
  { key: "HELP-7", title: "The help pages in Spanish", does: "paused", plan: [3, 6], cost: [6.4, 15.2], crew: [{ key: "HELP-8", title: "The chapter on payment" }, { key: "HELP-9", title: "The pictures with words in them" }] },
  { ...SHELVES, does: "at-limit", plan: [4, 6], cost: [21.3, 50.7], crew: [{ key: "STOC-15", title: "Count a whole shelf", does: "reported" }] },
  { key: "SHOP-18", title: "Pay with one press", does: "tested", plan: [5, 5], cost: [14.1, 36.2], crew: [] },
];
