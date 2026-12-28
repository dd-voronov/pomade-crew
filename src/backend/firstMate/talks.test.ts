import { expect, it, onTestFinished, vi } from "vitest";

import type { EngineState } from "../../engine/api.ts";
import type { EngineCalledBackTask } from "../../engine/contract.ts";
import { tempFolder } from "../tasks.fixture.ts";
import type { AnswerAsk, Answerer } from "./answer.ts";
import { workspaceMate } from "./mate.ts";
import type { AgainAsk, Router, SortAsk } from "./router.ts";
import type { SortedMessage } from "./shapes.ts";

const SHOP = { id: "g-shop", name: "Shop" };
const QUIZ = { id: "g-quiz", name: "QuizLab" };
const PRICE: EngineCalledBackTask = { id: "t-1", key: "SHOP-1", title: "Fix the price", is: "stops" };
type Ask = { group: string; text: string; tasks: EngineCalledBackTask[] };
type Answer = ReturnType<Answerer["answer"]>;

/** The First Mate over two groups' engines. `start` is a new process on the same files. A message with a "?" is talk. */
function world() {
  const workspace = tempFolder();
  const engine = new Map<string, Ask>();
  const at = {
    sorts: [] as SortAsk[],
    again: [] as AgainAsk[],
    asked: [] as AnswerAsk[],
    signals: [] as AbortSignal[],
    sorted: undefined as Omit<SortedMessage, "costUsd"> | undefined,
    answer: ((ask) => Promise.resolve({ ok: true, answer: { reply: `On ${ask.words ?? "a draft"}`, changed: [], costUsd: 0, ...(ask.isNew ? { title: "A title" } : {}), ...(ask.words === undefined || ask.words.includes("write") ? { draft: { text: "Bake more.", group: SHOP.id } } : {}) } })) as (ask: AnswerAsk) => Answer,
    /** Runs as the leader is told that a message is called back. */
    atPress: undefined as ((ask: Ask) => void) | undefined,
    isUp: true,
    sortsHang: false,
  };
  const router: Router = {
    sort(ask) {
      at.sorts.push(ask);
      if (at.sortsHang) return new Promise(() => {});
      const { message } = ask;
      return Promise.resolve({ ok: true, sorted: { costUsd: 0, ...(at.sorted ?? (message.includes("?") ? { requests: [], answers: [], talk: { words: message, changes: [] } } : { requests: [{ words: message, goes: { to: SHOP, by: "first-mate" } }], answers: [] })) } });
    },
    again(ask) {
      at.again.push(ask);
      return Promise.resolve({ ok: true, to: QUIZ, likely: [QUIZ.id], why: "Theirs.", costUsd: 0 });
    },
  };
  const start = () => {
    const mate = workspaceMate({
      workspace,
      isOn: true,
      router,
      answerer: {
        answer(ask, signal) {
          at.asked.push(ask);
          at.signals.push(signal);
          return at.answer(ask);
        },
      },
      groups: () => Promise.resolve({ groups: [], ungrouped: [] }),
      knows: () => Promise.resolve({ groups: [{ ...SHOP, projects: [], open: [] }], ungrouped: [] }),
      waiting: () => new Set(),
      states: () => [SHOP, QUIZ].map(({ id: groupId, name }) => ({ groupId, name, status: "running", waiting: [] }) as unknown as EngineState),
      engineOf: (group) =>
        at.isUp ? {
          engine: {
            ask: () => Promise.resolve(null),
            sessions: {
              mate: {
                present: () => "s",
                take: ({ id, text }) => Promise.resolve(void engine.set(id, { group, text, tasks: [] })),
                request: (id) => {
                  const ask = engine.get(id);
                  return ask && { state: "ended", cards: [], tasks: ask.tasks.map(({ id, key, title, is }) => ({ id, key, title, status: is === "over" ? "dropped" : "active", began: true })) };
                },
                callBack: (id) => {
                  const ask = engine.get(id);
                  if (ask) at.atPress?.(ask);
                  return Promise.resolve("undoing");
                },
                calledBack: (id) => engine.get(id)?.tasks ?? [],
                stopWork: (id) => Promise.resolve(void engine.get(id)?.tasks.forEach((task) => (task.is = "over"))),
              },
            },
          },
        } : undefined,
      changed: () => {},
      say: () => {},
    });
    onTestFinished(mate.stop);
    const kept = mate.kept;
    if (!kept) throw new Error("it is on");
    const send = (text: string, conversation?: string): string => {
      const end = mate.send(text, conversation);
      if (end.status !== "done") throw new Error(end.reason);
      return end.message;
    };
    const { lists } = kept;
    const settled = (): Promise<void> => vi.waitFor(() => expect([lists().sorting.filter(({ stage }) => stage !== "asks"), lists().conversations.filter(({ answering }) => answering)]).toEqual([[], []]));
    /** A new conversation with its first reply. */
    const talk = async (text = "Would blue be better?"): Promise<string> => {
      send(text);
      await settled();
      return lists().conversations.find(({ id }) => kept.conversation(id)?.messages[0]?.text === text)?.id ?? "";
    };
    return { mate, kept, send, settled, talk, lists };
  };
  return { at, engine, start, texts: () => [...engine.values()].map(({ group, text }) => [group, text]) };
}

