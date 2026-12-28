import type { OwnShown } from "../engine/cardShapes.ts";
import { waitingOn } from "./lines.ts";
import { expect, it, onTestFinished, vi } from "vitest";

import type { EngineRequest } from "../../engine/contract.ts";
import { tempFolder } from "../tasks.fixture.ts";
import type { AnswerAsk, Answerer } from "./answer.ts";
import type { HandedOver, Handover } from "./delivery.ts";
import { deskOf } from "./desk.ts";
import { requestsIn } from "./record.ts";
import type { AgainAnswer, Router, SortAsk } from "./router.ts";
import type { Routed } from "./runs.ts";
import type { Goes } from "./shapes.ts";

const GROUPS = [{ id: "g-bakery", name: "Bakery", projects: [] }, { id: "g-quiz", name: "QuizLab", projects: [] }, { id: "g-money", name: "Money", projects: [] }];
const [BAKERY, QUIZ, MONEY] = GROUPS.map(({ id, name }) => ({ id, name })) as [{ id: string; name: string }, { id: string; name: string }, { id: string; name: string }];
type Sorted = Awaited<ReturnType<Router["sort"]>>;
const whole = (goes: Goes) => ({ message }: SortAsk): Sorted => ({ ok: true, sorted: { requests: [{ words: message, goes }], answers: [], costUsd: 0.01 } });
const toBakery = whole({ to: BAKERY, by: "first-mate" });

const TASK = { id: "t-1", key: "BAK-1", title: "Fix the shipping price", began: true };

/** The First Mate over an engine that keeps each `askId` once, as the real one does. `start` is a new process on the same files. */
function world() {
  const workspace = tempFolder();
  const engine = new Map<string, Handover>();
  const at = {
    sort: toBakery as (ask: SortAsk) => Sorted | Promise<Sorted>,
    again: (() => ({ ok: true, likely: [], why: "Nobody.", costUsd: 0 })) as () => Routed<AgainAnswer>,
    answer: ((ask) => Promise.resolve({ ok: true, answer: { reply: `On ${ask.words}`, changed: [], costUsd: 0.02 } })) as (ask: AnswerAsk) => ReturnType<Answerer["answer"]>,
    answers: [] as AnswerAsk[],
    end: "there" as HandedOver,
    handed: [] as Handover[],
    sorts: [] as SortAsk[],
    /** The process is killed once the engine has a message, before the First Mate hears of it. */
    killed: false,
    signals: [] as AbortSignal[],
    /** What the engine says of each message, by its text. */
    became: {} as Record<string, EngineRequest | "gone">,
    /** How closed tasks ended, by their id. */
    outcomes: {} as Record<string, string>,
    waiting: new Set<string>() as ReadonlySet<string>,
    isRunning: true,
    /** The leader waits since a restart. */
    isHeld: false,
    now: undefined as number | undefined,
  };
  const start = () => {
    const clock = (): number => at.now ?? Date.now();
    const record = requestsIn({ workspace, say: () => {}, now: clock });
    const desk = deskOf({
      record,
      router: {
        sort: async (ask, signal) => {
          at.sorts.push(ask);
          at.signals.push(signal);
          return at.sort(ask);
        },
        again: () => Promise.resolve(at.again()),
      },
      answerer: {
        answer: (ask) => {
          at.answers.push(ask);
          return at.answer(ask);
        },
      },
      delivery: {
        handOver: (message) => {
          at.handed.push(message);
          if (at.isHeld && message.isLeft) return Promise.resolve({ waits: "It waits for your Continue." });
          if (at.end === "there" && !engine.has(message.askId)) engine.set(message.askId, message);
          return at.killed ? new Promise(() => {}) : Promise.resolve(at.end);
        },
        tasksOf: () => [],
        callBack: () => Promise.reject(new Error("nobody called it back")),
        outcomeOf: (id) => Promise.resolve(at.outcomes[id]),
        became: (askId) => (at.isRunning ? (at.became[engine.get(askId)?.text ?? ""] ?? { state: "waiting", cards: [], tasks: [] }) : undefined),
      },
      groups: () => Promise.resolve({ groups: GROUPS, ungrouped: [] }),
      knows: () => Promise.resolve({ groups: [], ungrouped: [] }),
      waiting: () => at.waiting,
      changed: () => {},
      say: () => {},
      triesAgainMs: 60_000,
      readsAfterMs: 5,
      now: clock,
    });
    onTestFinished(desk.stop);
    const send = (text: string): string => {
      const end = desk.send(text);
      if (end.status !== "done") throw new Error(end.reason);
      return end.message;
    };
    const states = (): string[] => desk.lines.lists().requests.map(({ state, to }) => [state, to?.id].filter(Boolean).join(" ")).reverse();
    return { desk, record, send, states };
  };
  return { ...at, at, engine, start };
}
const shown = (groupId: string, cardId: string): OwnShown => ({ groupId, row: { cardId, status: "ok", state: "open", taskId: null, owner: { kind: "group", id: groupId } } }) as unknown as OwnShown;
const texts = (engine: Map<string, Handover>): string[] => [...engine.values()].map(({ text }) => text);

