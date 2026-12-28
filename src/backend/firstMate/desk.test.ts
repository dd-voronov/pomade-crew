import { expect, it, onTestFinished, vi } from "vitest";

import { tempFolder } from "../tasks.fixture.ts";
import type { HandedOver, Handover } from "./delivery.ts";
import { deskOf } from "./desk.ts";
import { type Goes, requestsIn } from "./record.ts";
import type { AgainAnswer, Routed, Router, SortAsk } from "./router.ts";

const GROUPS = [{ id: "g-bakery", name: "Bakery", projects: [] }, { id: "g-quiz", name: "QuizLab", projects: [] }, { id: "g-money", name: "Money", projects: [] }];
const [BAKERY, QUIZ, MONEY] = GROUPS.map(({ id, name }) => ({ id, name })) as [{ id: string; name: string }, { id: string; name: string }, { id: string; name: string }];
type Sorted = Awaited<ReturnType<Router["sort"]>>;
const whole = (goes: Goes) => ({ message }: SortAsk): Sorted => ({ ok: true, sorted: { requests: [{ words: message, goes }], answers: [], costUsd: 0.01 } });
const toBakery = whole({ to: BAKERY, by: "first-mate" });

/** The First Mate over an engine that keeps each `askId` once, as the real one does. `start` is a new process on the same files. */
function world() {
  const workspace = tempFolder();
  const engine = new Map<string, Handover>();
  const at = {
    sort: toBakery as (ask: SortAsk) => Sorted | Promise<Sorted>,
    again: (() => ({ ok: true, likely: [], why: "Nobody.", costUsd: 0 })) as () => Routed<AgainAnswer>,
    end: "there" as HandedOver,
    handed: [] as Handover[],
    sorts: [] as SortAsk[],
    /** The process is killed once the engine has a message, before the First Mate hears of it. */
    killed: false,
    signals: [] as AbortSignal[],
  };
  const start = () => {
    const record = requestsIn({ workspace, say: () => {} });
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
      delivery: {
        handOver: (message) => {
          at.handed.push(message);
          if (at.end === "there" && !engine.has(message.askId)) engine.set(message.askId, message);
          return at.killed ? new Promise(() => {}) : Promise.resolve(at.end);
        },
      },
      groups: () => Promise.resolve({ groups: GROUPS, ungrouped: [] }),
      knows: () => Promise.resolve({ groups: [], ungrouped: [] }),
      changed: () => {},
      say: () => {},
      triesAgainMs: 60_000,
    });
    onTestFinished(desk.stop);
    const send = (text: string): string => {
      const end = desk.send(text);
      if (end.status !== "done") throw new Error(end.reason);
      return end.message;
    };
    const states = (): string[] => desk.lines().flatMap(({ requests }) => requests.map(({ state, to }) => [state, to].filter(Boolean).join(" ")));
    return { desk, record, send, states };
  };
  return { ...at, at, engine, start };
}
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
  await vi.waitFor(() => expect(states()).toEqual(["sent g-bakery", "sent g-bakery"]));
  expect(texts(engine)).toEqual(["One", "Two"]);
  expect(at.sorts[1]?.earlier).toEqual([{ text: "One", parts: [{ words: "One", state: "sent", to: "Bakery" }] }]);
});

it("refuses a blank message and one that is too long", () => {
  const { desk } = world().start();
  expect(desk.send(" \n")).toMatchObject({ status: "refused" });
  expect(desk.send("a".repeat(20_001))).toEqual({ status: "refused", reason: "The message is over 20,000 characters." });
  expect(desk.lines()).toEqual([]);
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
  await vi.waitFor(() => expect(second.states()).toEqual(["sent g-bakery"]));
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
  await vi.waitFor(() => expect(desk.lines().map(({ stage, why }) => [stage, why])).toEqual([["waits", "Claude is signed out."], ["waits", "Claude is signed out."]]));
  expect(desk.hindrance()).toBe("Claude is signed out.");
  at.sort = toBakery;
  desk.look();
  await vi.waitFor(() => expect(texts(engine)).toEqual(["One", "Two"]));
  expect(desk.hindrance()).toBeUndefined();
  expect(desk.lines()[0]).not.toHaveProperty("why");
});

