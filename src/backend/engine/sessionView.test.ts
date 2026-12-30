import type { JsonValue } from "pomade-kit/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SESSION_METHODS, type SessionAnswer } from "../../engine/sessionApi.ts";
import type { EngineCrewFacts, EngineInside, EngineSessions } from "../../engine/contract.ts";
import { MATES_CHANGED, type PastConversation } from "../../mates/api.ts";
import { NO_SESSIONS } from "./sessions.fixture.ts";
import { sessionFiles } from "./sessionFiles.ts";
import { sessionView } from "./sessionView.ts";

const GROUP = { id: "g-quiz", name: "Quiz", projects: [{ id: "quizlab", name: "QuizLab", root: "Projects/QuizLab" }] };
const KEY = { groupId: "g-quiz", lane: "t-1" };
const TASK = { title: "Theme toggle", projectId: "proj-r-1", status: "active", activity: "idle", waitingCardId: null, flags: { needsYou: false }, cards: [], delivery: null };

type Ask = (request: string, args: readonly unknown[]) => unknown;
/** An engine that answers what `over` does not. */
function stand(over: Ask = () => undefined, sessions: EngineSessions = NO_SESSIONS, starting = false, crew: Record<string, EngineCrewFacts> = {}) {
  const asked: [string, readonly unknown[]][] = [];
  const answers: Record<string, unknown> = {
    "inf:tasks:detail": TASK,
    "inf:repos:list": [{ id: "r-1", path: "/ws/Projects/QuizLab" }],
    "inf:tasks:crewmate:live": { text: "", since: null },
    "inf:tasks:crewmate": { earlier: 0, lines: [{ kind: "said", id: "l", at: 1, text: "Hello." }], revision: "r1" },
    "inf:task:steer": { ok: true },
    "inf:task:interrupt": { ok: true },
  };
  const said: string[] = [];
  const cards = { sent: () => [], closed: () => [], whole: () => undefined, taskOf: () => ({ key: "QUIZ-1", title: "Theme toggle", project: "r-1", closed: false, works: true }) };
  const ended: [string, number][] = [];
  const inFiles = new Map<string, PastConversation>();
  const ask = (request: string, args: readonly unknown[]): Promise<unknown> => {
    asked.push([request, args]);
    return Promise.resolve().then(() => over(request, args) ?? answers[request]);
  };
  const view = sessionView({ workspace: "/ws", files: sessionFiles(), engineOf: (id) => (id === GROUP.id ? { group: GROUP, engine: { ask, sessions, cards, crew: () => new Map(Object.entries(crew)) } } : undefined), engines: () => ({ running: [GROUP.id], starting }), written: { sessions: () => [...inFiles.keys()], list: () => [...inFiles.values()] }, ended: (...one) => void ended.push(one), say: (words) => void said.push(words) });
  const call = async (method: string, params: object): Promise<unknown> => view.handlers[method]?.(params as JsonValue, undefined as never);
  const read = (params: object = KEY): Promise<SessionAnswer> => call(SESSION_METHODS.read, params) as Promise<SessionAnswer>;
  return { view, asked, said, ended, inFiles, call, read };
}