it("sorts messages one at a time in the order they were written, and tells the model of those before", async () => {
  const { at, engine, start } = world();
  let running = 0;
  at.sort = async (ask) => {
    running += 1;
    expect(running).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 5));
    running -= 1;
    return toBakery(ask);
  };
  const { send, states } = start();
  send("One");
  send("Two");
  await vi.waitFor(() => expect(states()).toEqual(["on-its-way g-bakery", "on-its-way g-bakery"]));
  expect(texts(engine)).toEqual(["One", "Two"]);
  expect(at.sorts.map(({ latest }) => latest)).toEqual([[], ['R-1 "One": Bakery']]);
});

it("refuses a blank message and one that is too long", () => {
  const { desk } = world().start();
  expect(desk.send(" \n")).toMatchObject({ status: "refused" });
  expect(desk.send("a".repeat(20_001))).toEqual({ status: "refused", reason: "The message is over 20,000 characters." });
  expect(desk.lines.lists().sorting).toEqual([]);
});

it("sorts a message again after a stop in the middle of its run, once", async () => {
  const { at, engine, start } = world();
  at.sort = () => new Promise(() => {});
  const first = start();
  first.send("One");
  await vi.waitFor(() => expect(at.sorts).toHaveLength(1));
  first.desk.stop();
  expect(at.signals[0]?.aborted).toBe(true);
  at.sort = toBakery;
  const second = start();
  second.desk.look();
  await vi.waitFor(() => expect(second.states()).toEqual(["on-its-way g-bakery"]));
  expect(texts(engine)).toEqual(["One"]);
  expect(at.sorts).toHaveLength(2);
});

it("hands a request over again after a stop between the engine and the record: the group has it once", async () => {
  const { at, engine, start } = world();
  at.killed = true;
  const first = start();
  first.send("One");
  await vi.waitFor(() => expect(engine.size).toBe(1));
  first.desk.stop();
  at.killed = false;
  const second = start();
  expect(second.record.requests()[0]?.legs[0]?.state).toBe("sending");
  second.desk.look();
  await vi.waitFor(() => expect(second.record.requests()[0]?.legs[0]?.state).toBe("there"));
  expect(at.handed).toHaveLength(2);
  expect(engine.size).toBe(1);
  expect(at.sorts).toHaveLength(1);
});

it("keeps every message while no model can run, and sorts them all once one can", async () => {
  const { at, engine, start } = world();
  at.sort = () => ({ ok: false, why: "Claude is signed out." });
  const { desk, send } = start();
  send("One");
  send("Two");
  await vi.waitFor(() => expect(desk.lines.lists().sorting.map(({ stage, why }) => [stage, why])).toEqual([["waits", "Claude is signed out."], ["waits", "Claude is signed out."]]));
  expect(desk.hindrance()).toBe("Claude is signed out.");
  at.sort = toBakery;
  desk.look();
  await vi.waitFor(() => expect(texts(engine)).toEqual(["One", "Two"]));
  expect(desk.hindrance()).toBeUndefined();
  expect(desk.lines.lists().sorting).toEqual([]);
});