it("lets the Owner name the group: for a message that waits, for a question, and for nothing else", async () => {
  const { at, engine, start } = world();
  at.sort = () => ({ ok: false, why: "Claude is signed out." });
  const { desk, send, record, states } = start();
  const waits = send(" One ");
  await vi.waitFor(() => expect(desk.lines()[0]?.stage).toBe("waits"));
  expect(desk.pick(waits, QUIZ)).toEqual({ status: "done" });
  await vi.waitFor(() => expect([...engine.values()]).toMatchObject([{ group: QUIZ, text: "One" }]));
  at.sort = whole({ asks: { likely: ["g-quiz"], why: "Which?" } });
  send("Two");
  await vi.waitFor(() => expect(states()).toEqual(["sent g-quiz", "asks"]));
  const asked = record.requests()[1]!.id;
  expect(desk.pick(asked, MONEY)).toEqual({ status: "done" });
  await vi.waitFor(() => expect(texts(engine)).toEqual(["One", "Two"]));
  expect(record.request(asked)?.legs).toMatchObject([{ by: "owner", group: "g-money" }]);
  expect(desk.pick(asked, QUIZ)).toEqual({ status: "refused", reason: "It is with a group already." });
  expect(desk.pick("gone", QUIZ)).toMatchObject({ status: "refused" });
});

it("the Owner's own choice stands when the run it overtook answers later", async () => {
  const { at, engine, start } = world();
  let answer: (sorted: Sorted) => void = () => {};
  at.sort = () => new Promise((resolve) => (answer = resolve));
  const { desk, send, states } = start();
  const id = send("One");
  await vi.waitFor(() => expect(at.sorts).toHaveLength(1));
  desk.pick(id, QUIZ);
  // It does not wait for the run either.
  await vi.waitFor(() => expect([...engine.values()]).toMatchObject([{ group: QUIZ }]));
  answer(toBakery(at.sorts[0]!));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(states()).toEqual(["sent g-quiz"]);
  expect(engine.size).toBe(1);
});

it("goes on to the next group when one sends it back, and asks the Owner after two", async () => {
  const { at, engine, start } = world();
  at.again = () => ({ ok: true, to: QUIZ, likely: ["g-quiz"], why: "Theirs.", costUsd: 0.01 });
  const { desk, send, record, states } = start();
  send("One");
  await vi.waitFor(() => expect(states()).toEqual(["sent g-bakery"]));
  const last = (): string => record.requests()[0]!.legs.at(-1)!.askId;
  desk.sentBack(last(), "Not ours.");
  await vi.waitFor(() => expect(states()).toEqual(["sent g-quiz"]));
  at.again = () => {
    throw new Error("asked a third time");
  };
  desk.sentBack(last(), "Nor ours.");
  await vi.waitFor(() => expect(states()).toEqual(["asks"]));
  expect(desk.lines()[0]?.requests[0]).toMatchObject({ askedWhy: "Bakery and QuizLab sent it back.", tried: [{ name: "Bakery", said: "Not ours." }, { name: "QuizLab", said: "Nor ours." }] });
  expect(engine.size).toBe(2);
});

it("holds later requests back behind one its group did not get yet, for that group alone", async () => {
  const { at, engine, start } = world();
  at.end = { waits: "Its sessions start." };
  const { desk, send } = start();
  send("One");
  await vi.waitFor(() => expect(desk.lines()[0]?.requests[0]).toMatchObject({ state: "sent", waits: "Its sessions start." }));
  send("Two");
  await vi.waitFor(() => expect(desk.lines()[1]?.requests[0]?.waits).toBe("Its sessions start."));
  expect(at.handed.every(({ text }) => text === "One")).toBe(true);
  at.end = "there";
  desk.look();
  await vi.waitFor(() => expect(texts(engine)).toEqual(["One", "Two"]));
  expect(desk.lines().flatMap(({ requests }) => requests).filter(({ waits }) => waits !== undefined)).toEqual([]);
});

it("brings back to the Owner what was with a group that is gone, but not what it had taken up", async () => {
  const { start } = world();
  const { desk, send, record, states } = start();
  send("One");
  send("Two");
  await vi.waitFor(() => expect(states()).toEqual(["sent g-bakery", "sent g-bakery"]));
  record.leg(record.requests()[0]!.legs[0]!.askId, { state: "taken" });
  desk.groupsAre([QUIZ]);
  expect(states()).toEqual(["taken g-bakery", "asks"]);
  expect(desk.lines()[1]?.requests[0]).toMatchObject({ askedWhy: "The group Bakery is gone.", tried: [{ name: "Bakery" }] });
});