describe("a crewmate's session", () => {
  it("is read with the name of its task, its project in Pomade and its lines", async () => {
    expect(await stand().read()).toMatchObject({ status: "ok", title: "Theme toggle", project: { id: "quizlab", name: "QuizLab" }, standing: "idle", lines: { from: 0, revision: "r1", lines: [{ text: "Hello." }] } });
  });

  it.each([
    ["working", { activity: "running" }],
    ["waiting", { waitingCardId: "card-1" }],
    ["paused", { activity: "running", browser: { state: "open", control: "captain" } }],
    ["closed", { status: "done", waitingCardId: "card-1" }],
  ])("stands %s", async (standing, change) => {
    const { read } = stand((request) => (request === "inf:tasks:detail" ? { ...TASK, ...change } : undefined));
    expect(await read()).toMatchObject({ standing });
  });

  it("names what the caller holds, and says that nothing moved", async () => {
    const { read, asked } = stand((request) => (request === "inf:tasks:crewmate" ? { unchanged: true, revision: "r1" } : undefined));
    expect(await read({ ...KEY, held: "r1" })).toMatchObject({ lines: null });
    expect(asked).toContainEqual(["inf:tasks:crewmate", ["t-1", "r1"]]);
  });

  it("tells one that is not there from one whose lines cannot be read", async () => {
    expect(await stand().read({ groupId: "g-gone", lane: "t-1" })).toEqual({ status: "missing" });
    const fails = (which: string, words: string) => stand((request) => (request === which ? Promise.reject(new Error(words)) : undefined));
    expect(await fails("inf:tasks:detail", "Unknown task t-1").read()).toEqual({ status: "missing" });
    const unread = fails("inf:tasks:crewmate", "EACCES");
    expect(await unread.read()).toMatchObject({ status: "ok", lines: "unread" });
    expect(unread.said).toHaveLength(1);
  });

  it("takes words and files, gives the engine's reason for a refusal, and keeps the files for another try", async () => {
    let ok = false;
    const { call, asked } = stand((request) => (request === "inf:task:steer" && !ok ? { ok: false, text: "This task is closed." } : undefined));
    expect(await call(SESSION_METHODS.send, { ...KEY, text: "Go on" })).toEqual({ status: "refused", reason: "This task is closed." });
    expect(asked.at(-1)).toEqual(["inf:task:steer", ["t-1", "Go on"]]);
    await call(SESSION_METHODS.file, { ...KEY, id: "f", at: 0, data: "YQ==" });
    const words = { ...KEY, text: "", files: [{ id: "f", name: "a.txt" }] };
    await call(SESSION_METHODS.send, words);
    ok = true;
    expect(await call(SESSION_METHODS.send, words)).toEqual({ status: "done" });
    expect(asked.at(-1)).toEqual(["inf:task:steer", ["t-1", "", { attachedFiles: [{ name: "a.txt", data: "YQ==" }] }]]);
    await expect(call(SESSION_METHODS.send, words)).rejects.toThrow("did not arrive");
    await expect(call(SESSION_METHODS.send, { ...KEY, text: "" })).rejects.toThrow();
  });

  it("ends its turn", async () => {
    const { call, asked } = stand();
    expect(await call(SESSION_METHODS.interrupt, KEY)).toEqual({ status: "done" });
    expect(asked).toEqual([["inf:task:interrupt", ["t-1"]]]);
  });
});