it("lets the Owner name the group: for a message that waits and for a question, and not the group that has it", async () => {
  const { at, engine, start } = world();
  at.sort = () => ({ ok: false, why: "Claude is signed out." });
  const { desk, send, record, states } = start();
  const waits = send(" One ");
  await vi.waitFor(() => expect(desk.lines.lists().sorting[0]?.stage).toBe("waits"));
  expect(await desk.pick(waits, QUIZ)).toEqual({ status: "done" });
  await vi.waitFor(() => expect([...engine.values()]).toMatchObject([{ group: QUIZ, text: "One" }]));
  at.sort = whole({ asks: { likely: ["g-quiz"], why: "Which?" } });
  send("Two");
  await vi.waitFor(() => expect(states()).toEqual(["on-its-way g-quiz", "needs-you"]));
  const asked = record.requests()[1]!.id;
  expect(await desk.pick(asked, MONEY)).toEqual({ status: "done" });
  await vi.waitFor(() => expect(texts(engine)).toEqual(["One", "Two"]));
  expect(record.request(asked)?.legs).toMatchObject([{ by: "owner", group: "g-money" }]);
  expect(await desk.pick(asked, MONEY)).toEqual({ status: "refused", reason: "It is with this group already." });
  expect(await desk.pick("gone", QUIZ)).toMatchObject({ status: "refused" });
});

it("the Owner's own choice stands when the run it overtook answers later", async () => {
  const { at, engine, start } = world();
  let answer: (sorted: Sorted) => void = () => {};
  at.sort = () => new Promise((resolve) => (answer = resolve));
  const { desk, send, states } = start();
  const id = send("One");
  await vi.waitFor(() => expect(at.sorts).toHaveLength(1));
  void desk.pick(id, QUIZ);
  // It does not wait for the run either.
  await vi.waitFor(() => expect([...engine.values()]).toMatchObject([{ group: QUIZ }]));
  answer(toBakery(at.sorts[0]!));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(states()).toEqual(["on-its-way g-quiz"]);
  expect(engine.size).toBe(1);
});

it("goes on to the next group when one sends it back, and asks the Owner after two", async () => {
  const { at, engine, start } = world();
  at.again = () => ({ ok: true, to: QUIZ, likely: ["g-quiz"], why: "Theirs.", costUsd: 0.01 });
  const { desk, send, record, states } = start();
  send("One");
  await vi.waitFor(() => expect(states()).toEqual(["on-its-way g-bakery"]));
  const last = (): string => record.requests()[0]!.legs.at(-1)!.askId;
  desk.sentBack(last(), "Not ours.");
  await vi.waitFor(() => expect(states()).toEqual(["on-its-way g-quiz"]));
  at.again = () => {
    throw new Error("asked a third time");
  };
  desk.sentBack(last(), "Nor ours.");
  await vi.waitFor(() => expect(states()).toEqual(["needs-you"]));
  expect(desk.lines.request(record.requests()[0]!.id)).toMatchObject({ asks: { why: "Bakery and QuizLab sent it back." }, way: [{ name: "Bakery", said: "Not ours." }, { name: "QuizLab", said: "Nor ours." }] });
  expect(engine.size).toBe(2);
});

it("holds later requests back behind one its group did not get yet, for that group alone", async () => {
  const { at, engine, start } = world();
  at.end = { waits: "Its sessions start." };
  const { desk, send } = start();
  send("One");
  await vi.waitFor(() => expect(desk.lines.lists().requests[0]).toMatchObject({ state: "on-its-way", waits: "Its sessions start." }));
  send("Two");
  await vi.waitFor(() => expect(desk.lines.lists().requests[1] && desk.lines.lists().requests[0]?.waits).toBe("Its sessions start."));
  expect(at.handed.every(({ text }) => text === "One")).toBe(true);
  at.end = "there";
  desk.look();
  await vi.waitFor(() => expect(texts(engine)).toEqual(["One", "Two"]));
  expect(desk.lines.lists().requests.filter(({ waits }) => waits !== undefined)).toEqual([]);
});

