// Which merges that nobody pressed are the Owner's after all, by the words of their standing directions over real files.

import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { APP_ID } from "../../app.ts";
import type { EngineMerge, EngineMergeRules, EngineReach } from "../../engine/contract.ts";
import { directionLists, listPathOf } from "../directionLists.ts";
import { ownersDirections } from "../directionService.ts";
import { type GroupDirections, groupDirections } from "./directions.ts";
import { mergeRules } from "./mergeRules.ts";

const GROUP = { id: "g-quiz", name: "Quiz", projects: [{ id: "quizlab", name: "QuizLab", root: "apps/quizlab" }] };
const RATED = Object.fromEntries(["blast", "behavior", "undo", "evidence", "sensitivity", "novelty", "deps"].map((name) => [name, { level: "low" as const, why: "small" }]));

let workspace = "";
let directions: GroupDirections;
let rules: EngineMergeRules;
beforeEach(() => {
  workspace = realpathSync(mkdtempSync(join(tmpdir(), "crew-merge-rules-")));
  directions = groupDirections({ workspace, group: () => GROUP, say: () => {} });
  rules = mergeRules(directions);
});
afterEach(() => rmSync(workspace, { recursive: true, force: true }));

const project = (): string => join(workspace, "apps/quizlab");
const fileOf = (list: string | null = GROUP.id): string => join(workspace, listPathOf(list));
const write = (line: string, list?: string | null): void => {
  mkdirSync(dirname(fileOf(list)), { recursive: true });
  writeFileSync(fileOf(list), `- ${line}\n`);
};
const asked = (merge: Partial<EngineMerge> = {}): string | undefined => rules.asks({ project: project(), chosen: false, ...merge })?.card;

describe("a merge nobody pressed", () => {
  it.each([
    "Ask me first.",
    "Ask me before changing the login.",
    "Always ask before a merge. [new; suggested by the first mate: safer]",
    "Merges are my call.",
    "Wait for my yes before merging.",
    "Merge only docs on your own.",
    "Перед мержем спроси меня.",
    "Не мержи без меня.",
    "Ask me before you merge. [project: QuizLab]",
    "Ask me before you merge. [first mate only]",
  ])("is the Owner's under: %s", (line) => {
    write(line);
    expect(asked()).toContain("leaves this merge to you");
  });

  it.each([
    "Keep questions short.",
    "Ask me when unsure.",
    "Merge docs without asking.",
    "Squash the commits of a merge.",
    "Do not ask me about merges.",
    "Ask me before you merge. [project: Bakery]",
    "Ask me before you start a fourth crewmate. [first mate only]",
  ])("goes on under: %s", (line) => {
    write(line);
    expect(asked()).toBeUndefined();
  });

  it("is weighed by the ratings a line names, and one left out asks", () => {
    write("Ask me when anything is rated high.");
    expect(asked({ ratings: RATED })).toBeUndefined();
    expect(asked({ ratings: { ...RATED, undo: { level: "high", why: "sends mail" } } })).toContain("Rated above that: Undo.");
    expect(asked()).toContain("gave no rating");
    write("Ask me when the risk feels off.");
    expect(asked({ ratings: RATED })).toContain("cannot read which ratings");
  });

  it("goes on for a task the Owner themselves set to merge, whatever a line for all says", () => {
    write("Ask me before you merge.", null);
    expect(asked({ chosen: true })).toBeUndefined();
    expect(asked()).toBeDefined();
  });

  it("is the Owner's while a list cannot be read, also for a task they set to merge", () => {
    write("Keep questions short.", null);
    chmodSync(fileOf(null), 0);
    expect(asked()).toMatch(/cannot be read now.*waits for you.*EACCES/);
    expect(asked({ chosen: true })).toContain("cannot be read now");
    chmodSync(fileOf(null), 0o600);
    expect(asked()).toBeUndefined();
  });
});

