import { expect, it, onTestFinished, vi } from "vitest";

import type { EngineState } from "../../engine/api.ts";
import type { EngineCalledBackTask, EngineRequest } from "../../engine/contract.ts";
import { tempFolder } from "../tasks.fixture.ts";
import { deliveryTo } from "./delivery.ts";
import { deskOf } from "./desk.ts";
import { requestsIn } from "./record.ts";
import type { AgainAsk } from "./router.ts";
import type { GroupName } from "./shapes.ts";

const [SHOP, QUIZ, MONEY] = [{ id: "g-shop", name: "Shop" }, { id: "g-quiz", name: "QuizLab" }, { id: "g-money", name: "Money" }] as const;
const all = [SHOP, QUIZ, MONEY];
const PRICE: EngineCalledBackTask = { id: "t-1", key: "SHOP-1", title: "Fix the price", is: "stops" };

/** A message in a group's engine. `inTurn`: a turn runs that may still begin a task for it. */
type Ask = { text: string; isHeard: boolean; inTurn: boolean; isBack: boolean; tasks: EngineCalledBackTask[] };
type Step = "saved" | "told" | "stopped";

/** The First Mate over three engines that keep what they have. `start` is a new process on the same files. */
function world() {
  const workspace = tempFolder();
  const engines = new Map(all.map(({ id }) => [id as string, new Map<string, Ask>()]));
  const at = {
    to: [SHOP] as GroupName[],
    again: undefined as GroupName | undefined,
    away: new Set<string>(),
    /** The process is killed right after this step. */
    killedAfter: undefined as Step | undefined,
    tried: [] as AgainAsk["tried"][],
    stopped: [] as string[],
    cancelled: 0,
    /** Runs once, after the first tasks are closed. */
    atStop: undefined as ((ask: Ask) => void) | undefined,
    /** Runs as the leader is told. */
    atPress: undefined as ((ask: Ask) => void) | undefined,
  };
  const killed = <T>(step: Step, answer: T): Promise<T> => (at.killedAfter === step ? new Promise(() => {}) : Promise.resolve(answer));
  const mateOf = (asks: Map<string, Ask>) => ({
    present: () => "s",
    take: ({ id, text }: { id: string; text: string }) => Promise.resolve(void asks.set(id, { text, isHeard: false, inTurn: false, isBack: false, tasks: [] })),
    request: (id: string): EngineRequest | undefined => {
      const ask = asks.get(id);
      return ask && { state: !ask.isHeard ? "waiting" : ask.inTurn ? "heard" : "ended", cards: [], tasks: ask.tasks.map(({ id, key, title, is }) => ({ id, key, title, status: "active", began: is !== "before" })) };
    },
    callBack: async (id: string): Promise<"cancelled" | "undoing"> => {
      if (at.killedAfter === "saved") return new Promise(() => {});
      const ask = asks.get(id);
      if (!ask?.isHeard) {
        if (asks.delete(id)) at.cancelled += 1;
        return "cancelled";
      }
      if (!ask.isBack) at.atPress?.(ask);
      ask.isBack = true;
      return killed("told", "undoing");
    },
    calledBack: (id: string) => asks.get(id)?.tasks ?? [],
    stopWork: (id: string) => {
      const ask = asks.get(id);
      if (ask) ask.tasks = ask.tasks.map((task) => (task.is === "stops" && task.key !== "SHOP-STUCK" ? (at.stopped.push(task.key), { ...task, is: "over" }) : task));
      const { atStop } = at;
      at.atStop = undefined;
      if (ask) atStop?.(ask);
      return killed("stopped", undefined);
    },
  });
  const start = (answersAfterMs = 10_000) => {
    const record = requestsIn({ workspace, say: () => {} });
    const isUp = (id: string): boolean => !at.away.has(id);
    const desk = deskOf({
      record,
      router: {
        sort: ({ message }) => Promise.resolve({ ok: true, sorted: { requests: at.to.map((to, part) => ({ words: at.to.length === 1 ? message : `${message} ${part}`, goes: { to, by: "first-mate" } })), answers: [], costUsd: 0 } }),
        again: ({ tried }) => {
          at.tried.push(tried);
          return Promise.resolve({ ok: true, likely: [], why: "Which?", costUsd: 0, ...(at.again ? { to: at.again } : {}) });
        },
      },
      answerer: { answer: () => Promise.reject(new Error("nobody asked it")) },
      delivery: deliveryTo({
        states: () => all.map(({ id: groupId, name }) => (isUp(groupId) ? { groupId, name, status: "running", waiting: [] } : { groupId, name, status: "failed", reason: "No room." }) as unknown as EngineState),
        engineOf: (id) => {
          const asks = engines.get(id);
          return asks && isUp(id) ? { engine: { ask: () => Promise.resolve(null), sessions: { mate: mateOf(asks) } } } : undefined;
        },
      }),
      groups: () => Promise.resolve({ groups: [], ungrouped: [] }),
      knows: () => Promise.resolve({ groups: [], ungrouped: [] }),
      waiting: () => new Set(),
      changed: () => {},
      say: () => {},
      readsAfterMs: 5,
      answersAfterMs,
    });
    onTestFinished(desk.stop);
    return { desk, record, line: () => desk.lines.request(record.requests()[0]?.id ?? ""), id: () => record.requests()[0]?.id ?? "" };
  };
  const asksIn = (group: GroupName): Ask[] => [...(engines.get(group.id)?.values() ?? [])];
  /** A request that the shop's leader heard, with these tasks. */
  const heard = async (tasks: EngineCalledBackTask[] = [], answersAfterMs?: number) => {
    const first = start(answersAfterMs);
    first.desk.send("Fix the price");
    await vi.waitFor(() => expect(first.record.requests()[0]?.legs[0]?.state).toBe("there"));
    const [ask] = asksIn(SHOP);
    if (!ask) throw new Error("the shop has nothing");
    Object.assign(ask, { isHeard: true, tasks });
    return { ...first, ask };
  };
  return { at, engines, start, asksIn, heard };
}