it("goes on in a conversation without sorting: each message has its reply, told of those before alone", async () => {
  const { at, start } = world();
  const { kept, send, settled, talk } = start();
  const id = await talk();
  expect(kept.conversation(id)).toMatchObject({ number: 1, title: "A title", messages: [{ text: "Would blue be better?", reply: "On Would blue be better?" }], requests: [] });
  send("Make it red.", id);
  await settled();
  expect(at.sorts).toHaveLength(1);
  expect(at.asked[1]).toMatchObject({ words: "Make it red.", changes: [], isNew: false, replyBefore: "On Would blue be better?", before: "captain: Would blue be better?\nyou: On Would blue be better?", mentioned: "" });
  expect(kept.lists().requests).toEqual([]);
  expect(start().mate.send("More", "gone")).toEqual({ status: "refused", reason: "This conversation is not there any more." });
});

it("never tells one conversation of another, unless the Owner names it", async () => {
  const { at, start } = world();
  const { send, settled, talk } = start();
  await talk("Shall the secret word be PELICAN?");
  const other = await talk("Is it warm?");
  send("Fix the price");
  await settled();
  expect(JSON.stringify([at.asked[1], at.sorts])).not.toMatch(/(?<!the secret word be )PELICAN/);
  expect(JSON.stringify(at.asked[1])).not.toContain("PELICAN");
  expect(at.sorts[2]?.latest).toEqual([]);
  send("And what of C-1 and C-9?", other);
  await settled();
  expect(at.asked[2]?.mentioned).toContain("PELICAN");
  expect(at.asked[2]?.mentioned).toContain("C-9: there is no conversation with this number");
  expect(at.asked[2]?.before).not.toContain("PELICAN");
});

it("answers after a stop in the middle of a reply, once and with nothing lost", async () => {
  const { at, start } = world();
  const { answer } = at;
  let late = (_: Awaited<Answer>): void => {};
  at.answer = () => new Promise((resolve) => (late = resolve));
  const first = start();
  first.send("Would blue be better?");
  await vi.waitFor(() => expect(at.asked).toHaveLength(1));
  const [line] = first.lists().conversations;
  first.send("Or red?", line?.id);
  first.mate.stop();
  expect(at.signals[0]?.aborted).toBe(true);
  // What the stopped run still says is nobody's any more.
  late({ ok: true, answer: { reply: "Late", changed: [], costUsd: 0 } });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(first.kept.conversation(line?.id ?? "")?.messages[0]).not.toHaveProperty("reply");
  at.answer = answer;
  const second = start();
  expect(second.kept.conversation(line?.id ?? "")).toMatchObject({ answering: true, title: "Would blue be better?" });
  second.mate.look();
  await second.settled();
  expect(second.kept.conversation(line?.id ?? "")?.messages.map(({ text, reply }) => [text, reply])).toEqual([["Would blue be better?", "On Would blue be better?"], ["Or red?", "On Or red?"]]);
  expect(at.asked.map(({ words }) => words)).toEqual(["Would blue be better?", "Would blue be better?", "Or red?"]);
});

