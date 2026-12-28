import { expect, it, onTestFinished, vi } from "vitest";

import type { EngineRequest } from "../../engine/contract.ts";
import { tempFolder } from "../tasks.fixture.ts";
import type { AnswerAsk, Answerer } from "./answer.ts";
import type { HandedOver, Handover } from "./delivery.ts";
import { deskOf } from "./desk.ts";
import { type Goes, requestsIn } from "./record.ts";
import type { AgainAnswer, Router, SortAsk } from "./router.ts";
import type { Routed } from "./runs.ts";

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
    answer: ((ask) => Promise.resolve({ ok: true, answer: { reply: `On ${ask.words.join()}`, changed: [], costUsd: 0.02 } })) as (ask: AnswerAsk) => ReturnType<Answerer["answer"]>,
    answers: [] as AnswerAsk[],
    end: "there" as HandedOver,
    handed: [] as Handover[],
    sorts: [] as SortAsk[],
    /** The process is killed once the engine has a message, before the First Mate hears of it. */
    killed: false,
    signals: [] as AbortSignal[],
    /** What the engine says of each message, by its text. */
    became: {} as Record<string, EngineRequest | "gone">,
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
        became: (askId) => (at.isRunning ? (at.became[engine.get(askId)?.text ?? ""] ?? { state: "waiting", tasks: [] }) : undefined),
      },
      groups: () => Promise.resolve({ groups: GROUPS, ungrouped: [] }),
      knows: () => Promise.resolve({ groups: [], ungrouped: [] }),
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