it("calls back what no group has: a message that is not sorted, a question, one that is looked for", async () => {
  const { at, start, asksIn } = world();
  const { desk, record, line, id } = start();
  const sent = desk.send("Fix the price");
  const message = sent.status === "done" ? sent.message : "";
  expect(await desk.callBack(message)).toEqual({ status: "called-back", left: [] });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(line()).toMatchObject({ words: "Fix the price", state: "called-back", way: [] });
  expect(line()).not.toHaveProperty("to");
  expect(all.flatMap(asksIn)).toEqual([]);
  // Again, by the request it is now, and it may still go to a group.
  expect(await desk.callBack(id())).toEqual({ status: "called-back", left: [] });
  expect(await desk.pick(id(), SHOP)).toEqual({ status: "done" });
  await vi.waitFor(() => expect(line()).toMatchObject({ state: "on-its-way", to: SHOP }));
  desk.sentBack(record.requests()[0]?.legs[0]?.askId ?? "", "Not ours.");
  await vi.waitFor(() => expect(line()?.state).toBe("needs-you"));
  expect(await desk.callBack(id())).toEqual({ status: "called-back", left: [] });
  expect(line()).toMatchObject({ state: "called-back", way: [{ is: "sent-back", said: "Not ours." }], asked: [{ why: "Which?" }] });
  expect(line()).not.toHaveProperty("asks");
  expect(at.cancelled).toBe(0);
  expect(await desk.callBack("gone")).toMatchObject({ status: "refused" });
});

it("takes one the leader has not heard out of its queue, and one it heard without work back from it", async () => {
  const { at, start, asksIn, heard } = world();
  const first = await heard();
  expect(await first.desk.callBack(first.id())).toEqual({ status: "called-back", left: [] });
  expect(first.ask.isBack).toBe(true);
  expect(first.line()).toMatchObject({ state: "called-back", way: [{ to: SHOP.id }] });
  first.desk.send("Fix the tax");
  await vi.waitFor(() => expect(asksIn(SHOP)).toHaveLength(2));
  await vi.waitFor(() => expect(first.record.requests()[1]?.legs[0]?.state).toBe("there"));
  expect(await first.desk.callBack(first.record.requests()[1]?.id ?? "")).toEqual({ status: "called-back", left: [] });
  expect([at.cancelled, asksIn(SHOP).length]).toEqual([1, 1]);
  first.desk.stop();
  expect(start().desk.lines.lists().requests.slice(-1).map(({ state }) => state)).toEqual(["called-back"]);
});