it("takes a request to its group while a reply hangs, and looks for one reply at a time", async () => {
  const { at, start, texts } = world();
  const { answer } = at;
  let goesOn = (): void => {};
  at.answer = async (ask) => {
    await new Promise<void>((resolve) => (goesOn = resolve));
    return answer(ask);
  };
  const { kept, send, lists } = start();
  send("Would blue be better?");
  await vi.waitFor(() => expect(at.asked).toHaveLength(1));
  const id = lists().conversations[0]?.id ?? "";
  send("Or red?", id);
  send("Is it warm?");
  send("Fix the price");
  await vi.waitFor(() => expect(texts()).toEqual([[SHOP.id, "Fix the price"]]));
  expect([at.asked.length, lists().sorting]).toEqual([1, []]);
  expect(kept.conversation(id)).toMatchObject({ answering: true });
  for (const words of ["Would blue be better?", "Or red?", "Is it warm?"]) {
    await vi.waitFor(() => expect(at.asked.at(-1)?.words).toBe(words));
    goesOn();
  }
  await vi.waitFor(() => expect(lists().conversations.some(({ answering }) => answering)).toBe(false));
  // The second one was told of the first one's reply.
  expect(at.asked[1]?.before).toContain("On Would blue be better?");
  expect(at.asked).toHaveLength(3);
});

it("loses neither a message nor a reply to a stop with both under way, and repeats neither", async () => {
  const { at, start, texts } = world();
  const { answer } = at;
  at.answer = () => new Promise(() => {});
  const first = start();
  first.send("Would blue be better?");
  await vi.waitFor(() => expect(at.asked).toHaveLength(1));
  at.sortsHang = true;
  first.send("Fix the price");
  await vi.waitFor(() => expect(at.sorts).toHaveLength(2));
  first.mate.stop();
  at.answer = answer;
  at.sortsHang = false;
  const { mate, settled, lists, kept } = start();
  mate.look();
  await settled();
  await vi.waitFor(() => expect(texts()).toEqual([[SHOP.id, "Fix the price"]]));
  expect([lists().requests.length, lists().conversations.length]).toEqual([1, 1]);
  expect(kept.conversation(lists().conversations[0]?.id ?? "")?.messages).toMatchObject([{ reply: "On Would blue be better?" }]);
  mate.look();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect([at.asked.length, at.sorts.length, texts().length]).toEqual([2, 3, 1]);
});

it("says why nothing can be answered, though all is sorted, and why nothing can be sorted, though all is answered", async () => {
  const { at, start } = world();
  const { answer } = at;
  at.answer = () => Promise.resolve({ ok: false, why: "The allowance is used up." });
  const { mate, send, settled, lists } = start();
  send("Would blue be better?");
  await vi.waitFor(() => expect(mate.hindrance()).toBe("The allowance is used up."));
  expect(lists().sorting).toEqual([]);
  send("Fix the price");
  await vi.waitFor(() => expect(lists().requests).toHaveLength(1));
  expect(mate.hindrance()).toBe("The allowance is used up.");
  at.answer = answer;
  mate.look();
  await settled();
  expect(mate.hindrance()).toBeUndefined();
});

