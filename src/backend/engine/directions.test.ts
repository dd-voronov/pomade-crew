// A group's directions for its engine, over real files: whom each line reaches, what an agent's change does to them, and
// that an id with its revision never stands for other words.

import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { endedDirections } from "../../../engine/src/core/knowledge/endedDirections.ts";
import { APP_ID } from "../../app.ts";
import type { EngineDirection, EngineDirectionChange, EngineHeard, StartEngine } from "../../engine/contract.ts";
import { directionLists, listPathOf } from "../directionLists.ts";
import { ownersDirections } from "../directionService.ts";
import { type GroupDirections, groupDirections } from "./directions.ts";
import { NO_CARDS, NO_RECORDS, NOBODY } from "./engineCards.fixture.ts";
import { enginesOf } from "./engines.ts";
import { NO_SESSIONS } from "./sessions.fixture.ts";

const GROUP = { id: "g-quiz", name: "Quiz", projects: [{ id: "quizlab", name: "QuizLab", root: "apps/quizlab" }] };
const TURN: EngineHeard = { from: "turn" };
const WINDOW: EngineHeard = { from: "window" };

let workspace = "";
let said: string[] = [];
let at: GroupDirections;
beforeEach(() => {
  workspace = realpathSync(mkdtempSync(join(tmpdir(), "crew-directions-")));
  said = [];
  let clock = 1000;
  at = groupDirections({ workspace, group: () => GROUP, say: (words) => said.push(words), now: () => (clock += 1) });
});
afterEach(() => rmSync(workspace, { recursive: true, force: true }));

const pathOf = (list: string | null = GROUP.id): string => join(workspace, listPathOf(list));
const file = (list?: string | null): string => readFileSync(pathOf(list), "utf8");
const write = (text: string, list?: string | null): void => {
  mkdirSync(dirname(pathOf(list)), { recursive: true });
  writeFileSync(pathOf(list), text);
};
const one = (text: string): EngineDirection => {
  const found = at.read().find((each) => each.text === text);
  if (!found) throw new Error(`no line "${text}"`);
  return found;
};
const make = (change: EngineDirectionChange): string => {
  const made = at.change(change);
  if ("refusal" in made) throw new Error(made.refusal);
  return made.id;
};
const refusal = (change: EngineDirectionChange): string => {
  const made = at.change(change);
  return "refusal" in made ? made.refusal : "";
};
const add = (text: string, heard?: EngineHeard): string => make({ op: "add", text, reach: { to: "group" }, reason: "it took an hour", ...(heard ? { heard } : {}) });

describe("what the files say", () => {
  it("tells whom each line reaches, and which are new", () => {
    write("- Ask before you add a dependency.\n", null);
    write("- Keep questions short.\n- Test in Safari. [project: QuizLab]\n- Bake bread. [project: Bakery]\n- Start small. [first mate only; new; suggested by the first mate: cheap]\n");
    expect(at.read().map(({ text, reach, isNew, heard }) => ({ text, reach, isNew, heard }))).toEqual([
      { text: "Ask before you add a dependency.", reach: { to: "everywhere" }, isNew: false, heard: undefined },
      { text: "Keep questions short.", reach: { to: "group" }, isNew: false, heard: undefined },
      { text: "Test in Safari.", reach: { to: "project", name: "QuizLab", path: join(workspace, "apps/quizlab") }, isNew: false, heard: undefined },
      { text: "Bake bread.", reach: { to: "project", name: "Bakery", path: null }, isNew: false, heard: undefined },
      { text: "Start small.", reach: { to: "first-mate" }, isNew: true, heard: undefined },
    ]);
  });

  it("throws while a list cannot be read, and says so once until it can", () => {
    write("- Keep questions short.\n");
    chmodSync(pathOf(), 0);
    expect(() => at.read()).toThrow(/EACCES/);
    expect(() => at.read()).toThrow(/EACCES/);
    expect(said).toHaveLength(1);
    chmodSync(pathOf(), 0o600);
    expect(at.read()).toHaveLength(1);
  });
});

