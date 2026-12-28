// The engine's answers about cards as its core gives them, and an engine that answers with them. The core's own schemas
// read these too (`engine/src/crewHost/answers.test.ts`), so an upgrade that changes a shape is seen.

import type { AccountState } from "../../engine/api.ts";
import type { Engine, EngineCardTask, EngineClosedCard, EngineCrewFacts, LaneHeld, WaitingLane } from "../../engine/contract.ts";
import type { LeftOutFile } from "../../engine/workApi.ts";
import type { EngineCard, EngineMessage, EnginePast } from "./cardShapes.ts";
import type { RunningGroup } from "./engines.ts";
import { NO_SESSIONS } from "./sessions.fixture.ts";
import type { EngineTaskWhole } from "./taskShapes.ts";

export const NO_CARDS: Engine["cards"] = { closed: () => [], whole: () => undefined, taskOf: () => undefined, sent: () => [] };
export const NO_RECORDS: Engine["records"] = { tasks: () => [], task: () => undefined, cards: () => [], onChange: () => () => {} };

export const NOBODY: ReturnType<Engine["holding"]> = { turns: [], commands: [], merging: [], firstmate: false };

/** A quarter past nine. */
export const AT = 1_790_000_000_000;
const OFFERS = ["5b1c0f7e-93d2-4c11-8a55-0b7a3c1d9e01", "a07de8c4-11f0-4b6e-9d0e-6f1f7a2b4c02", "0c44b2d9-7e3a-4f58-b1c7-2d9e8f6a5b03", "f3a91e60-28bd-4d97-a6c2-9b8d7e6f5a04", "71d5c8ab-4f02-4e3b-8c91-3a2b1c0d9f05", "4e8a7d16-b3c5-4f29-9a60-1c2d3e4f5a06"] as const;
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
  model: "Claude Opus 5.6",
  modelEffort: "medium",
  asked: { at: AT - 60_000, text: "Count the shipping once an order" },
} as unknown as EngineCard;

/** Its later version, after the Owner had seen the first. */
export const FEE_CHANGED = { ...FEE, body: '<p>Shipping costs <strong>two ways</strong>.</p><p>Flat rate is simpler.</p>', pictures: undefined, offerId: OFFERS[1], changes: { at: AT + 60_000, added: 1, removed: 0, rewritten: false, marks: [48] } } as unknown as EngineCard;

/** It asks the Owner to take its page, the first one of its task's in `session`. */
export const signInCard = (session: string, more: { generation?: number; kept?: string } = {}): EngineCard =>
  ({
    ...base,
    id: "card-9f2c1a7b-sign-in",
    taskId: "9f2c1a7b",
    author: "crewmate",
    title: "Sign in to the shop to go on",
    meta: "crewmate",
    body: "<p>The shop needs your account, so I stopped at its sign-in page. Then I check the fee in the basket.</p>",
    attachment: { kind: "browser", label: "Open browser", taskId: "9f2c1a7b", session, generation: more.generation ?? 1, handoff: true },
    actions: [
      { id: "leave", label: "Leave waiting" },
      { id: "sign-in", label: more.kept === undefined ? "Open browser and sign in" : "Sign in myself", ...(more.kept === undefined ? { default: true } : {}), effect: { kind: "open", target: "browser" } },
      ...(more.kept === undefined ? [] : [{ id: "use-saved-sign-in", label: `Use my ${more.kept} sign-in`, default: true, effect: { kind: "open", target: "browser", savedSignIn: true } }]),
    ],
    createdAt: AT,
    offerId: OFFERS[0],
  }) as unknown as EngineCard;

/** It tells, with a button for its task's page. */
export const basketCard = (session: string): EngineCard =>
  ({ ...PLAN, id: "card-9f2c1a7b-basket", taskId: "9f2c1a7b", author: "crewmate", title: "The fee is in the basket", body: "<p>Add something and look at the sum.</p>", attachment: { kind: "browser", label: "View basket", taskId: "9f2c1a7b", session, generation: 1 } }) as unknown as EngineCard;

