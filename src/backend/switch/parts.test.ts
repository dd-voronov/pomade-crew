import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { AgentTabInfo, ProjectListResult } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";
import { describe, expect, it, vi } from "vitest";

import type { SwitchAnswer } from "../../engine/switchApi.ts";
import { taskFolderOf } from "../../tasks/record.ts";
import { taskRecord } from "../../tasks/record.fixture.ts";
import { savedCard } from "../cards.fixture.ts";
import { cardFiles, cardsFolderOf } from "../cardFiles.ts";
import { endOwnMates, ownMates } from "../engine/ownMates.ts";
import { OWN_CARDS_FOLDER, OWN_TASKS_FOLDER } from "../engine/ownFolders.ts";
import type { EndedConversation } from "../mates/shelf.ts";
import { taskFiles, tasksFolderOf } from "../taskFiles.ts";
import { tempFolder } from "../tasks.fixture.ts";
import { crewSwitch } from "./crewSwitch.ts";
import { type Gate, gate } from "./gate.ts";
import { openWork, together } from "./openWork.ts";
import { terminalsNow } from "./terminalsNow.ts";

const LIST = {
  workspace: { id: "__workspace__", name: "ws" },
  groups: [
    { id: "g-1", name: "Shop", parentId: null },
    { id: "g-in", name: "Site", parentId: "g-1" },
    { id: "g-2", name: "Home", parentId: null },
  ],
  projects: [
    { id: "quizlab", name: "QuizLab", groupId: "g-in", root: "quizlab" },
    { id: "bakery", name: "Bakery", groupId: "g-2", root: "bakery" },
    { id: "loose", name: "Loose", groupId: null, root: "loose" },
  ],
} as unknown as ProjectListResult;

describe("the open work of one way", () => {
  it("is counted by top group from its files, and has no closed work, no other agent's card and nothing of the other way", () => {
    const workspace = tempFolder();
    const tasks = taskFiles(tasksFolderOf(workspace));
    const cards = cardFiles(cardsFolderOf(workspace));
    const own = { tasks: taskFiles(join(workspace, OWN_TASKS_FOLDER)), cards: cardFiles(join(workspace, OWN_CARDS_FOLDER)) };
    const task = (id: string, fields: Parameters<typeof taskRecord>[0]): void => void tasks.put(taskRecord({ id, key: `QUIZ-${id}`, ...fields }));
    task("00000001", {});
    task("00000002", { projectId: "bakery" });
    task("00000003", { projectId: "bakery", groupId: "g-1", status: "active" });
    task("00000004", { projectId: "loose", status: "open" });
    task("00000005", { status: "done" });
    const card = (id: string, fields: object, more: object = {}): void => {
      const plain = savedCard(id);
      cards.put({ ...plain, ...more, card: { ...plain.card, ...fields } } as typeof plain);
    };
    card("cakes", { taskId: "00000003" });
    card("doors", {}, { owner: { kind: "group", id: "g-2" } });
    // An agent of the Owner's own.
    card("clock", {});
    const plain = savedCard("flour");
    own.cards.put({ ...plain, card: { ...plain.card, taskId: "0000000a" } });
    own.tasks.put(taskRecord({ id: "0000000a", key: "BAKE-1", projectId: "bakery" }));

    expect(openWork(workspace, "terminals", LIST)).toEqual([
      { groupId: "g-1", name: "Shop", tasks: 2, cards: 1 },
      { groupId: "g-2", name: "Home", tasks: 1, cards: 1 },
      { groupId: null, name: "No group", tasks: 1, cards: 0 },
    ]);
    expect(together(openWork(workspace, "own", LIST))).toEqual({ tasks: 1, cards: 1 });
  });
});