it("brings back to the Owner what was with a group that is gone, but not what it had taken up", async () => {
  const { start } = world();
  const { desk, send, record, states } = start();
  send("One");
  send("Two");
  await vi.waitFor(() => expect(states()).toEqual(["on-its-way g-bakery", "on-its-way g-bakery"]));
  record.leg(record.requests()[0]!.legs[0]!.askId, { state: "taken", turn: "ended" });
  desk.groupsAre([QUIZ]);
  expect(states()).toEqual(["done g-bakery", "needs-you"]);
  expect(desk.lines.request(record.requests()[1]!.id)).toMatchObject({ asks: { why: "The group Bakery is gone." }, way: [{ name: "Bakery", is: "sent-back" }] });
});

it("shows a request as taken up once work stands under it, and without a key once its turn is over", async () => {
  const { at, start } = world();
  const { desk, record, send } = start();
  const lines = () => desk.lines.lists().requests.map(({ state, task }) => [state, task?.key]).reverse();
  send("Fix the price");
  send("What is open?");
  await vi.waitFor(() => expect(record.requests().map(({ legs }) => legs[0]?.state)).toEqual(["there", "there"]));
  at.became = { "Fix the price": { state: "heard", cards: [], tasks: [{ ...TASK, status: "active" }] }, "What is open?": { state: "heard", cards: [], tasks: [] } };
  desk.heard("g-quiz");
  desk.heard("g-bakery");
  await vi.waitFor(() => expect(lines()).toEqual([["in-work", "BAK-1"], ["in-work", undefined]]));
  expect(record.requests()[0]?.legs[0]?.tasks).toEqual([{ ...TASK, status: "active" }]);
  at.became["What is open?"] = { state: "ended", cards: [], tasks: [] };
  desk.heard("g-bakery");
  await vi.waitFor(() => expect(lines()[1]).toEqual(["done", undefined]));
  // The Owner's answer on its card began the task.
  at.became["What is open?"] = { state: "ended", cards: [], tasks: [{ ...TASK, key: "BAK-2", status: "open" }] };
  desk.heard("g-bakery");
  await vi.waitFor(() => expect(lines()[1]).toEqual(["in-work", "BAK-2"]));
});

it("shows that a request needs the Owner while a card of its leader's waits, with no task, and follows it as long as it lives", async () => {
  const { at, start } = world();
  const { desk, record, send, states } = start();
  send("What is open?");
  await vi.waitFor(() => expect(record.requests()[0]?.legs[0]?.state).toBe("there"));
  const ended = (...cards: string[]) => {
    at.became = { "What is open?": { state: "ended", cards, tasks: [] } };
    desk.heard("g-bakery");
  };
  ended("card-1");
  at.waiting = waitingOn([shown("g-bakery", "card-1")]);
  await vi.waitFor(() => expect(states()).toEqual(["needs-you g-bakery"]));
  // Another group's card can have the same id.
  at.waiting = waitingOn([shown("g-quiz", "card-1")]);
  expect(states()).toEqual(["done g-bakery"]);
  // The Owner answers a week later, and the leader asks once more.
  at.now = Date.now() + 7 * 24 * 60 * 60_000;
  ended();
  await vi.waitFor(() => expect(record.requests()[0]?.legs[0]?.cards).toEqual([]));
  ended("card-2");
  at.waiting = waitingOn([shown("g-bakery", "card-2")]);
  await vi.waitFor(() => expect(states()).toEqual(["needs-you g-bakery"]));
});

it("shows a request the Owner cancelled in the group as called back, and leaves all as it is while the engine is away", async () => {
  const { at, start } = world();
  const { desk, send, states } = start();
  send("One");
  await vi.waitFor(() => expect(states()).toEqual(["on-its-way g-bakery"]));
  at.became = { One: "gone" };
  at.isRunning = false;
  desk.heard("g-bakery");
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(states()).toEqual(["on-its-way g-bakery"]);
  at.isRunning = true;
  desk.heard("g-bakery");
  await vi.waitFor(() => expect(states()).toEqual(["called-back"]));
});