it("asks before it closes work, and does nothing until the Owner says so", async () => {
  const { at, heard } = world();
  const { desk, id, ask, line } = await heard([PRICE, { ...PRICE, id: "t-2", key: "SHOP-2", is: "before" }]);
  const asks = { status: "asks", tasks: [{ id: "t-1", key: "SHOP-1", title: "Fix the price" }] };
  expect(await desk.callBack(id())).toEqual(asks);
  expect(await desk.pick(id(), QUIZ)).toEqual(asks);
  expect([ask.isBack, at.stopped]).toEqual([false, []]);
  expect(line()?.state).toBe("on-its-way");
  expect(await desk.callBack(id(), true)).toEqual({ status: "called-back", left: ["SHOP-2 “Fix the price” was there before this request, so it goes on."] });
  expect([ask.isBack, at.stopped]).toEqual([true, ["SHOP-1"]]);
});

it("needs no word of the Owner where nothing would be closed, and says what it left", async () => {
  const task = (key: string, is: EngineCalledBackTask["is"]): EngineCalledBackTask => ({ id: key, key, title: "Prices", is });
  const { at, heard } = world();
  const { desk, id, line } = await heard([task("A-1", "shared"), task("A-2", "landed"), task("A-3", "merging"), task("A-4", "in-folder"), task("A-5", "finished"), task("A-6", "over")]);
  const end = await desk.callBack(id());
  expect(end).toEqual({
    status: "called-back",
    left: [
      "A-1 “Prices” is also for another message of yours, so it goes on.",
      "A-2 “Prices” has something on the main branch already, so it was left as it is.",
      "A-3 “Prices” is being merged, so it was left as it is.",
      "A-4 “Prices” works in the project’s own folder, where its changes are already, so it goes on.",
      "A-5 “Prices” was finished already.",
    ],
  });
  expect(line()?.way[0]?.left).toHaveLength(5);
  expect(at.stopped).toEqual([]);
});

it("reads the tasks after the discard, which answers nothing when it was refused", async () => {
  const { heard } = world();
  const { desk, id } = await heard([PRICE, { ...PRICE, key: "SHOP-STUCK" }]);
  expect(await desk.callBack(id(), true)).toEqual({ status: "called-back", left: ["SHOP-STUCK “Fix the price” could not be stopped."] });
});

it.each(["saved", "told", "stopped"] as const)("ends the same after a kill at the step %s, and sends it on once", async (step) => {
  const { at, start, asksIn, heard } = world();
  const first = await heard([PRICE]);
  at.killedAfter = step;
  void first.desk.pick(first.id(), QUIZ, true);
  await vi.waitFor(() => expect(first.line()).toMatchObject({ state: "called-back", callingBack: { next: QUIZ.id } }));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(asksIn(QUIZ)).toEqual([]);
  first.desk.stop();
  at.killedAfter = undefined;
  const second = start();
  second.desk.look();
  await vi.waitFor(() => expect(asksIn(QUIZ).map(({ text }) => text)).toEqual(["Fix the price"]));
  expect(at.stopped).toEqual(["SHOP-1"]);
  expect(first.ask.isBack).toBe(true);
  await vi.waitFor(() => expect(second.record.requests()[0]?.legs.map(({ state, by }) => [state, by])).toEqual([["called-back", "first-mate"], ["there", "owner"]]));
});

it("sends it on once after a kill between the end of one leg and the handover of the next", async () => {
  const { at, start, asksIn, heard } = world();
  const first = await heard([PRICE]);
  at.away.add(QUIZ.id);
  expect(await first.desk.pick(first.id(), QUIZ, true)).toEqual({ status: "done" });
  first.desk.stop();
  at.away.clear();
  const second = start();
  expect(second.record.requests()[0]?.legs.map(({ state }) => state)).toEqual(["called-back", "sending"]);
  second.desk.look();
  await vi.waitFor(() => expect(asksIn(QUIZ)).toHaveLength(1));
  expect(at.stopped).toEqual(["SHOP-1"]);
});