describe("a change by the engine's agents", () => {
  it("saves one with no words of the Owner's as new, with who and why, and one they said as approved", () => {
    add("Run the slow tests last.");
    add("Keep questions short.", TURN);
    expect(file()).toContain("- Run the slow tests last. [new; suggested by the first mate: it took an hour]\n- Keep questions short.\n");
    expect(one("Run the slow tests last.")).toMatchObject({ isNew: true, revision: 1 });
    expect(one("Run the slow tests last.").heard).toBeUndefined();
    expect(one("Keep questions short.")).toMatchObject({ isNew: false, heard: TURN });
  });

  it("puts each reach where it belongs", () => {
    make({ op: "add", text: "For all.", reach: { to: "everywhere" }, reason: "r", heard: TURN });
    make({ op: "add", text: "For one.", reach: { to: "project", name: "x", path: join(workspace, "apps/quizlab") }, reason: "r", heard: TURN });
    make({ op: "add", text: "For the mate.", reach: { to: "first-mate" }, reason: "r", heard: TURN });
    expect(file(null)).toContain("- For all.\n");
    expect(file()).toContain("- For one. [project: QuizLab (quizlab)]\n- For the mate. [first mate only]\n");
    expect(refusal({ op: "add", text: "For none.", reach: { to: "project", name: "Shop", path: "/shop" }, reason: "r", heard: TURN })).toContain('"Shop" is no project of this group');
  });

  it("changes an approved line only with words of the Owner's", () => {
    const id = add("Keep questions short.", TURN);
    const before = file();
    expect(refusal({ op: "revise", id, text: "Write long questions.", reason: "r" })).toContain("is approved by the captain");
    expect(refusal({ op: "retire", id, reason: "r" })).toContain("is approved by the captain");
    write("- Written by hand.\n");
    expect(refusal({ op: "retire", id: one("Written by hand.").id, reason: "r" })).toContain("is approved by the captain");
    write(before);
    make({ op: "revise", id, text: "Keep questions under 200 characters.", reason: "r", heard: { from: "card", card: "c-1" } });
    expect(one("Keep questions under 200 characters.")).toMatchObject({ id, revision: 2, heard: { from: "card", card: "c-1" } });
  });

  it("widens a line to every group only on the Owner's words", () => {
    const id = add("Run the slow tests last.");
    expect(refusal({ op: "revise", id, text: "Run the slow tests last.", reach: { to: "everywhere" }, reason: "r" })).toContain("widens to everywhere only");
    expect(make({ op: "revise", id, text: "Run the slow tests last.", reach: { to: "everywhere" }, reason: "r", heard: TURN })).toBe(id);
    expect(one("Run the slow tests last.")).toMatchObject({ id, revision: 2, reach: { to: "everywhere" } });
    expect(file()).not.toContain("it took an hour");
  });
});

describe("Keep and Dismiss", () => {
  it("keeps a new line: approved from the Owner's own window, under the same id", () => {
    const id = add("Run the slow tests last.");
    make({ op: "revise", id, text: "Run the slow tests last.", reason: "kept", heard: WINDOW });
    expect(file()).toContain("- Run the slow tests last.\n");
    expect(one("Run the slow tests last.")).toMatchObject({ id, isNew: false, heard: WINDOW, revision: 2 });
  });

  it("remembers a dismissed line, over a restart too, until the Owner asks for it", () => {
    make({ op: "retire", id: add("Run the slow tests last."), reason: "no", heard: WINDOW });
    expect(at.read()).toEqual([]);
    at = groupDirections({ workspace, group: () => GROUP, say: () => {} });
    expect(refusal({ op: "add", text: "run the slow tests LAST", reach: { to: "group" }, reason: "r" })).toContain("The captain dismissed this direction before");
    add("Run the slow tests last.", TURN);
    expect(one("Run the slow tests last.").heard).toEqual(TURN);
  });

  it("lets the Group Leader take back its own new line and suggest it again", () => {
    make({ op: "retire", id: add("Run the slow tests last."), reason: "no" });
    expect(add("Run the slow tests last.")).not.toBe("");
  });

  it("hears Keep on today's screen as well", () => {
    const id = add("Run the slow tests last.");
    const lists = directionLists({ workspace, now: () => 5000 });
    const [line] = lists.lines(GROUP.id, GROUP.projects);
    expect(line && lists.keep(line)).toBe(true);
    expect(one("Run the slow tests last.")).toMatchObject({ id, revision: 2, heard: WINDOW });
  });
});

describe("the Owner's edit and move in the popup", () => {
  const SHOP = { id: "g-shop", name: "Shop", projects: [] };
  const act = (method: string, text: string, more: Record<string, string>) => {
    const [line] = directionLists({ workspace }).lines(GROUP.id, GROUP.projects).filter((each) => each.text === text);
    return ownersDirections({ lists: directionLists({ workspace, now: () => 7000 }), group: () => Promise.resolve(GROUP), changed: () => at.changed() })[method]?.({ groupId: GROUP.id, id: line?.id ?? "", seen: [], ...more }, { from: APP_ID } as never);
  };
  /** What an engine keeps of the lines it told an agent. */
  const told = (of: GroupDirections = at) => of.read().map(({ id, text, reach }) => ({ id, text, scopeName: reach.to }));

  it("are heard at once, and tell an agent the old words, the new ones and the new place", async () => {
    write("- Be brief.\n- Ask first.\n");
    const heard = vi.fn();
    at.onChange(heard);
    const before = told();
    expect(await act("directions.edit", "Be brief.", { text: "Be very brief." })).toMatchObject({ status: "done" });
    expect(await act("directions.move", "Ask first.", { to: "everywhere" })).toMatchObject({ status: "done" });
    expect(heard).toHaveBeenCalledTimes(2);
    expect(endedDirections(before, told())?.split("\n").slice(1)).toEqual(['- changed: "Be brief." is now "Be very brief."', '- "Ask first." was for group and is now for everywhere']);
    expect(one("Be very brief.")).toMatchObject({ isNew: false, heard: WINDOW });
  });

  it("tell the agents of another group that a line which no longer concerns them is gone", async () => {
    write("- Ask first.\n", null);
    const shop = groupDirections({ workspace, group: () => SHOP, say: () => {} });
    const before = told(shop);
    await act("directions.move", "Ask first.", { to: "group" });
    expect(endedDirections(before, told(shop))).toContain('- taken back: "Ask first."');
    expect(told(shop)).toEqual([]);
  });
});