it("drops the reply to a conversation that became a request meanwhile, and takes the request to its group", async () => {
  const { at, start, texts } = world();
  let answers = (): void => {};
  at.answer = () => new Promise((resolve) => (answers = () => resolve({ ok: true, answer: { reply: "Late", changed: [], costUsd: 0 } })));
  const { mate, send, lists } = start();
  send("Why is the price wrong?");
  await vi.waitFor(() => expect(at.asked).toHaveLength(1));
  expect(await mate.switchTo(lists().conversations[0]?.id ?? "", "request")).toMatchObject({ status: "done" });
  await vi.waitFor(() => expect(texts()).toEqual([[QUIZ.id, "Why is the price wrong?"]]));
  answers();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect([lists().conversations, lists().requests.length]).toEqual([[], 1]);
});

it("holds a conversation of 60 messages, and leaves out the oldest for the model alone", async () => {
  const { at, start } = world();
  const { kept, send, settled, talk } = start();
  const id = await talk("Question 0? ".padEnd(1000, "x"));
  for (let count = 1; count < 60; count += 1) send(`Question ${count}? `.padEnd(1000, "x"), id);
  await settled();
  expect(kept.conversation(id)?.messages).toHaveLength(60);
  const last = at.asked.at(-1);
  expect(last?.before.length).toBeLessThan(30_100);
  expect(last?.before).toMatch(/^\(The first \d+ messages are left out here\.\)/);
  expect(last?.before).toContain("Question 58?");
});

it("sends a draft only when the Owner does, in the words they left, and once however often", async () => {
  const { at, start, texts } = world();
  const { mate, kept, send, settled, talk, lists } = start();
  const id = await talk();
  send("Please write it", id);
  await settled();
  const first = kept.conversation(id)?.draft;
  expect(first).toMatchObject({ text: "Bake more.", groupId: SHOP.id });
  expect(lists().conversations).toMatchObject([{ draft: true }]);
  send("Please write it shorter", id);
  await settled();
  expect(at.asked.at(-1)?.draft).toEqual({ text: "Bake more.", group: "Shop" });
  const draft = kept.conversation(id)?.draft?.id ?? "";
  expect(draft).not.toBe(first?.id);
  expect(mate.sendDraft(id, first?.id ?? "", "Old", QUIZ)).toEqual({ status: "refused", reason: "This draft is not there any more." });
  expect(mate.sendDraft(id, draft, " \n", QUIZ)).toMatchObject({ status: "refused" });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(texts()).toEqual([]);
  const words = "Bake less.\n\n  On Mondays  only — «да»";
  const sent = mate.sendDraft(id, draft, words, QUIZ);
  expect(sent).toMatchObject({ status: "done" });
  expect(mate.sendDraft(id, draft, words, QUIZ)).toEqual(sent);
  await vi.waitFor(() => expect(texts()).toEqual([[QUIZ.id, words]]));
  mate.stop();
  // Also after a stop that came before the screen heard of it.
  const second = start();
  expect(second.mate.sendDraft(id, draft, words, QUIZ)).toEqual(sent);
  second.mate.look();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(texts()).toHaveLength(1);
  expect(second.kept.conversation(id)).toMatchObject({ requests: [{ number: 1 }] });
  expect(second.kept.conversation(id)).not.toHaveProperty("draft");
  expect(second.lists().requests).toMatchObject([{ from: { id, number: 1 } }]);
});

it("writes a draft on the button too, also after a stop, and drops one", async () => {
  const { at, start, texts } = world();
  const first = start();
  const id = await first.talk();
  const { answer } = at;
  at.answer = () => new Promise(() => {});
  expect(first.mate.draft(id)).toEqual({ status: "done" });
  expect(first.kept.conversation(id)).toMatchObject({ drafting: true });
  first.mate.stop();
  at.answer = answer;
  const { mate, kept } = start();
  mate.look();
  await vi.waitFor(() => expect(kept.conversation(id)?.draft).toMatchObject({ text: "Bake more." }));
  expect(at.asked.at(-1)?.words).toBeUndefined();
  expect(kept.conversation(id)).not.toHaveProperty("drafting");
  expect(kept.conversation(id)?.messages).toHaveLength(1);
  expect(mate.dropDraft(id)).toEqual({ status: "done" });
  expect(kept.conversation(id)).not.toHaveProperty("draft");
  expect(texts()).toEqual([]);
  expect(mate.draft("gone")).toMatchObject({ status: "refused" });
});