/** It tells, with a button for a page of its project. */
export const GAME = { ...FEE, id: "card-9f2c1a7b-game", title: "The game is ready to play", body: "<p>It keeps the score now.</p>", pictures: undefined, attachment: { kind: "page", label: "Play", taskId: "9f2c1a7b", path: "game/index.html" }, actions: [], noteDone: { label: "Got it", restWords: "Got it", closesTask: false } } as unknown as EngineCard;

/** The Group Leader tells. */
export const PLAN = { ...base, id: "card-fm-plan", author: "firstmate", priority: 15, title: "The week’s plan", meta: "Group Leader", body: "<p>Three tasks.</p>", actions: [], noteDone: { label: "Got it", restWords: "Got it", closesTask: false }, createdAt: AT - 1000, offerId: OFFERS[2] } as unknown as EngineCard;

/** The core's own, about a crewmate that says nothing. */
export const STUCK = { ...base, id: "card-stuck-9f2c1a7b", taskId: "9f2c1a7b", author: "host", answeredBy: "firstmate", priority: 40, title: "SHOP-9 has said nothing for 80 minutes", meta: "", body: "<p>Its last step was a search.</p>", actions: [{ id: "nudge", label: "Nudge", variant: "primary" }], createdAt: AT + 5000, offerId: OFFERS[3] } as unknown as EngineCard;

const MISSED = [
  { id: "a1c0ffee", text: "Which of the two shipping fees do we take for orders abroad?", at: "Sep 21, 9:12 AM" },
  { id: "b2c0ffee", text: "Tell the crewmate of the quiz to keep the old timer until I have seen the new one, please, and to send me a picture of …", at: "Sep 21, 10:56 AM" },
  { id: "c3c0ffee", text: "And the basket?", at: "Sep 21, 12:48 PM" },
];
/** The Group Leader's one notice with several messages, as the engine draws it (`answerDelivery.ts`, `noticeOf`). */
export const MISSED_MESSAGES = {
  ...base,
  id: "card-ask-a1c0ffee",
  author: "host",
  priority: 100,
  title: "Your Group Leader may have missed 3 messages",
  meta: "Group Leader",
  body: `<fieldset><legend>Which ones should be asked again?</legend>${MISSED.map(({ id, text, at }) => `<label><input type="checkbox" name="messages" value="${id}" checked required> ${text}<br><small>${at}</small></label>`).join("")}</fieldset><p>Ask again sends each ticked one once more as a new message and leaves the others. Leave it leaves them all.</p>`,
  actions: [
    { id: "ask-again", label: "Ask again", variant: "primary", default: true, effect: { kind: "host", op: "ask-again", arg: MISSED.map(({ id }) => id).join(",") } },
    { id: "leave-it", label: "Leave it" },
  ],
  createdAt: AT + 6000,
  offerId: OFFERS[3],
} as unknown as EngineCard;

/** A crewmate's finished work. */
export const MERGE = {
  ...base,
  id: "card-9f2c1a7b-merge",
  taskId: "9f2c1a7b",
  author: "crewmate",
  title: "Shipping is counted once an order",
  meta: "crewmate",
  body: "<p>An order with two parcels pays <strong>one fee</strong>.</p>",
  actions: [
    { id: "merge", label: "Merge", variant: "primary", effect: { kind: "merge", after: "close" } },
    { id: "discard", label: "Discard", variant: "ghost", effect: { kind: "settle", mode: "discard" } },
  ],
  createdAt: AT,
  offerId: OFFERS[5],
} as unknown as EngineCard;