describe("the crew in terminals", () => {
  const TAB = { tabId: "tab-2", sessionId: "c-1", state: "idle" } as AgentTabInfo;
  const now = (tab: Partial<AgentTabInfo>, more: { hold?: string; landing?: boolean; starting?: boolean; asked?: boolean } = {}) => {
    const files = taskFiles(tasksFolderOf(tempFolder()));
    const task = taskRecord({ groupId: "g-1", status: "active" });
    files.put(task);
    return terminalsNow(
      {
        files,
        gate: { isAsked: () => more.asked === true },
        crew: {
          holds: { of: () => (more.hold === undefined ? undefined : { state: more.hold }) },
          landings: { landingNow: () => (more.landing ? [taskFolderOf(task)] : []) },
          starts: { underWay: () => (more.starting ? [task] : []) },
          mates: { groups: () => ["g-1", "g-2"], agentOf: (id: string) => (id === "g-1" ? { tabId: "m", sessionId: "m-1" } : undefined) },
        } as never,
      },
      [{ ...TAB, ...tab }, { tabId: "m", sessionId: "m-1", state: "needs-you" } as AgentTabInfo],
      { groups: [], ungrouped: [] },
    );
  };

  it("holds the switch while a crewmate is on a turn, begins or ends one, or its merge lands, and not when it waits", () => {
    const why = (...given: Parameters<typeof now>): string[] => now(...given).holders.map((each) => each.why);
    expect(why({ state: "working" })).toEqual(["working"]);
    expect(why({ state: "needs-you" })).toEqual(["working"]);
    expect(why({}, { hold: "pausing" })).toEqual(["working"]);
    expect(why({}, { starting: true })).toEqual(["working"]);
    expect(why({}, { asked: true })).toEqual(["working"]);
    expect(why({ state: "working" }, { landing: true })).toEqual(["landing"]);
    for (const hold of [undefined, "paused", "cut-off"]) expect(why({}, hold === undefined ? {} : { hold })).toEqual([]);
    expect(why({ state: "exited" }, { hold: "pausing" })).toEqual([]);
    expect(why({ tabId: "gone", sessionId: "gone", state: "working" })).toEqual([]);
    expect(now({}).mates).toEqual([{ groupId: "g-1", onTurn: true }]);
  });
});

describe("the gate to Pomade's agent tabs", () => {
  const stand = () => {
    const calls: string[] = [];
    let finish = (): void => {};
    const agentTabs = { list: () => Promise.resolve([]), launch: () => (calls.push("launch"), new Promise((done) => (finish = () => done({ tabId: "t-1" })))), sendText: () => (calls.push("send"), Promise.resolve({ sent: true })) };
    let clock = 0;
    const one: Gate = gate(() => clock);
    return { calls, one, host: one.through({ agentTabs } as unknown as HostClient), finish: () => finish(), later: (ms: number) => (clock += ms) };
  };

  it("lets what is on its way end, holds what comes after, and lets that go on when it opens", async () => {
    const { calls, one, host, finish } = stand();
    const launched = host.agentTabs.launch({} as never);
    await Promise.resolve();
    let isShut = false;
    const shut = one.shut(60_000).then((inTime) => (isShut = inTime));
    const sent = host.agentTabs.sendText({ tabId: "t-2", text: "Go on" } as never);
    await new Promise((done) => setTimeout(done, 20));
    expect([isShut, calls]).toEqual([false, ["launch"]]);
    finish();
    await Promise.all([launched, shut]);
    expect([isShut, calls]).toEqual([true, ["launch"]]);
    expect(await host.agentTabs.list()).toEqual([]);
    one.open();
    await sent;
    expect(calls).toEqual(["launch", "send"]);
  });

  it("says when that takes too long, and knows for a moment who was given something to do", async () => {
    const { one, host, later } = stand();
    await host.agentTabs.sendText({ tabId: "t-2", text: "Go on" } as never);
    expect([one.isAsked("t-2"), one.isAsked("t-1")]).toEqual([true, false]);
    later(5000);
    expect(one.isAsked("t-2")).toBe(false);
    void host.agentTabs.launch({} as never);
    expect(await one.shut(20)).toBe(false);
  });
});

describe("the press on Switch", () => {
  const stand = (crew: { holders?: number; mates?: { groupId: string; onTurn: boolean }[]; still?: string } = {}) => {
    const workspace = tempFolder();
    mkdirSync(join(workspace, "Apps/pomade-crew"), { recursive: true });
    writeFileSync(join(workspace, "Apps/pomade-crew/settings.json"), "{}");
    const [letGo, end] = [vi.fn(), vi.fn()];
    let holders = crew.holders ?? 0;
    const { handlers, untilThen } = crewSwitch({
      workspace,
      sessions: "terminals",
      host: () => ({ project: { list: () => Promise.resolve(LIST) } }) as never,
      still: () => Promise.resolve(crew.still ?? { letGo }),
      now: () => Promise.resolve(() => ({ holders: Array.from({ length: holders }, () => ({ groupId: "g-2", key: "BAKE-1", title: "Bread", why: "working" as const })), mates: crew.mates ?? [] })),
      end,
      say: () => {},
    });
    const { "tasks.start": start } = untilThen({ "tasks.start": () => Promise.resolve(null) });
    const go = (to: string, from = "pomade-crew") => handlers["switch.go"]?.({ to }, { from } as never) as Promise<unknown>;
    return { go: (to: string) => go(to) as Promise<SwitchAnswer>, asOther: () => go("own", "another-app"), start, letGo, end, works: (count: number) => (holders = count) };
  };

  it("looks again: a crewmate that began since holds it, and lets go of what was held still", async () => {
    const at = stand({ holders: 1 });
    expect(await at.go("own")).toMatchObject({ status: "refused", look: { holders: [{ group: "Home", key: "BAKE-1" }] } });
    expect([at.letGo.mock.calls.length, at.end.mock.calls.length]).toEqual([1, 0]);
    at.works(0);
    expect(await at.go("own")).toEqual({ status: "switching" });
    expect([at.letGo.mock.calls.length, at.end.mock.calls.length]).toEqual([1, 1]);
    // Until Crew has ended nothing else is taken.
    expect(() => at.start?.({}, {} as never)).toThrow("starting again");
    expect(await at.go("own")).toMatchObject({ status: "refused" });
    expect(at.end).toHaveBeenCalledTimes(1);
  });

  it("is not for another app, and says why when Crew cannot be held still", async () => {
    const at = stand({ still: "Pomade is still opening an agent for Crew." });
    expect(await at.go("own")).toMatchObject({ status: "refused", look: { problem: "Pomade is still opening an agent for Crew." } });
    await expect((async () => at.asOther())()).rejects.toThrow();
    expect(at.end).not.toHaveBeenCalled();
  });

  it("names the Group Leaders in Pomade's order, and not that of a group that is gone", async () => {
    const at = stand({ holders: 1, mates: [{ groupId: "g-2", onTurn: false }, { groupId: "g-gone", onTurn: false }, { groupId: "g-1", onTurn: true }] });
    expect(await at.go("own")).toMatchObject({ look: { mates: [{ groupId: "g-1", name: "Shop", onTurn: true }, { groupId: "g-2", name: "Home", onTurn: false }] } });
  });
});