it("asks which of the two a message is, and the switch is the answer", async () => {
  const { at, start, texts } = world();
  const { mate, kept, send, settled, lists } = start();
  at.sorted = { requests: [], answers: [], unsure: { words: "Blue buttons", why: "Now?" } };
  const [one, two] = [send("Blue buttons"), send("Blue buttons")];
  await settled();
  expect(lists().sorting).toMatchObject([{ id: two, stage: "asks", why: "Now?" }, { id: one, stage: "asks" }]);
  const request = await mate.switchTo(one, "request");
  await vi.waitFor(() => expect(texts()).toEqual([[QUIZ.id, "Blue buttons"]]));
  expect(at.again).toMatchObject([{ words: "Blue buttons", tried: [] }]);
  expect(request).toEqual({ status: "done", id: lists().requests[0]?.id });
  const talk = await mate.switchTo(two, "conversation");
  expect(talk).toEqual({ status: "done", id: lists().conversations[0]?.id });
  await settled();
  expect(lists().sorting).toEqual([]);
  expect(kept.conversation(lists().conversations[0]?.id ?? "")).toMatchObject({ message: two, messages: [{ text: "Blue buttons", reply: "On Blue buttons" }] });
});

it("switches a conversation to a request while it holds one message of the Owner's and none came from it", async () => {
  const { at, start, texts } = world();
  const { mate, kept, send, settled, talk, lists } = start();
  const id = await talk("Why is the price wrong?");
  expect(await mate.switchTo(id, "request")).toMatchObject({ status: "done" });
  await vi.waitFor(() => expect(texts()).toEqual([[QUIZ.id, "Why is the price wrong?"]]));
  expect(kept.conversation(id)).toBeUndefined();
  expect(lists().requests).toHaveLength(1);
  const long = await talk("Would red be better?");
  send("Or green?", long);
  await settled();
  expect(await mate.switchTo(long, "request")).toMatchObject({ status: "refused", reason: expect.stringContaining("more than one message") as string });
  const drafted = await talk("Can you write it?");
  mate.sendDraft(drafted, kept.conversation(drafted)?.draft?.id ?? "", "Bake.", SHOP);
  expect(await mate.switchTo(drafted, "request")).toMatchObject({ status: "refused", reason: "A request came from this conversation already." });
  expect(at.again).toHaveLength(1);
});

it("switches a request to a conversation by calling it back, and asks before it closes work", async () => {
  const { start, engine, texts } = world();
  const { mate, kept, send, settled, lists } = start();
  send("Fix the price");
  await vi.waitFor(() => expect(texts()).toHaveLength(1));
  await vi.waitFor(() => expect(lists().requests[0]?.state).toBe("done"));
  const id = lists().requests[0]?.id ?? "";
  const [ask] = engine.values();
  ask?.tasks.push({ ...PRICE });
  expect(await mate.switchTo(id, "conversation")).toEqual({ status: "asks", tasks: [{ id: "t-1", key: "SHOP-1", title: "Fix the price" }] });
  expect(lists().conversations).toEqual([]);
  const end = await mate.switchTo(id, "conversation", true);
  expect(ask?.tasks).toMatchObject([{ is: "over" }]);
  expect(end).toEqual({ status: "done", id: lists().conversations[0]?.id });
  expect(await mate.switchTo(id, "conversation", true)).toEqual(end);
  await settled();
  expect(kept.request(id)).toMatchObject({ state: "called-back", became: { number: 1 } });
  expect(lists().conversations).toMatchObject([{ title: "A title" }]);
  expect(kept.conversation(lists().conversations[0]?.id ?? "")?.messages).toMatchObject([{ text: "Fix the price" }]);
  expect(await mate.pick(id, QUIZ)).toEqual({ status: "refused", reason: "It goes on as the conversation C-1." });
  // And back: the first one is a plain request that was called back again.
  await mate.switchTo(lists().conversations[0]?.id ?? "", "request");
  expect(kept.request(id)).not.toHaveProperty("became");
});