describe("a merge the Group Leader names a direction for", () => {
  /** A line saved with the Owner's words, or as the Group Leader's own idea; gives the engine's name of it. */
  const saved = (text: string, { isHeard = true, reach = { to: "group" } as EngineReach } = {}): string => {
    const made = directions.change({ op: "add", text, reach, reason: "less asking", ...(isHeard ? { heard: { from: "turn" } } : {}) });
    if (!("id" in made)) throw new Error(made.refusal);
    return made.id;
  };
  const under = (id: string, merge: Partial<EngineMerge> = {}): string | undefined => {
    const made = rules.permits({ project: project(), ratings: RATED, chosen: false, ...merge }, id);
    return "agent" in made ? made.agent : undefined;
  };

  it("goes under an approved line, in the words and the revision it has now", () => {
    const id = saved("Merge docs without asking.");
    expect(rules.permits({ project: project(), chosen: false }, `d:${id}`)).toEqual({ direction: { id, revision: 1, words: "Merge docs without asking." } });
    directions.change({ op: "revise", id, text: "Merge docs and tests without asking.", reason: "tests too", heard: { from: "turn" } });
    expect(rules.permits({ project: project(), chosen: false }, id)).toMatchObject({ direction: { revision: 2 } });
  });

  it("goes by the new words of a line the Owner edited, never by its old ones", async () => {
    const id = saved("Merge docs without asking.");
    const edit = async (text: string): Promise<void> => {
      const [line] = directions.lines();
      const handlers = ownersDirections({ lists: directionLists({ workspace }), group: () => Promise.resolve(GROUP), changed: () => {} });
      expect(await handlers["directions.edit"]?.({ groupId: GROUP.id, id: line?.line.id ?? "", text, seen: [] }, { from: APP_ID } as never)).toMatchObject({ status: "done" });
    };
    await edit("Merges are my call.");
    expect(under(id)).toContain("keeps merges for the captain");
    expect(asked()).toContain("Merges are my call.");
    await edit("Merge what is low on everything without asking.");
    expect(under(id, { ratings: { ...RATED, undo: { level: "high", why: "sends mail" } } })).toContain("Undo is rated high");
    expect(rules.permits({ project: project(), ratings: RATED, chosen: false }, id)).toEqual({ direction: { id, revision: 3, words: "Merge what is low on everything without asking." } });
  });

  it("is refused under a line the Owner did not approve, by the record", () => {
    expect(under(saved("Merge docs without asking.", { isHeard: false }))).toContain("is new");
    write("Merge everything without asking.");
    const [line] = directions.lines();
    expect(under(line?.name ?? "")).toContain("approved in the file alone");
  });

  it("is refused under a line of another project, of another matter, that keeps merges, and under one that is gone", () => {
    const quizlab = saved("Merge docs without asking.", { reach: { to: "project", name: "QuizLab", path: project() } });
    expect(under(quizlab)).toBeUndefined();
    expect(under(quizlab, { project: join(workspace, "apps/bakery") })).toContain("not for this task's project");
    expect(under(saved("Keep questions short."))).toContain("does not speak of merges");
    expect(under(saved("Merges are my call."))).toContain("keeps merges for the captain");
    expect(under("nowhere")).toContain("no direction d:nowhere exists now");
  });

  it("needs the ratings the line names, given and met", () => {
    const id = saved("Merge what is low on everything without asking.");
    expect(under(id)).toBeUndefined();
    expect(under(id, { ratings: {} })).toContain("did not give");
    expect(under(id, { ratings: { ...RATED, undo: { level: "high", why: "sends mail" } } })).toContain("Undo is rated high");
    expect(under(saved("Merge when the risk feels fine."))).toContain("words Crew does not read");
  });

  it("is refused while another line says to ask, and while a list cannot be read", () => {
    const id = saved("Merge docs without asking.");
    write("Ask me before you merge.", null);
    expect(under(id)).toContain("leaves it to the captain");
    chmodSync(fileOf(null), 0);
    expect(under(id)).toContain("cannot be read now");
    chmodSync(fileOf(null), 0o600);
  });
});

describe("what the group merges without the Owner", () => {
  const { undo: _undo, ...withoutUndo } = RATED;
  const RATINGS: Record<string, EngineMerge["ratings"]> = {
    "all low": RATED,
    "one medium": { ...RATED, deps: { level: "medium", why: "a new package" } },
    "one high": { ...RATED, undo: { level: "high", why: "sends mail" } },
    "one missing": withoutUndo,
    none: undefined,
  };
  it.each([
    ["nothing", []],
    ["low", ["all low"]],
    ["everything", Object.keys(RATINGS)],
  ] as const)("chosen %s, is let through with the ratings: %j", (choice, through) => {
    const { alone } = mergeRules(directions, () => choice);
    const passed = Object.entries(RATINGS).flatMap(([name, ratings]) => (alone({ project: project(), chosen: false, ...(ratings ? { ratings } : {}) }) ? [name] : []));
    expect(passed).toEqual(through);
  });

  it("is read at every look, and is nothing without a choice", () => {
    let choice: "nothing" | "everything" = "everything";
    const { alone } = mergeRules(directions, () => choice);
    const merge = { project: project(), chosen: false, ratings: RATED };
    expect(alone(merge)).toBe(true);
    choice = "nothing";
    expect(alone(merge)).toBe(false);
    expect(rules.alone(merge)).toBe(false);
  });

  it("takes nothing from a direction that asks, and from lists that cannot be read", () => {
    rules = mergeRules(directions, () => "everything");
    expect(asked({ ratings: RATED })).toBeUndefined();
    write("Ask me before you merge.");
    expect(asked({ ratings: RATED })).toContain("leaves this merge to you");
    chmodSync(fileOf(), 0);
    expect(asked({ ratings: RATED })).toContain("cannot be read now");
    chmodSync(fileOf(), 0o600);
  });
});