describe("the Group Leaders of Crew's own sessions", () => {
  const stand = () => {
    const state = tempFolder();
    const put: EndedConversation[] = [];
    let present: string | undefined;
    const fresh = vi.fn(() => {
      present = undefined;
      return Promise.resolve(true);
    });
    const options = { state, groups: ["g-1"], shelf: { put: (ended: readonly EndedConversation[]) => void put.push(...ended), go: () => {} }, say: () => {}, now: () => 7 };
    return { put, fresh, options, sessions: { mate: { present: () => present, fresh } }, on: (id: string | undefined) => void (present = id) };
  };

  it("have a conversation put away once another one, or none, is there, also when that came with Crew away", async () => {
    const at = stand();
    at.on("a");
    await ownMates(at.options).started("g-1", at.sessions);
    expect(at.put).toEqual([]);
    at.on("b");
    const mates = ownMates(at.options);
    await mates.started("g-1", at.sessions);
    at.on(undefined);
    mates.look("g-1", at.sessions);
    mates.look("g-1", at.sessions);
    expect(at.put).toEqual(["a", "b"].map((sessionId) => ({ groupId: "g-1", sessionId, at: 7 })));
    expect(mates.endedAt("g-1")).toBe(7);
    expect(at.fresh).not.toHaveBeenCalled();
  });

  it("end at a switch to the terminals, once, and the engine begins anew when it is back", async () => {
    const at = stand();
    at.on("a");
    await ownMates(at.options).started("g-1", at.sessions);
    endOwnMates(at.options);
    endOwnMates(at.options);
    expect(at.put).toHaveLength(1);
    const mates = ownMates(at.options);
    await mates.started("g-1", at.sessions);
    expect([at.fresh.mock.calls.length, at.put.length, mates.endedAt("g-1")]).toEqual([1, 1, 7]);
    // From then on it is one like any other.
    at.on("c");
    mates.look("g-1", at.sessions);
    await ownMates(at.options).started("g-1", at.sessions);
    expect([at.fresh.mock.calls.length, at.put.length]).toEqual([1, 1]);
  });

  it("end when the Owner starts fresh, also one that no session was known of, and stay ended after a restart", async () => {
    const at = stand();
    at.on(undefined);
    const mates = ownMates(at.options);
    await mates.started("g-1", at.sessions);
    mates.fresh("g-1", at.sessions, 6);
    expect(mates.endedAt("g-1")).toBe(6);
    expect(at.put).toEqual([]);
    const next = ownMates({ ...at.options, now: () => 9 });
    await next.started("g-1", at.sessions);
    expect(next.endedAt("g-1")).toBe(6);
    // With a session it goes on the shelf, as always.
    at.on("a");
    next.look("g-1", at.sessions);
    at.on(undefined);
    next.fresh("g-1", at.sessions, 8);
    expect([next.endedAt("g-1"), at.put.length]).toEqual([8, 1]);
  });

  it("of another workspace go on when this one's end", async () => {
    const at = stand();
    at.on("a");
    await ownMates(at.options).started("g-elsewhere", at.sessions);
    endOwnMates(at.options);
    expect(at.put).toEqual([]);
    await ownMates(at.options).started("g-elsewhere", at.sessions);
    expect(at.fresh).not.toHaveBeenCalled();
  });
});