describe("an id with its revision", () => {
  const seen = (text: string): string => `${one(text).id}@${one(text).revision}`;

  it("is over once the words are changed by hand", () => {
    const id = add("Merge what is rated low.", TURN);
    write(file().replace("rated low", "rated high"));
    expect(at.read().some((each) => each.id === id)).toBe(false);
    expect(one("Merge what is rated high.").heard).toBeUndefined();
  });

  it("is over once the line is marked new by hand", () => {
    add("Merge what is rated low.", TURN);
    const before = seen("Merge what is rated low.");
    write(file().replace("rated low.", "rated low. [new]"));
    expect(seen("Merge what is rated low.")).not.toBe(before);
    expect(one("Merge what is rated low.")).toMatchObject({ isNew: true });
    expect(one("Merge what is rated low.").heard).toBeUndefined();
  });

  it("never comes back with a line that went and was written again", () => {
    const id = add("Merge what is rated low.", TURN);
    make({ op: "revise", id, text: "Merge nothing.", reason: "r", heard: TURN });
    write(`${file()}- Merge what is rated low.\n`);
    expect(one("Merge nothing.").id).toBe(id);
    expect(one("Merge what is rated low.").id).not.toBe(id);
    make({ op: "retire", id, reason: "r", heard: TURN });
    expect(at.read().map((each) => each.id)).not.toContain(id);
    expect(one("Merge what is rated low.").heard).toBeUndefined();
  });

  it("is the one asked for when the engine chose it before", () => {
    expect(make({ op: "add", id: "d-abc123", text: "Keep questions short.", reach: { to: "group" }, reason: "r", heard: TURN })).toBe("d-abc123");
    expect(refusal({ op: "add", id: "d-abc123", text: "Another.", reach: { to: "group" }, reason: "r", heard: TURN })).toContain("already exists");
    at = groupDirections({ workspace, group: () => GROUP, say: () => {} });
    expect(one("Keep questions short.").id).toBe("d-abc123");
  });

  it("tells the steps there were, the newest first", () => {
    const id = add("Run the slow tests last.");
    make({ op: "revise", id, text: "Run no slow tests.", reason: "r", heard: TURN });
    expect(one("Run no slow tests.").history).toMatchObject([
      { revision: 2, op: "revise", text: "Run no slow tests.", heard: TURN },
      { revision: 1, op: "publish", text: "Run the slow tests last.", reason: "it took an hour" },
    ]);
  });
});

describe("the engines", () => {
  it("each hear a change of a list made by hand", async () => {
    const heard: string[] = [];
    const startEngine: StartEngine = ({ dataDir, directions }) => {
      directions?.onChange(() => heard.push(`${/g-\w+/.exec(dataDir)?.[0]}: ${directions.read().map(({ text }) => text).join(" ")}`));
      return Promise.resolve({ facts: () => ({ models: 0, openTasks: 0, openCards: 0 }), sessions: NO_SESSIONS, cards: NO_CARDS, records: NO_RECORDS, holding: () => NOBODY, crew: () => new Map(), task: () => undefined, ask: () => Promise.resolve(null), onNews: () => () => {}, note: () => {}, stop: () => Promise.resolve() });
    };
    const engines = enginesOf({ workspace, version: "1.0.0", pomadeRun: () => "run-1", textsOf: () => ({ firstmate: () => ({}), crewmate: () => undefined }), load: () => Promise.resolve(startEngine), say: () => {} });
    await engines.follow([GROUP, { id: "g-shop", name: "Shop", projects: [] }]);
    write("- Keep questions short.\n");
    await vi.waitFor(() => expect(heard).toContain("g-quiz: Keep questions short."), 5000);
    write("- Ask first.\n", null);
    await vi.waitFor(() => expect(heard).toEqual(expect.arrayContaining(["g-quiz: Ask first. Keep questions short.", "g-shop: Ask first."])), 5000);
    await engines.stop();
  });
});