/** Withdrawn after the Owner had seen it. */
export const ENDED = { ...PLAN, id: "card-9f2c1a7b-colour", taskId: "9f2c1a7b", author: "crewmate", priority: 30, title: "Which colour?", seen: true, noteDone: { label: "Close", restWords: "Close", closesTask: false }, offerId: OFFERS[4], ended: { by: "crewmate", reason: "the brand has one", at: AT + 9000, line: "Its crewmate ended this card: the brand has one. Nothing on it waits on you." } } as unknown as EngineCard;

/** One whose author is still at it. */
export const NOT_YET = { ...FEE, id: "card-9f2c1a7b-early", awaiting: "close-out" } as unknown as EngineCard;

const { offerId: _offer, lifecycleId: _lifecycle, status: _status, priority: _priority, createdAt: _created, pictures: _pictures, asked: _asked, ...feePast } = FEE;
/** The first, once the Owner chose. */
export const FEE_PAST = { ...feePast, ending: { how: "chose", at: AT + 120_000, actionId: "flat", label: "Flat rate", by: "captain" }, answers: [{ name: "anything_else", values: [], changed: true, written: "Until spring" }], messages: [] } as unknown as EnginePast;

export const SAID: (EngineMessage & { cardId: string })[] = [
  { cardId: FEE.id, id: 41, who: "captain", text: "Is it per order?", at: AT + 20_000 },
  { cardId: FEE.id, id: 42, who: "crewmate", text: "Yes, per order.", at: AT + 30_000 },
];

export const SIGNED_IN: AccountState = { login: { status: "signed-in", email: "user@example.com" }, signingIn: null, signInAgain: false, limits: [], problem: null, crewmates: 0 };

export type FakeEngine = {
  open: EngineCard[];
  closed: (EngineClosedCard & { card: EngineCard; past: EnginePast })[];
  tasks: Record<string, EngineCardTask>;
  threads: Record<string, EngineMessage[]>;
  waiting: WaitingLane[];
  /** Where the copies lie of what went with a line, by the card and the line's number; without one, with its answer. */
  sent: Record<string, string[]>;
  /** The copies of private files of every task. */
  leftOut: LeftOutFile[];
  /** The board; each task whole. */
  board: EngineTaskWhole[];
  /** How its tasks stand to each other, by id. */
  crew: Map<string, EngineCrewFacts>;
  /** What the Owner held or sent on: the lane, or `undefined` for the group. */
  held: [LaneHeld | "on", string | undefined][];
  account: AccountState;
  /** Every request with its arguments. */
  asked: [string, ...unknown[]][];
  /** What a request answers in place of its usual answer; it may throw. */
  answers: Record<string, (...args: unknown[]) => unknown>;
  running: RunningGroup;
};