it("lets the Owner name the group: for a message that waits and for a question, and not the group that has it", async () => {
  const { at, engine, start } = world();
  at.sort = () => ({ ok: false, why: "Claude is signed out." });
  const { desk, send, record, states } = start();
  const waits = send(" One ");
  await vi.waitFor(() => expect(desk.lines()[0]?.stage).toBe("waits"));
  expect(await desk.pick(waits, QUIZ)).toEqual({ status: "done" });
  await vi.waitFor(() => expect([...engine.values()]).toMatchObject([{ group: QUIZ, text: "One" }]));
  at.sort = whole({ asks: { likely: ["g-quiz"], why: "Which?" } });
  send("Two");
  await vi.waitFor(() => expect(states()).toEqual(["sent g-quiz", "asks"]));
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

it("shows a request as taken up once work stands under it, and without a key once its turn is over", async () => {
  const { at, start } = world();
  const { desk, record, send } = start();
  const lines = () => desk.lines().map(({ requests: [request] }) => [request?.state, request?.task?.key]);
  send("Fix the price");
  send("What is open?");
  await vi.waitFor(() => expect(record.requests().map(({ legs }) => legs[0]?.state)).toEqual(["there", "there"]));
  at.became = { "Fix the price": { state: "heard", tasks: [{ ...TASK, status: "active" }] }, "What is open?": { state: "heard", tasks: [] } };
  desk.heard("g-quiz");
  desk.heard("g-bakery");
  await vi.waitFor(() => expect(lines()).toEqual([["taken", "BAK-1"], ["sent", undefined]]));
  expect(record.requests()[0]?.legs[0]?.tasks).toEqual([TASK]);
  at.became["What is open?"] = { state: "ended", tasks: [] };
  desk.heard("g-bakery");
  await vi.waitFor(() => expect(lines()[1]).toEqual(["taken", undefined]));
  // The Owner's answer on its card began the task.
  at.became["What is open?"] = { state: "ended", tasks: [{ ...TASK, key: "BAK-2", status: "open" }] };
  desk.heard("g-bakery");
  await vi.waitFor(() => expect(lines()[1]).toEqual(["taken", "BAK-2"]));
});

it("shows a request the Owner cancelled in the group as called back, and leaves all as it is while the engine is away", async () => {
  const { at, start } = world();
  const { desk, send, states } = start();
  send("One");
  await vi.waitFor(() => expect(states()).toEqual(["sent g-bakery"]));
  at.became = { One: "gone" };
  at.isRunning = false;
  desk.heard("g-bakery");
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(states()).toEqual(["sent g-bakery"]);
  at.isRunning = true;
  desk.heard("g-bakery");
  await vi.waitFor(() => expect(states()).toEqual(["called-back g-bakery"]));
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
  await vi.waitFor(() => expect(second.states()).toEqual(["sent g-bakery", "sent g-bakery"]));
  expect(texts(engine)).toEqual(["One", "Two"]);
  expect(at.handed.at(-2)).toMatchObject({ text: "One", isLeft: false });
});

it("counts the Owner's choice of a group as their word, however old the message is", async () => {
  const { at, start } = world();
  at.now = 1000;
  at.sort = whole({ asks: { likely: [], why: "Which?" } });
  const first = start();
  first.send("One");
  await vi.waitFor(() => expect(first.states()).toEqual(["asks"]));
  first.desk.stop();
  at.now = 2000;
  const second = start();
  const [request] = second.record.requests();
  expect(await second.desk.pick(request?.id ?? "", QUIZ)).toEqual({ status: "done" });
  await vi.waitFor(() => expect(at.handed).toMatchObject([{ text: "One", group: QUIZ, isLeft: false }]));
});

it("answers what is for the First Mate itself after all that is for a group, with the messages before it", async () => {
  const { at, engine, start } = world();
  const { desk, send, record } = start();
  at.sort = (ask) => (ask.message === "One" ? toBakery(ask) : { ok: true, sorted: { requests: [], answers: [], toMe: [ask.message], changes: ["CAPTAIN.md"], costUsd: 0.01 } });
  let answer: (end: Awaited<ReturnType<Answerer["answer"]>>) => void = () => {};
  at.answer = () => new Promise((resolve) => (answer = resolve));
  send("What lies in Recipes?");
  send("One");
  await vi.waitFor(() => expect(at.answers).toHaveLength(1));
  expect(texts(engine)).toEqual(["One"]);
  expect(desk.lines()[0]).toMatchObject({ stage: "sorted", answering: true });
  expect(desk.lines()[0]).not.toHaveProperty("reply");
  answer({ ok: true, answer: { reply: "Bread.", changed: ["CAPTAIN.md"], costUsd: 0.02 } });
  await vi.waitFor(() => expect(desk.lines()[0]).toMatchObject({ reply: "Bread.", changed: ["CAPTAIN.md"] }));
  expect(desk.lines()[0]).not.toHaveProperty("answering");
  expect(record.messages()[0]?.costUsd).toBe(0.03);
  send("And the second one?");
  await vi.waitFor(() => expect(at.answers).toHaveLength(2));
  expect(at.answers[1]).toMatchObject({ words: ["And the second one?"], changes: ["CAPTAIN.md"], groups: GROUPS, earlier: [{ text: "What lies in Recipes?", reply: "Bread." }, { text: "One" }] });
});

it("finds an answer again after a stop in the middle, and once a model can run", async () => {
  const { at, start } = world();
  at.sort = ({ message }) => ({ ok: true, sorted: { requests: [], answers: [], toMe: [message], costUsd: 0 } });
  const found = at.answer;
  at.answer = () => new Promise(() => {});
  const first = start();
  first.send("Why?");
  await vi.waitFor(() => expect(at.answers).toHaveLength(1));
  first.desk.stop();
  at.answer = () => Promise.resolve({ ok: false, why: "Claude is signed out." });
  const second = start();
  second.desk.look();
  await vi.waitFor(() => expect(second.desk.hindrance()).toBe("Claude is signed out."));
  expect(second.desk.lines()[0]).toMatchObject({ answering: true });
  at.answer = found;
  second.desk.look();
  await vi.waitFor(() => expect(second.desk.lines()[0]).toMatchObject({ reply: "On Why?" }));
  expect(second.desk.hindrance()).toBeUndefined();
  expect(at.sorts).toHaveLength(1);
});