it("marks a request that was left over from before the start, until the Owner writes to that group again", async () => {
  const { at, engine, start } = world();
  at.now = 1000;
  at.end = { waits: "It is starting." };
  const first = start();
  first.send("One");
  await vi.waitFor(() => expect(at.handed).toHaveLength(1));
  expect(at.handed[0]?.isLeft).toBe(false);
  first.desk.stop();
  at.now = 2000;
  const second = start();
  second.desk.look();
  await vi.waitFor(() => expect(at.handed.at(-1)?.isLeft).toBe(true));
  // The one that waits may go on news of the group alone.
  const before = at.handed.length;
  second.desk.heard("g-quiz");
  second.desk.heard("g-bakery");
  await vi.waitFor(() => expect(at.handed.length).toBe(before + 1));
  at.end = "there";
  at.isHeld = true;
  second.send("Two");
  await vi.waitFor(() => expect(second.states()).toEqual(["on-its-way g-bakery", "on-its-way g-bakery"]));
  expect(texts(engine)).toEqual(["One", "Two"]);
  expect(at.handed.at(-2)).toMatchObject({ text: "One", isLeft: false });
});

it("counts the Owner's choice of a group as their word, however old the message is", async () => {
  const { at, start } = world();
  at.now = 1000;
  at.sort = whole({ asks: { likely: [], why: "Which?" } });
  const first = start();
  first.send("One");
  await vi.waitFor(() => expect(first.states()).toEqual(["needs-you"]));
  first.desk.stop();
  at.now = 2000;
  const second = start();
  const [request] = second.record.requests();
  expect(await second.desk.pick(request?.id ?? "", QUIZ)).toEqual({ status: "done" });
  await vi.waitFor(() => expect(at.handed).toMatchObject([{ text: "One", group: QUIZ, isLeft: false }]));
});

it("goes on reading a request while one of its tasks is open, however old, and keeps how each ended", async () => {
  const { at, start } = world();
  const { desk, record, send, states } = start();
  send("Fix the price");
  await vi.waitFor(() => expect(record.requests()[0]?.legs[0]?.state).toBe("there"));
  at.became = { "Fix the price": { state: "ended", cards: [], tasks: [{ ...TASK, status: "active" }] } };
  desk.heard("g-bakery");
  await vi.waitFor(() => expect(states()).toEqual(["in-work g-bakery"]));
  at.waiting = new Set([TASK.id]);
  expect(states()).toEqual(["needs-you g-bakery"]);
  at.waiting = new Set();
  at.now = Date.now() + 40 * 24 * 60 * 60_000;
  at.outcomes = { [TASK.id]: "Prices have two digits now." };
  at.became = { "Fix the price": { state: "ended", cards: [], tasks: [{ ...TASK, status: "done" }] } };
  desk.heard("g-bakery");
  await vi.waitFor(() => expect(record.requests()[0]?.legs[0]?.tasks).toEqual([{ ...TASK, status: "done", outcome: "Prices have two digits now." }]));
  expect(states()).toEqual(["done g-bakery"]);
  expect(desk.lines.request(record.requests()[0]!.id)).toMatchObject({ tasks: [{ key: "BAK-1", status: "done", outcome: "Prices have two digits now.", groupId: "g-bakery" }] });
});

it("ends a request whose group is gone with its work", async () => {
  const { at, start } = world();
  const { desk, record, send, states } = start();
  send("Fix the price");
  await vi.waitFor(() => expect(record.requests()[0]?.legs[0]?.state).toBe("there"));
  at.became = { "Fix the price": { state: "ended", cards: [], tasks: [{ ...TASK, status: "active" }] } };
  desk.heard("g-bakery");
  await vi.waitFor(() => expect(states()).toEqual(["in-work g-bakery"]));
  desk.groupsAre([QUIZ]);
  expect(states()).toEqual(["called-back"]);
  expect(desk.lines.request(record.requests()[0]!.id)?.way[0]?.left).toEqual(["The group Bakery is gone."]);
});