it("asks about a task that the leader begins at the very moment of the switch", async () => {
  const { at, start, texts } = world();
  const { mate, send, lists } = start();
  send("Fix the price");
  await vi.waitFor(() => expect(texts()).toHaveLength(1));
  await vi.waitFor(() => expect(lists().requests[0]?.state).toBe("done"));
  at.atPress = ({ tasks }) => void (tasks.length === 0 && tasks.push({ ...PRICE }));
  const id = lists().requests[0]?.id ?? "";
  expect(await mate.switchTo(id, "conversation")).toMatchObject({ status: "asks", tasks: [{ key: "SHOP-1" }] });
  expect([lists().conversations, lists().requests[0]?.state]).toEqual([[], "in-work"]);
  expect(await mate.switchTo(id, "conversation", true)).toMatchObject({ status: "done" });
  expect(lists().conversations).toHaveLength(1);
});

it("begins the conversation once after a stop in the middle of the switch", async () => {
  const { at, start, texts } = world();
  const first = start();
  first.send("Fix the price");
  await vi.waitFor(() => expect(texts()).toHaveLength(1));
  await vi.waitFor(() => expect(first.lists().requests[0]?.state).toBe("done"));
  at.isUp = false;
  const id = first.lists().requests[0]?.id ?? "";
  expect(await first.mate.switchTo(id, "conversation")).toEqual({ status: "calling-back" });
  expect(first.lists().requests[0]?.callingBack).toEqual({ becomes: "conversation" });
  first.mate.stop();
  at.isUp = true;
  const second = start();
  second.mate.look();
  await vi.waitFor(() => expect(second.lists().conversations).toHaveLength(1));
  expect(second.kept.request(id)?.became?.id).toBe(second.lists().conversations[0]?.id);
});

it("gives a leader what a request of its group mentions and the conversation it came from, and other leaders nothing", async () => {
  const { at, start } = world();
  const { mate, kept, send, settled, talk } = start();
  await talk("Is PELICAN a good name?");
  const id = await talk("Can you write it down?");
  at.isUp = false;
  mate.sendDraft(id, kept.conversation(id)?.draft?.id ?? "", "As in C-1 and R-44, bake more.", SHOP);
  const beside = mate.besideIn(SHOP.id);
  expect(beside).toContain(`Beside message ${mate.openIn(SHOP.id)[0]}:\n> C-2, a conversation`);
  for (const each of ["First Mate: On Can you write it down?", "PELICAN", "R-44: there is no request with this number"]) expect(beside).toContain(each);
  expect(beside.length).toBeLessThan(8200);
  expect(mate.besideIn(QUIZ.id)).toBe("");
  send("Fix the price");
  await settled();
  expect(mate.openIn(SHOP.id)).toHaveLength(2);
  expect(mate.besideIn(SHOP.id)).toBe(beside);
});

it("finds requests and conversations by number and by words", async () => {
  const { start } = world();
  const { kept, send, settled, talk } = start();
  await talk("Is blue better?");
  send("Paint it blue");
  await settled();
  const found = (text: string): string[] => {
    const { requests, conversations } = kept.find(text);
    return [...requests.map(({ number }) => `R-${number}`), ...conversations.map(({ number }) => `C-${number}`)];
  };
  expect(["", "BLUE", "paint blue", "title", "1", "R-1", "c-1", "C-7", "green"].map(found)).toEqual([["R-1", "C-1"], ["R-1", "C-1"], ["R-1"], ["C-1"], ["R-1", "C-1"], ["R-1"], ["C-1"], [], []]);
});