it("pressed twice does everything once, and both presses hear the same", async () => {
  const { at, asksIn, heard } = world();
  const { desk, id } = await heard([PRICE]);
  const ends = await Promise.all([desk.callBack(id(), true), desk.callBack(id(), true)]);
  expect(ends).toEqual([{ status: "called-back", left: [] }, { status: "called-back", left: [] }]);
  expect(await desk.callBack(id(), true)).toEqual({ status: "called-back", left: [] });
  expect(at.stopped).toEqual(["SHOP-1"]);
  expect(await desk.pick(id(), QUIZ)).toEqual({ status: "done" });
  await vi.waitFor(() => expect(asksIn(QUIZ)).toHaveLength(1));
});

it("closes a task too that the leader's turn begins while it is called back", async () => {
  const { at, heard } = world();
  const { desk, id, ask, line } = await heard([PRICE], 30);
  ask.inTurn = true;
  expect(await desk.callBack(id(), true)).toEqual({ status: "calling-back" });
  expect(line()).toMatchObject({ state: "called-back", callingBack: {} });
  ask.tasks = [...ask.tasks, { ...PRICE, id: "t-2", key: "SHOP-2" }];
  ask.inTurn = false;
  await vi.waitFor(() => expect(line()).not.toHaveProperty("callingBack"));
  expect(at.stopped).toEqual(["SHOP-1", "SHOP-2"]);
  expect(line()?.way[0]).not.toHaveProperty("left");
});

it("closes one that came while the others were being closed", async () => {
  const { at, heard } = world();
  const { desk, id } = await heard([PRICE]);
  at.atStop = (ask) => void ask.tasks.push({ ...PRICE, id: "t-2", key: "SHOP-2" });
  expect(await desk.callBack(id(), true)).toEqual({ status: "called-back", left: [] });
  expect(at.stopped).toEqual(["SHOP-1", "SHOP-2"]);
});

it("asks about a task that began at the very moment of the press, which the Owner did not know of", async () => {
  const { at, heard, asksIn } = world();
  const { desk, id, line } = await heard();
  at.atPress = (ask) => void ask.tasks.push(PRICE);
  expect(await desk.pick(id(), QUIZ)).toEqual({ status: "asks", tasks: [{ id: "t-1", key: "SHOP-1", title: "Fix the price" }] });
  expect(line()).toMatchObject({ state: "in-work", task: { key: "SHOP-1" } });
  expect([at.stopped, asksIn(QUIZ)]).toEqual([[], []]);
  expect(await desk.pick(id(), QUIZ, true)).toEqual({ status: "done" });
  expect(at.stopped).toEqual(["SHOP-1"]);
  await vi.waitFor(() => expect(line()).toMatchObject({ state: "on-its-way", to: QUIZ }));
});

it("asks while the leader's turn still runs, and goes on with the Owner's yes", async () => {
  const { at, heard } = world();
  const { desk, id, ask, line } = await heard([], 30);
  ask.inTurn = true;
  at.atPress = ({ tasks }) => void tasks.push(PRICE);
  expect(await desk.callBack(id())).toMatchObject({ status: "asks" });
  expect(await desk.callBack(id(), true)).toEqual({ status: "calling-back" });
  expect(at.stopped).toEqual(["SHOP-1"]);
  ask.inTurn = false;
  await vi.waitFor(() => expect(line()).not.toHaveProperty("callingBack"));
});

it("sends one elsewhere at once when its group's engine is away, and takes out later what that engine may have", async () => {
  const { at, engines, start, asksIn } = world();
  at.away.add(SHOP.id);
  const { desk, record, line, id } = start();
  desk.send("Fix the price");
  await vi.waitFor(() => expect(line()?.waits).toContain("No room."));
  expect(await desk.callBack(id())).toEqual({ status: "called-back", left: [] });
  expect(await desk.pick(id(), QUIZ)).toEqual({ status: "done" });
  await vi.waitFor(() => expect(line()).toMatchObject({ state: "on-its-way", to: QUIZ }));
  // A stop came between the engine and the record: the shop has it after all.
  const askId = record.requests()[0]?.legs[0]?.askId ?? "";
  engines.get(SHOP.id)?.set(askId, { text: "Fix the price", isHeard: false, inTurn: false, isBack: false, tasks: [] });
  at.away.clear();
  desk.look();
  await vi.waitFor(() => expect(record.requests()[0]?.legs.map(({ state }) => state)).toEqual(["called-back", "there"]));
  expect([asksIn(SHOP).length, asksIn(QUIZ).length]).toEqual([0, 1]);
});

