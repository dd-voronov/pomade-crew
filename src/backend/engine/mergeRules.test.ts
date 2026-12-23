// Which merges that nobody pressed are the Owner's after all, by the words of their standing directions over real files.

import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { EngineMerge, EngineMergeRules } from "../../engine/contract.ts";
import { listPathOf } from "../directionLists.ts";
import { groupDirections } from "./directions.ts";
import { mergeRules } from "./mergeRules.ts";

const GROUP = { id: "g-quiz", name: "Quiz", projects: [{ id: "quizlab", name: "QuizLab", root: "apps/quizlab" }] };
const RATED = Object.fromEntries(["blast", "behavior", "undo", "evidence", "sensitivity", "novelty", "deps"].map((name) => [name, { level: "low" as const, why: "small" }]));

let workspace = "";
let rules: EngineMergeRules;
beforeEach(() => {
  workspace = realpathSync(mkdtempSync(join(tmpdir(), "crew-merge-rules-")));
  rules = mergeRules(groupDirections({ workspace, group: () => GROUP, say: () => {} }));
});
afterEach(() => rmSync(workspace, { recursive: true, force: true }));

const fileOf = (list: string | null = GROUP.id): string => join(workspace, listPathOf(list));
const write = (line: string, list?: string | null): void => {
  mkdirSync(dirname(fileOf(list)), { recursive: true });
  writeFileSync(fileOf(list), `- ${line}\n`);
};
const asked = (merge: Partial<EngineMerge> = {}): string | undefined => rules.asks({ project: join(workspace, "apps/quizlab"), chosen: false, ...merge })?.card;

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
