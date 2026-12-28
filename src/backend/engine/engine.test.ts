import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { EngineBrowsers } from "../../engine/browsers.ts";
import { LIMIT_METHODS } from "../../engine/limits.ts";
import type { EngineLimit, EngineStart, StartEngine } from "../../engine/contract.ts";
import { gitOf } from "../git.ts";
import { setAccess } from "../projectAccess.ts";
import { NO_CARDS, NO_RECORDS, NOBODY } from "./engineCards.fixture.ts";
import { type EnginesOptions, enginesOf } from "./engines.ts";
import { limitSettings } from "./limits.ts";
import { runsOf } from "./sessions.ts";
import { NO_SESSIONS } from "./sessions.fixture.ts";

let workspace = "";
let said: string[] = [];
const say = (words: string): void => void said.push(words);
beforeEach(() => {
  workspace = mkdtempSync(join(tmpdir(), "crew-engine-test-"));
  said = [];
});
afterEach(() => rmSync(workspace, { recursive: true, force: true }));

describe("a run of Pomade, for what is held after a restart", () => {
  /** One run of Crew, to its end. */
  const run = (sessions: "terminals" | "own"): string => {
    const runs = runsOf(workspace, sessions, say);
    runs.note();
    return runs.nameOf("run-1");
  };

  it("is Pomade's own while the crew works one way, and another after each change of it", () => {
    expect([run("terminals"), run("terminals")]).toEqual(["run-1", "run-1"]);
    const own = run("own");
    expect(run("own")).toBe(own);
    const back = run("terminals");
    expect(new Set(["run-1", own, back]).size).toBe(3);
    expect(run("terminals")).toBe(back);
  });

  it("tells the way there was before, until the present one is noted", () => {
    expect(runsOf(workspace, "terminals", say).left).toBeUndefined();
    run("terminals");
    for (const _start of [1, 2]) expect(runsOf(workspace, "own", say).left).toBe("terminals");
    const runs = runsOf(workspace, "own", say);
    runs.note();
    // Pomade may come back to the same Crew, whose new Group Leaders are not the ones to end.
    expect(runs.left).toBeUndefined();
    expect(runsOf(workspace, "own", say).left).toBeUndefined();
    expect(runsOf(workspace, "terminals", say).left).toBe("own");
  });

  it("is another when the last way cannot be read", () => {
    writeFileSync(join(workspace, "sessions.json"), "{");
    expect(run("own")).not.toBe("run-1");
    expect(said).toHaveLength(1);
  });
});