it("keeps one with work until its engine runs, and asks by what it knew last", async () => {
  const { at, heard } = world();
  const { desk, id, line, record } = await heard([PRICE]);
  desk.heard(SHOP.id);
  await vi.waitFor(() => expect(line()?.task?.key).toBe("SHOP-1"));
  at.away.add(SHOP.id);
  expect(await desk.callBack(id())).toMatchObject({ status: "asks", tasks: [{ key: "SHOP-1" }] });
  expect(await desk.callBack(id(), true)).toEqual({ status: "calling-back" });
  at.away.clear();
  desk.look();
  await vi.waitFor(() => expect(record.requests()[0]?.legs[0]?.state).toBe("called-back"));
  expect(at.stopped).toEqual(["SHOP-1"]);
});

it("ends with its group, and says that nothing was stopped there", async () => {
  const { at, heard } = world();
  const { desk, id, line } = await heard([PRICE]);
  desk.heard(SHOP.id);
  await vi.waitFor(() => expect(line()?.state).toBe("in-work"));
  at.away.add(SHOP.id);
  await desk.pick(id(), QUIZ, true);
  desk.groupsAre([QUIZ, MONEY]);
  await vi.waitFor(() => expect(line()).toMatchObject({ state: "on-its-way", to: QUIZ, way: [{ left: ["The group Shop is gone, so nothing was stopped there."] }, {}] }));
});

it("calls back one part of a message and leaves the other", async () => {
  const { at, start, asksIn } = world();
  at.to = [SHOP, QUIZ];
  const { desk, record } = start();
  desk.send("Part");
  await vi.waitFor(() => expect(record.requests().map(({ legs }) => legs[0]?.state)).toEqual(["there", "there"]));
  await desk.callBack(record.requests()[0]?.id ?? "");
  expect(desk.lines.lists().requests.map(({ state }) => state)).toEqual(["on-its-way", "called-back"]);
  expect([asksIn(SHOP).length, asksIn(QUIZ).length]).toEqual([0, 1]);
});

it("does not go back by itself to a group the Owner took it from, nor count that group as one that sent it back", async () => {
  const { at, start, asksIn } = world();
  const { desk, record, id, line } = start();
  desk.send("Fix the price");
  await vi.waitFor(() => expect(asksIn(SHOP)).toHaveLength(1));
  await vi.waitFor(() => expect(record.requests()[0]?.legs[0]?.state).toBe("there"));
  await desk.pick(id(), QUIZ);
  await vi.waitFor(() => expect(record.requests()[0]?.legs[1]?.state).toBe("there"));
  // A leader's word that crosses the Owner's changes nothing.
  desk.sentBack(record.requests()[0]?.legs[0]?.askId ?? "", "Not ours.");
  expect(record.requests()[0]?.legs[0]?.state).toBe("called-back");
  at.again = MONEY;
  desk.sentBack(record.requests()[0]?.legs[1]?.askId ?? "", "Not ours.");
  await vi.waitFor(() => expect(line()).toMatchObject({ state: "on-its-way", to: MONEY }));
  expect(at.tried[0]?.map(({ group }) => group)).toEqual([QUIZ.id, SHOP.id]);
});

it("goes nowhere when the Owner calls it back after sending it elsewhere, and to the last group they named", async () => {
  const { heard, asksIn } = world();
  const { desk, id, ask, line } = await heard([], 30);
  ask.inTurn = true;
  await desk.pick(id(), QUIZ);
  expect(line()?.callingBack).toEqual({ next: QUIZ.id });
  await desk.pick(id(), MONEY);
  expect(line()?.callingBack).toEqual({ next: MONEY.id });
  expect(await desk.callBack(id())).toEqual({ status: "calling-back" });
  ask.inTurn = false;
  await vi.waitFor(() => expect(line()).not.toHaveProperty("callingBack"));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect([asksIn(QUIZ), asksIn(MONEY)]).toEqual([[], []]);
});
