// The engine's answers about cards as its core gives them, and an engine that answers with them. The core's own schemas
// read these too (`engine/src/crewHost/answers.test.ts`), so an upgrade that changes a shape is seen.

import type { Engine, EngineCardTask, EngineClosedCard, WaitingLane } from "../../engine/contract.ts";
import type { EngineCard, EngineMessage, EnginePast } from "./cardShapes.ts";
import type { RunningGroup } from "./engines.ts";

export const NO_CARDS: Engine["cards"] = { closed: () => [], whole: () => undefined, taskOf: () => undefined };

/** A quarter past nine. */
export const AT = 1_790_000_000_000;
const OFFERS = ["5b1c0f7e-93d2-4c11-8a55-0b7a3c1d9e01", "a07de8c4-11f0-4b6e-9d0e-6f1f7a2b4c02", "0c44b2d9-7e3a-4f58-b1c7-2d9e8f6a5b03", "f3a91e60-28bd-4d97-a6c2-9b8d7e6f5a04", "71d5c8ab-4f02-4e3b-8c91-3a2b1c0d9f05"] as const;
const LIFECYCLE = "2f6e1b90-5c47-4a8d-9e13-7b0a6d5c4e10";

const base = { lifecycleId: LIFECYCLE, status: "ready", priority: 30 } as const;

/** A crewmate asks. */
export const FEE = {
  ...base,
  id: "card-9f2c1a7b-fee",
  taskId: "9f2c1a7b",
  author: "crewmate",
  title: "Which shipping fee?",
  meta: "crewmate",
  body: '<p>Shipping costs <strong>two ways</strong>.</p><p><img src="app-frame://images/9f2c1a7b-0123456789abcdef0123456789abcdef.png" alt="The order form"></p>',
  pictures: [{ id: "9f2c1a7b-0123456789abcdef0123456789abcdef", alt: "The order form", width: 640, height: 400, group: 0 }],
  actions: [
    { id: "weight", label: "By weight", variant: "secondary" },
    { id: "flat", label: "Flat rate", variant: "primary" },
    { id: "app-decline", label: "Decline", variant: "ghost", declines: true },
  ],
  createdAt: AT,
  offerId: OFFERS[0],
} as unknown as EngineCard;

/** Its later version, after the Owner had seen the first. */
export const FEE_CHANGED = { ...FEE, body: '<p>Shipping costs <strong>two ways</strong>.</p><p>Flat rate is simpler.</p>', pictures: undefined, offerId: OFFERS[1], changes: { at: AT + 60_000, added: 1, removed: 0, rewritten: false, marks: [48] } } as unknown as EngineCard;

/** The first mate tells. */
export const PLAN = { ...base, id: "card-fm-plan", author: "firstmate", priority: 15, title: "The week’s plan", meta: "first mate", body: "<p>Three tasks.</p>", actions: [], noteDone: { label: "Got it", restWords: "Got it" }, createdAt: AT - 1000, offerId: OFFERS[2] } as unknown as EngineCard;

/** The core's own, about a crewmate that says nothing. */
export const STUCK = { ...base, id: "card-stuck-9f2c1a7b", taskId: "9f2c1a7b", author: "host", answeredBy: "firstmate", priority: 40, title: "SHOP-9 has said nothing for 80 minutes", meta: "", body: "<p>Its last step was a search.</p>", actions: [{ id: "nudge", label: "Nudge", variant: "primary" }], createdAt: AT + 5000, offerId: OFFERS[3] } as unknown as EngineCard;

/** Withdrawn after the Owner had seen it. */
export const ENDED = { ...PLAN, id: "card-9f2c1a7b-colour", taskId: "9f2c1a7b", author: "crewmate", priority: 30, title: "Which colour?", seen: true, noteDone: { label: "Close", restWords: "Close" }, offerId: OFFERS[4], ended: { by: "crewmate", reason: "the brand has one", at: AT + 9000, line: "Its crewmate ended this card: the brand has one. Nothing on it waits on you." } } as unknown as EngineCard;

/** One whose author is still at it. */
export const NOT_YET = { ...FEE, id: "card-9f2c1a7b-early", awaiting: "close-out" } as unknown as EngineCard;

const { offerId: _offer, lifecycleId: _lifecycle, status: _status, priority: _priority, createdAt: _created, pictures: _pictures, ...feePast } = FEE;
/** The first, once the Owner chose. */
export const FEE_PAST = { ...feePast, ending: { how: "chose", at: AT + 120_000, actionId: "flat", label: "Flat rate", by: "captain" }, answers: [{ name: "anything_else", values: [], changed: true, written: "Until spring" }], messages: [] } as unknown as EnginePast;

export const SAID: EngineMessage[] = [
  { id: 41, who: "captain", text: "Is it per order?", at: AT + 20_000 },
  { id: 42, who: "crewmate", text: "Yes, per order.", at: AT + 30_000 },
];

export type FakeEngine = {
  open: EngineCard[];
  closed: (EngineClosedCard & { card: EngineCard; past: EnginePast })[];
  tasks: Record<string, EngineCardTask>;
  threads: Record<string, EngineMessage[]>;
  waiting: WaitingLane[];
  /** Every request with its arguments. */
  asked: [string, ...unknown[]][];
  /** What a request answers in place of its usual answer; it may throw. */
  answers: Record<string, (...args: unknown[]) => unknown>;
  running: RunningGroup;
};

/** The engine of a group with the projects `shop` and, in the engine alone, `gone`. */
export function fakeEngine(groupId = "g-shop", name = "Shop"): FakeEngine {
  const fake: FakeEngine = {
    open: [],
    closed: [],
    tasks: { "9f2c1a7b": { key: "SHOP-9", title: "Shipping", project: "r-shop", closed: false, works: false } },
    threads: {},
    waiting: [],
    asked: [],
    answers: {},
    running: {
      group: { id: groupId, name, projects: [{ id: "p-shop", name: "Shop", root: "Projects/shop" }] } as unknown as RunningGroup["group"],
      engine: {
        ask: (request, args) => {
          fake.asked.push([request, ...args]);
          return Promise.resolve().then(() => {
            const own = fake.answers[request];
            if (own) return own(...args);
            if (request === "inf:cards:list") return fake.open;
            if (request === "inf:cards:thread") return { cardId: args[0], messages: fake.threads[String(args[0])] ?? [] };
            if (request === "inf:conversation:state") return { busy: false };
            return { ok: true };
          });
        },
        cards: {
          closed: (limit) => fake.closed.slice(0, limit).map(({ id, at, unheard, merge }) => ({ id, at, unheard, ...(merge ? { merge } : {}) })),
          whole: (id) => fake.closed.find((each) => each.id === id),
          taskOf: (id) => fake.tasks[id],
        },
      },
      waiting: () => fake.waiting,
      projectOf: (repoId) => (repoId === "r-shop" ? "p-shop" : undefined),
      data: `Apps/pomade-crew/engine/${groupId}/.pomade/data`,
    },
  };
  return fake;
}

/** The fee card answered, as the engine has it then. */
export function answerFee(fake: FakeEngine, more: Partial<EngineClosedCard> = {}): void {
  fake.open = fake.open.filter(({ id }) => id !== FEE.id);
  fake.closed.unshift({ id: FEE.id, at: FEE_PAST.ending.at, unheard: false, ...more, card: FEE, past: FEE_PAST });
}