describe("the engines of the groups", () => {
  const FACTS = { models: 2, openTasks: 0, openCards: 0 };
  const QUIZ = { id: "g-quiz", name: "Quiz", projects: [] };
  const SHOP = { id: "g-shop", name: "Shop", projects: [] };

  /** A stand-in for the engine that writes down what runs. */
  const standIn = (over: (start: EngineStart) => Promise<void> = () => Promise.resolve(), more: Partial<EnginesOptions> = {}, ask: (dataDir: string, request: string) => unknown = () => null) => {
    const starts: EngineStart[] = [];
    const running = new Set<string>();
    const startEngine: StartEngine = async (start) => {
      starts.push(start);
      await over(start);
      running.add(start.dataDir);
      return { facts: () => FACTS, sessions: NO_SESSIONS, cards: NO_CARDS, records: NO_RECORDS, holding: () => NOBODY, crew: () => new Map(), task: () => undefined, ask: (request) => Promise.resolve(ask(start.dataDir, request)), onNews: () => () => {}, note: () => {}, stop: () => Promise.resolve(void running.delete(start.dataDir)) };
    };
    const load = vi.fn(() => Promise.resolve(startEngine));
    return { starts, running, load, engines: enginesOf({ workspace, version: "1.0.0", load, pomadeRun: () => "run-1", textsOf: (groupId) => ({ firstmate: () => ({ group_document: groupId }), crewmate: () => groupId }), say, ...more }) };
  };

  it("loads no engine code while there is no group", async () => {
    const { engines, load } = standIn();
    await engines.follow([]);
    expect(load).not.toHaveBeenCalled();
    expect(engines.states()).toEqual([]);
  });

  it("starts one for each group, over a folder of its own and the crew's agent folder", async () => {
    const { engines, starts, load } = standIn();
    await engines.follow([QUIZ, SHOP]);
    const data = join(workspace, "Apps/pomade-crew/engine");
    expect(starts.map(({ dataDir }) => dataDir)).toEqual([join(data, "g-quiz/.pomade/data"), join(data, "g-shop/.pomade/data")]);
    expect(starts.map(({ copiesDir }) => copiesDir)).toEqual([join(data, "g-quiz/.pomade/worktrees"), join(data, "g-shop/.pomade/worktrees")]);
    expect(new Set(starts.map(({ claudeFolder }) => claudeFolder))).toEqual(new Set([join(workspace, "Agents/Crew-agent")]));
    expect(starts.map(({ texts }) => texts.crewmate())).toEqual(["g-quiz", "g-shop"]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(readFileSync(join(data, ".gitignore"), "utf8")).toBe("*\n");
    expect(engines.states()).toEqual([
      { groupId: "g-quiz", name: "Quiz", status: "running", waiting: [], ...FACTS },
      { groupId: "g-shop", name: "Shop", status: "running", waiting: [], ...FACTS },
    ]);
  });

  it("gives every engine the same limits, tells each of a change, one that starts later too, and none that ended", async () => {
    const limits = limitSettings({ workspace, changed: () => undefined, say });
    const { engines, starts } = standIn(undefined, { limits });
    const heard: string[] = [];
    const hear = (at: number, name: string) => starts[at]?.limits?.onChange(() => void heard.push(name));
    const now = () => starts.map(({ limits }) => limits?.now());
    await engines.follow([QUIZ]);
    hear(0, "Quiz");
    await limits.handlers[LIMIT_METHODS.set]?.({ taskCostLimit: 75, leadCostLimit: 300, summaryPoint: 400_000 });
    await engines.follow([QUIZ, SHOP]);
    hear(1, "Shop");
    expect(now()).toEqual([QUIZ, SHOP].map(() => ({ taskCost: { usd: 75 }, leadCost: { usd: 300 }, summaryPoint: 400_000 })));
    starts[1]?.limits?.save({ taskCost: { none: true } });
    expect(now().map((each) => each?.taskCost)).toEqual([{ none: true }, { none: true }]);
    await engines.follow([SHOP]);
    await limits.handlers[LIMIT_METHODS.set]?.({ taskCostLimit: 10 });
    expect(heard).toEqual(["Quiz", "Quiz", "Shop", "Shop"]);
  });

  it("has work that waited for a place start as soon as the Owner lets more crewmates work", async () => {
    const limits = limitSettings({ workspace, changed: () => undefined, say });
    const { engines, starts } = standIn(undefined, { limits });
    await engines.follow([QUIZ]);
    const places = starts[0]?.crewPlaces;
    const free = vi.fn();
    places?.onFree(free);
    await limits.handlers[LIMIT_METHODS.set]?.({ crewmates: 1 });
    expect(places?.take("q-1", false)).toBeUndefined();
    expect(places?.take("q-2", false)).toContain("at most 1 agent works");
    expect(free).not.toHaveBeenCalled();
    await limits.handlers[LIMIT_METHODS.set]?.({ crewmates: 2 });
    expect(free).toHaveBeenCalledOnce();
    expect(places?.take("q-2", false)).toBeUndefined();
  });

  it("marks the crew's agent folder as an app's, and adds the mark when it is gone", async () => {
    const mark = join(workspace, "Agents/Crew-agent/.app-folder");
    await standIn().engines.follow([QUIZ]);
    expect(readFileSync(mark, "utf8")).toBe("");
    rmSync(mark);
    await standIn().engines.follow([QUIZ]);
    expect(readFileSync(mark, "utf8")).toBe("");
  });

  it("starts them one after the other, and tells which has not started yet", async () => {
    let go = (): void => {};
    const { engines, starts } = standIn(() => new Promise((resolve) => (go = resolve)));
    const followed = engines.follow([QUIZ, SHOP]);
    await vi.waitFor(() => expect(starts).toHaveLength(1));
    expect(engines.states().map(({ status }) => status)).toEqual(["starting", "starting"]);
    go();
    await vi.waitFor(() => expect(starts).toHaveLength(2));
    expect(engines.states().map(({ status }) => status)).toEqual(["running", "starting"]);
    go();
    await followed;
  });

  it("follows a new name, a new group and one that is gone", async () => {
    const { engines, starts, running } = standIn();
    await engines.follow([QUIZ]);
    await engines.follow([{ ...QUIZ, name: "Quizzes" }, SHOP]);
    expect(engines.states().map(({ name }) => name)).toEqual(["Quizzes", "Shop"]);
    await engines.follow([SHOP]);
    expect(starts).toHaveLength(2);
    expect(running).toEqual(new Set([join(workspace, "Apps/pomade-crew/engine/g-shop/.pomade/data")]));
  });

  it("has a choice of the Owner's about a project hold at once, and lets what waited for it look again", async () => {
    mkdirSync(join(workspace, "notes"));
    const notes = { id: "p-notes", name: "Notes", root: "notes" };
    const { engines, starts } = standIn();
    await engines.follow([{ ...QUIZ, projects: [notes] }, SHOP]);
    const looked: string[] = [];
    starts.forEach(({ crewPlaces }, at) => crewPlaces?.onFree(() => void looked.push(at === 0 ? "quiz" : "shop")));
    const lockOf = (): string | undefined => starts[0]?.readOnly?.lockOf(join(realpathSync(workspace), "notes/new.md"));
    expect(lockOf()).toBeDefined();
    const place = { workspace, git: gitOf() };
    await setAccess(place, notes, "open");
    await engines.accessChanged();
    expect([lockOf(), looked]).toEqual([undefined, ["quiz"]]);
    await setAccess(place, notes, "read-only");
    await engines.accessChanged();
    expect(lockOf()).toBeDefined();
    expect(looked).toEqual(["quiz"]);
    await engines.stop();
  });

  it("goes on with one lane, a group or all, and says when no such engine runs", async () => {
    const { engines, starts } = standIn();
    await engines.follow([QUIZ, SHOP]);
    for (const { restartHold } of starts) restartHold?.begin(["firstmate", "t-1"]);
    const held = (): boolean[] => starts.flatMap(({ restartHold }) => ["firstmate", "t-1"].map((lane) => restartHold?.holds(lane) ?? false));
    expect(held()).toEqual([true, true, true, true]);
    expect(engines.goOn("g-quiz", "t-1")).toBe(true);
    expect(held()).toEqual([true, false, true, true]);
    expect(engines.goOn("g-shop")).toBe(true);
    expect(held()).toEqual([true, false, false, false]);
    expect(engines.goOn("g-gone")).toBe(false);
    expect(engines.goOn()).toBe(true);
    expect(held()).toEqual([false, false, false, false]);
  });

  it("stops the pages of those the Owner stopped and of a group that is gone, and none when Crew itself stops", async () => {
    const browsers = { ofGroup: vi.fn(() => ({}) as EngineBrowsers), stopped: vi.fn(), gone: vi.fn() };
    const { engines, starts } = standIn(undefined, { browsers });
    await engines.follow([QUIZ, SHOP]);
    expect(starts.map((start) => start.browsers)).toEqual([{}, {}]);
    engines.halt("paused", "g-quiz");
    expect(browsers.stopped).not.toHaveBeenCalled();
    engines.halt("stopped", "g-quiz");
    expect(browsers.stopped.mock.calls).toEqual([["g-quiz", undefined]]);
    await engines.follow([SHOP]);
    await engines.stop();
    expect(browsers.gone.mock.calls).toEqual([["g-quiz"]]);
  });

  it("gives each engine Pomade's list of its group's projects, and tells the old one where a project went", async () => {
    const quizlab = { id: "p-1", name: "QuizLab", root: "Projects/QuizLab" };
    mkdirSync(join(workspace, quizlab.root), { recursive: true });
    const asked: string[] = [];
    const projects = { git: { repoProblem: () => Promise.resolve(undefined), trackedBy: () => Promise.resolve(undefined), main: () => Promise.reject(new Error("no work goes on here")) }, host: () => undefined, list: () => Promise.resolve({ groups: [], ungrouped: [] }), follow: () => Promise.resolve() };
    const { engines, starts } = standIn(undefined, { projects }, (dataDir, request) => {
      asked.push(`${dataDir.includes("g-quiz") ? "quiz" : "shop"} ${request}`);
      return request === "inf:repos:list" ? [] : { repo: { id: "r", name: "QuizLab", path: join(workspace, quizlab.root), kind: "project", delivery: "local-only" } };
    });
    await engines.follow([{ ...QUIZ, projects: [quizlab] }, SHOP]);
    await vi.waitFor(() => expect(asked).toContain("quiz inf:repos:setup"));
    expect(asked).not.toContain("shop inf:repos:setup");
    const path = join(workspace, quizlab.root);
    expect(starts[0]?.projects?.closed(path)).toBeUndefined();
    await vi.waitFor(() => expect(readFileSync(join(workspace, "Apps/pomade-crew/engine/g-quiz/.pomade/data/crew-projects.json"), "utf8")).toContain("p-1"));
    await engines.follow([QUIZ, { ...SHOP, projects: [quizlab] }]);
    expect(starts[0]?.projects?.closed(path)).toContain("moved it to the group Shop");
    await vi.waitFor(() => expect(asked).toContain("shop inf:repos:setup"));
    await engines.stop();
  });

  it("runs a new group once its projects are in the engine's list, or after a while without them", async () => {
    const quizlab = { id: "p-1", name: "QuizLab", root: "Projects/QuizLab" };
    const path = join(workspace, quizlab.root);
    mkdirSync(path, { recursive: true });
    const projects = { git: { repoProblem: () => Promise.resolve(undefined), trackedBy: () => Promise.resolve(undefined), main: () => Promise.reject(new Error("no work goes on here")) }, host: () => undefined, list: () => Promise.resolve({ groups: [], ungrouped: [] }), follow: () => Promise.resolve() };
    const set: string[] = [];
    let go = (): void => {};
    const { engines } = standIn(undefined, { projects, listedMs: 200 }, async (dataDir, request) => {
      if (request !== "inf:repos:setup") return [];
      const isQuiz = dataDir.includes("g-quiz");
      await new Promise<void>((resolve) => (isQuiz ? (go = resolve) : undefined));
      set.push("quiz");
      return { repo: { id: "r", name: "QuizLab", path, kind: "project", delivery: "local-only" } };
    });
    const followed = engines.follow([{ ...QUIZ, projects: [quizlab] }]);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(engines.states().map(({ status }) => status)).toEqual(["starting"]);
    go();
    await followed;
    expect([set, engines.states().map(({ status }) => status)]).toEqual([["quiz"], ["running"]]);
    await engines.follow([QUIZ, { ...SHOP, projects: [quizlab] }]);
    expect(engines.states().map(({ status }) => status)).toEqual(["running", "running"]);
    await engines.stop();
  });

  it("pauses and stops one lane, a group or all, and says when there is none", async () => {
    const { engines, starts } = standIn(({ restartHold }) => {
      restartHold?.begin([]);
      restartHold?.attach({ goOn: () => {}, waiting: () => [], lanes: () => ["firstmate", "t-1"], under: () => [], ofCrew: () => false, halt: () => {} });
      return Promise.resolve();
    });
    await engines.follow([QUIZ, SHOP]);
    const held = (): unknown[] => starts.flatMap(({ restartHold }) => ["firstmate", "t-1"].map((lane) => restartHold?.heldAs?.(lane)));
    expect(engines.halt("paused", "g-quiz", "t-1")).toBe(true);
    expect(held()).toEqual([undefined, "paused", undefined, undefined]);
    expect(engines.halt("stopped", "g-shop")).toBe(true);
    expect(held()).toEqual([undefined, "paused", "stopped", "stopped"]);
    expect(engines.halt("paused", "g-gone")).toBe(false);
    expect(engines.halt("paused", "g-quiz", "t-9")).toBe(false);
    expect(engines.halt("stopped")).toBe(true);
    expect(held()).toEqual(["stopped", "stopped", "stopped", "stopped"]);
  });

  it("keeps the others when one does not start, and tells why", async () => {
    const { engines } = standIn(({ dataDir }) => (dataDir.includes("g-quiz") ? Promise.reject(new Error("the disk is full")) : Promise.resolve()));
    await engines.follow([QUIZ, SHOP]);
    expect(engines.states()).toMatchObject([{ status: "failed", reason: "the disk is full" }, { status: "running" }]);
    expect(said.join("\n")).toContain("Quiz: the engine did not start: the disk is full");
  });

  it("tells every other group's engine what one was told of the account, a later one too", async () => {
    const limit = { kind: "reading", about: "five_hour", refused: true, whole: {} } as const;
    const kept: EngineLimit[] = [];
    const heard: string[] = [];
    const replaced: string[] = [];
    const starts: EngineStart[] = [];
    const startEngine: StartEngine = (start) => {
      starts.push(start);
      const name = /g-\w+/.exec(start.dataDir)?.[0] ?? "";
      const account = { hear: ({ about }: EngineLimit) => void heard.push(`${name} ${about}`), loginReplaced: () => (replaced.push(name), name === "g-quiz" ? Promise.reject(new Error("gone")) : Promise.resolve()) };
      return Promise.resolve({ facts: () => FACTS, sessions: NO_SESSIONS, cards: NO_CARDS, records: NO_RECORDS, holding: () => NOBODY, crew: () => new Map(), task: () => undefined, ask: () => Promise.resolve(null), onNews: () => () => {}, note: () => {}, account, stop: () => Promise.resolve() });
    };
    const engines = enginesOf({ workspace, version: "1.0.0", load: () => Promise.resolve(startEngine), pomadeRun: () => "run-1", textsOf: () => ({ firstmate: () => ({}), crewmate: () => undefined }), account: { heard: (each) => void kept.push(each), standing: () => kept }, say });
    await engines.follow([QUIZ, SHOP]);
    starts[0]?.account?.heard(limit);
    expect(heard).toEqual(["g-shop five_hour"]);
    expect(kept).toEqual([limit]);
    await engines.follow([QUIZ, SHOP, { id: "g-ios1", name: "iOS", projects: [] }]);
    expect(heard).toEqual(["g-shop five_hour", "g-ios1 five_hour"]);
    engines.loginReplaced();
    expect(replaced).toEqual(["g-quiz", "g-shop", "g-ios1"]);
    await vi.waitFor(() => expect(said.join()).toContain("Quiz: the new login was not taken: gone"));
  });

  it("stops them all, one that was still starting too, and starts no more", async () => {
    let go = (): void => {};
    const { engines, starts, running } = standIn(({ dataDir }) => (dataDir.includes("g-shop") ? new Promise((resolve) => (go = resolve)) : Promise.resolve()));
    void engines.follow([QUIZ, SHOP, { id: "g-ios", name: "iOS", projects: [] }]);
    await vi.waitFor(() => expect(starts).toHaveLength(2));
    const stopped = engines.stop();
    await vi.waitFor(() => expect(running.size).toBe(0));
    go();
    await stopped;
    expect(running.size).toBe(0);
    expect(starts).toHaveLength(2);
  });
});