// The Owner's ask: how full the context is, and who started the agent, seen while its session is open.
describe("what the line under the box is told", () => {
  const COUNT = { model: "claude-opus-5-5", total: 90_000, max: 200_000 };
  const RECORD = { ...TASK, model: "anthropic-claude/claude-opus-5-6", reasoning: { level: "medium" }, cost: { usd: 14.1 } };
  const detail = (over: object) => (request: string) => (request === "inf:tasks:detail" ? { ...RECORD, ...over } : undefined);

  it("is a crewmate's model, effort, cost and starter at once, and its context once it is counted, which is told as a change", async () => {
    let counted: (count: typeof COUNT) => void = () => undefined;
    const count = vi.fn(() => new Promise<typeof COUNT>((resolve) => (counted = resolve)));
    const facts = { started: { is: "lead", task: { id: "t-0", key: "QUIZ-0", title: "Themes" } } } as unknown as EngineCrewFacts;
    const { view, read } = stand(detail({}), { ...NO_SESSIONS, count }, false, { "t-1": facts });
    const publish = vi.fn(() => Promise.resolve());
    view.connected({ events: { publish } } as never);
    const known = { model: "claude-opus-5-6", effort: "medium", costUsd: 14.1, started: { is: "lead", task: { key: "QUIZ-0" } } };
    expect(await read()).toMatchObject({ agent: { ...known, context: null } });
    counted(COUNT);
    await vi.waitFor(() => expect(publish.mock.calls).toEqual([["session.changed", KEY]]));
    expect(await read()).toMatchObject({ agent: { ...known, context: { total: 90_000, max: 200_000 } } });
    expect(count).toHaveBeenCalledTimes(1);
  });

  it("is counted anew when its agent ends, and not again after that", async () => {
    vi.useFakeTimers();
    try {
      let status = "active";
      const count = vi.fn(() => Promise.resolve(COUNT));
      const { read } = stand((request) => detail({ status })(request), { ...NO_SESSIONS, count });
      await read();
      status = "done";
      await vi.advanceTimersByTimeAsync(1100);
      await read();
      expect(count).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(await read()).toMatchObject({ standing: "closed", agent: { context: { total: 90_000 } } });
      expect(count).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("is a Group Leader's context and model by the count, and the id of its session for what only the Agents app knows", async () => {
    const count = vi.fn(() => Promise.resolve(COUNT));
    const { read } = stand(undefined, { ...NO_SESSIONS, count, mate: { ...NO_SESSIONS.mate, present: () => "s-now", read: () => ({ earlier: 0, lines: [], revision: "r1" }) } });
    const mate = { groupId: "g-quiz", lane: "firstmate" };
    await read(mate);
    expect(await read(mate)).toMatchObject({ agent: { context: { total: 90_000, max: 200_000 }, model: "claude-opus-5-5", costUsd: null, session: "s-now" } });
    await read({ ...mate, past: "s-old" });
    expect(await read({ ...mate, past: "s-old" })).toMatchObject({ agent: { context: { total: 90_000 }, session: "s-old" } });
    expect(count.mock.calls).toEqual([["firstmate", undefined], ["firstmate", "s-old"]]);
  });
});

describe("what is inside a session", () => {
  const FOUND: EngineInside = { session: "s", folder: null, opening: { at: 1, preset: false, pieces: [{ from: { kind: "role" }, text: "Plan." }] }, told: [], tools: null, client: null, usage: null, full: null, reads: [] };
  const asked: unknown[] = [];
  const sessions: EngineSessions = { ...NO_SESSIONS, inside: (lane, past) => (asked.push([lane, past]), Promise.resolve(lane === "t-none" ? undefined : FOUND)) };

  it("is read of the engine for the session asked for, and asks its agent nothing", async () => {
    const { call, asked: requests } = stand(undefined, sessions);
    expect(await call(SESSION_METHODS.inside, { groupId: "g-quiz", lane: "firstmate", past: "s-old" })).toMatchObject({ status: "ok", opening: { parts: [{ title: "What a Group Leader does", text: "Plan." }] } });
    expect(requests).toEqual([]);
    expect(await call(SESSION_METHODS.inside, KEY)).toMatchObject({ status: "ok", opening: { parts: [{ title: "What a crewmate does" }] } });
    expect(requests.map(([request]) => request)).toEqual(["inf:tasks:detail", "inf:repos:list"]);
    expect(await call(SESSION_METHODS.inside, { ...KEY, lane: "t-none" })).toEqual({ status: "missing" });
    expect(asked).toEqual([["firstmate", "s-old"], ["t-1", undefined], ["t-none", undefined]]);
  });
});

describe("a Group Leader's session", () => {
  const LINES = { earlier: 0, lines: [{ kind: "said", id: "l", at: 1, text: "Planned." }], revision: "r1" };
  const sessions: EngineSessions = {
    ...NO_SESSIONS,
    ownerOf: (session) => ({ "s-crew": { lane: "t-1" }, "s-old": { lane: "firstmate", past: "s-old" } })[session],
    mate: { ...NO_SESSIONS.mate, live: () => ({ busy: true, text: "Now", since: 5 }), read: (past) => (past === "s-none" ? undefined : LINES), past: () => [{ id: "s-old", startedAt: 1, endedAt: 2, about: "Plan the shelf" }] },
  };
  const MATE = { groupId: "g-quiz", lane: "firstmate" };

  it("is read as it goes, and one that ended as closed", async () => {
    const { read } = stand(undefined, sessions);
    expect(await read(MATE)).toMatchObject({ standing: "working", live: "Now", lines: { lines: [{ text: "Planned." }] } });
    expect(await read({ ...MATE, past: "s-old" })).toMatchObject({ standing: "closed", live: "" });
    expect(await read({ ...MATE, past: "s-none" })).toEqual({ status: "missing" });
  });

  it("takes the Owner's words as the conversation does, none once it ended, and is not stopped", async () => {
    const { call, asked } = stand(undefined, sessions);
    expect(await call(SESSION_METHODS.send, { ...MATE, text: "Go on" })).toEqual({ status: "done" });
    expect(asked).toEqual([["inf:converse", [{ text: "Go on" }]]]);
    expect(await call(SESSION_METHODS.send, { ...MATE, past: "s-old", text: "Go on" })).toMatchObject({ status: "refused" });
    await expect(call(SESSION_METHODS.interrupt, MATE)).rejects.toThrow();
    expect(asked).toHaveLength(1);
  });

  it("lets go of a message it has not heard, says when it has heard it, and has none to cancel elsewhere", async () => {
    let done: "cancelled" | "read" = "cancelled";
    const asked: string[] = [];
    const { view, call } = stand(undefined, { ...sessions, mate: { ...sessions.mate, waiting: () => [{ id: "a-7", at: 1, text: "Go on", cancels: true }], cancel: (id) => (asked.push(id), Promise.resolve(done)) } });
    const publish = vi.fn(() => Promise.resolve());
    view.connected({ events: { publish } } as never);
    expect(await call(SESSION_METHODS.cancel, { ...MATE, id: "a-7" })).toEqual({ status: "cancelled", text: "Go on" });
    expect(publish).toHaveBeenCalledWith("mates.changed", {});
    done = "read";
    expect(await call(SESSION_METHODS.cancel, { ...MATE, id: "a-7" })).toEqual({ status: "heard" });
    expect(publish).toHaveBeenCalledOnce();
    for (const key of [KEY, { ...MATE, past: "s-old" }]) await expect(call(SESSION_METHODS.cancel, { ...key, id: "a-7" })).rejects.toThrow();
    expect(asked).toEqual(["a-7", "a-7"]);
  });

  it("is given the text of a file the Owner hands it", async () => {
    const { call, asked } = stand(undefined, sessions);
    await call(SESSION_METHODS.file, { ...MATE, id: "f", at: 0, data: Buffer.from("- Be brief.").toString("base64") });
    await call(SESSION_METHODS.send, { ...MATE, text: "Make directions of it", files: [{ id: "f", name: "me.md" }] });
    expect(asked).toEqual([["inf:converse", [{ text: "Make directions of it", files: [{ name: "me.md", text: "- Be brief." }] }]]]);
  });

  it("is among the past conversations by its id", async () => {
    expect(await stand(undefined, sessions).call("mates.past", { groupId: "g-quiz" })).toEqual({ conversations: [{ path: "", session: "s-old", startedAt: 1, endedAt: 2, about: "Plan the shelf" }] });
  });

  it("is there once when it was written down too: the file, which has its summary, among those of the other way", async () => {
    const { call, inFiles } = stand(undefined, { ...sessions, mate: { ...sessions.mate, past: () => [{ id: "s-old", startedAt: 1, endedAt: 2, about: "Plan the shelf" }, { id: "s-older", startedAt: 0, endedAt: 1, about: "Hello" }] } });
    inFiles.set("s-old", { path: "groups/g-quiz/conversations/a.md", startedAt: 1, endedAt: 2, about: "Plan the shelf" });
    inFiles.set("m-1", { path: "groups/g-quiz/conversations/b.md", startedAt: 3, endedAt: 4, about: "In a terminal" });
    const { conversations } = (await call("mates.past", { groupId: "g-quiz" })) as { conversations: PastConversation[] };
    expect(conversations.map(({ path, session, about }) => [path, session, about])).toEqual([["groups/g-quiz/conversations/b.md", undefined, "In a terminal"], ["groups/g-quiz/conversations/a.md", undefined, "Plan the shelf"], ["", "s-older", "Hello"]]);
  });

  it("starts a new conversation, and not in the middle of a turn", async () => {
    const { call, ended, view } = stand(undefined, sessions);
    const publish = vi.fn(() => Promise.resolve());
    view.connected({ events: { publish } } as never);
    const pressed = Date.now();
    expect(await call("mates.fresh", { groupId: "g-quiz" })).toEqual({ status: "done" });
    expect(ended).toEqual([["g-quiz", expect.any(Number)]]);
    expect(ended[0]?.[1]).toBeGreaterThanOrEqual(pressed);
    // Every window that shows this Group Leader reads it again.
    expect(publish).toHaveBeenCalledWith(MATES_CHANGED, {});
    const busy = { ...sessions, mate: { ...sessions.mate, fresh: () => Promise.resolve(false) } };
    expect(await stand(undefined, busy).call("mates.fresh", { groupId: "g-quiz" })).toMatchObject({ status: "refused" });
  });

  it("is found by its Claude id, as a crewmate's is; an unknown one is missing once every engine runs", async () => {
    const { call } = stand(undefined, sessions);
    expect(await call(SESSION_METHODS.find, { session: "s-crew" })).toEqual({ status: "ok", key: KEY, title: "Theme toggle", project: { id: "quizlab", name: "QuizLab" } });
    expect(await call(SESSION_METHODS.find, { session: "s-old" })).toEqual({ status: "ok", key: { ...MATE, past: "s-old" }, title: "Quiz", project: null });
    expect(await call(SESSION_METHODS.find, { session: "s-else" })).toEqual({ status: "missing" });
    expect(await stand(undefined, sessions, true).call(SESSION_METHODS.find, { session: "s-else" })).toEqual({ status: "starting" });
  });
});

describe("the word of a change", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("comes four times a second at most, and only of a session that is read", async () => {
    const { view, read } = stand();
    const publish = vi.fn(() => Promise.resolve());
    view.connected({ events: { publish } } as never);
    const works = (taskId: string): void => {
      for (let word = 0; word < 50; word++) view.heard("g-quiz", "inf:event", { taskId });
    };
    works("t-1");
    vi.advanceTimersByTime(1000);
    expect(publish).not.toHaveBeenCalled();
    await read();
    works("t-1");
    works("t-2");
    vi.advanceTimersByTime(1000);
    expect(publish.mock.calls).toEqual([["session.changed", KEY]]);
    vi.advanceTimersByTime(60_000);
    works("t-1");
    vi.advanceTimersByTime(1000);
    expect(publish).toHaveBeenCalledTimes(1);
  });
});