/** The engine of a group with the projects `shop` and `quiz` and, in the engine alone, `gone`. */
export function fakeEngine(groupId = "g-shop", name = "Shop"): FakeEngine {
  const fake: FakeEngine = {
    open: [],
    closed: [],
    tasks: { "9f2c1a7b": { key: "SHOP-9", title: "Shipping", project: "r-shop", closed: false, works: false } },
    threads: {},
    waiting: [],
    sent: {},
    leftOut: [],
    board: [],
    crew: new Map(),
    held: [],
    account: SIGNED_IN,
    asked: [],
    answers: {},
    running: {
      group: { id: groupId, name, projects: [{ id: "p-shop", name: "Shop", root: "Projects/shop" }, { id: "p-quiz", name: "QuizLab", root: "Projects/quizlab" }] } as unknown as RunningGroup["group"],
      engine: {
        ask: (request, args) => {
          fake.asked.push([request, ...args]);
          return Promise.resolve().then(() => {
            const own = fake.answers[request];
            if (own) return own(...args);
            if (request === "inf:cards:list") return fake.open;
            if (request === "inf:cards:thread") return { cardId: args[0], messages: fake.threads[String(args[0])] ?? [] };
            if (request === "inf:tasks:board") return { projects: [], tasks: fake.board };
            if (request === "inf:tasks:detail") return fake.board.find(({ id }) => id === args[0]) ?? null;
            if (request === "inf:conversation:last-turn") return null;
            if (request === "inf:conversation:state") return { busy: false };
            return { ok: true };
          });
        },
        cards: {
          closed: (limit) => fake.closed.slice(0, limit).map(({ id, at, unheard, pageReturned, merge }) => ({ id, at, unheard, ...(pageReturned ? { pageReturned } : {}), ...(merge ? { merge } : {}) })),
          whole: (id) => fake.closed.find((each) => each.id === id),
          taskOf: (id) => fake.tasks[id],
          sent: (id, line) => fake.sent[line === undefined ? id : `${id}/${line}`] ?? [],
        },
        records: NO_RECORDS,
        holding: () => NOBODY,
        crew: () => fake.crew,
        // Its Group Leader is in a conversation.
        sessions: { ...NO_SESSIONS, mate: { ...NO_SESSIONS.mate, present: () => "own-1" } },
      },
      waiting: () => fake.waiting,
      projectOf: (repoId) => ({ "r-shop": "p-shop", "r-quiz": "p-quiz" })[repoId],
      pidsOf: () => [],
      data: `Apps/pomade-crew/engine/${groupId}/.pomade/data`,
      leftOut: () => fake.leftOut,
      goOn: (lane) => {
        fake.held.push(["on", lane]);
        fake.waiting = fake.waiting.filter((each) => (lane === undefined ? each.crashed || each.held : each.lane !== lane));
      },
      halt: (as, lane) => {
        fake.held.push([as, lane]);
        fake.waiting = [...fake.waiting.filter((each) => each.lane !== lane), ...(lane === undefined ? [] : [{ lane, crashed: false, held: as }])];
        return lane === undefined || fake.tasks[lane] !== undefined;
      },
    },
  };
  return fake;
}

const MINUTE = 60_000;
/** A crewmate at work, as the core's `inf:tasks:detail` tells it in what is read of it. */
export const SHIPPING: EngineTaskWhole = {
  id: "9f2c1a7b",
  kind: "work",
  key: "SHOP-9",
  title: "Shipping",
  status: "active",
  activity: "running",
  startPolicy: "when-ready",
  blockedBy: [],
  tier: "medium",
  model: "anthropic-claude/claude-opus-5-6",
  outcomeSummary: null,
  createdAt: AT - 90 * MINUTE,
  updatedAt: AT,
  startedAt: AT - 60 * MINUTE,
  closedAt: null,
  intent: { userWords: "Ask me about the fee." },
  plan: { items: [{ label: "Read how checkout adds up", short: "Checkout", state: "done" }, { label: "Two fees in one order", short: "Two fees", state: "current" }, { label: "Pictures and the merge card", short: "Pictures", state: "next" }], at: AT - MINUTE },
  said: { at: AT, text: "Now the second fee." },
  time: {
    lanes: [
      { lane: "working", spans: [{ from: AT - 60 * MINUTE, to: AT - 20 * MINUTE }], totalMs: 40 * MINUTE },
      { lane: "waiting-on-you", spans: [{ from: AT - 20 * MINUTE, to: AT - 16 * MINUTE }], totalMs: 4 * MINUTE },
      { lane: "waiting-in-line", spans: [{ from: AT - 90 * MINUTE, to: AT - 60 * MINUTE }], totalMs: 30 * MINUTE },
      { lane: "nothing-recorded", spans: [{ from: AT - 16 * MINUTE, to: AT }], totalMs: 16 * MINUTE },
    ],
  },
  reasoning: { level: "medium" },
  cost: { usd: 3.1 },
};

/** The fee card answered, as the engine has it then. */
export function answerFee(fake: FakeEngine, more: Partial<EngineClosedCard> = {}): void {
  fake.open = fake.open.filter(({ id }) => id !== FEE.id);
  fake.closed.unshift({ id: FEE.id, at: FEE_PAST.ending.at, unheard: false, ...more, card: FEE, past: FEE_PAST });
}
