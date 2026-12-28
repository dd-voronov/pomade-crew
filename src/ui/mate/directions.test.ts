import { expect, it } from "vitest";

import type { Direction, Reach } from "../../directions/api";
import { approvedParts, goneWords, originWords, otherPlace, stillHeld, takes, withHeld } from "./directions";

const line = (text: string, reach: Reach, more: Partial<Direction> = {}): Direction => ({ id: `d-${text}`, text, reach, list: "group", isNew: false, ...more });
const QUIZ: Reach = { to: "project", id: "quizlab", name: "QuizLab" };

it("puts the approved lines under whom they reach, and leaves out a heading with none, but for the two that lines are moved between", () => {
  const lines = [
    line("a", { to: "first-mate" }),
    line("b", QUIZ),
    line("c", { to: "project", id: null, name: "Attic" }),
    line("d", { to: "everywhere" }),
    line("e", QUIZ),
    line("f", { to: "group" }, { isNew: true }),
  ];
  expect(approvedParts(lines, "Shop").map((part) => [part.heading, part.lines.map(({ text }) => text)])).toEqual([
    ["Every group", ["d"]],
    ["The whole Shop group", []],
    ["Project QuizLab", ["b", "e"]],
    ["Project Attic, not in this group", ["c"]],
    ["Group Leader only", ["a"]],
  ]);
  expect(approvedParts([line("a", { to: "first-mate" })], "Shop").map(({ heading }) => heading)).toEqual(["Group Leader only"]);
});

it("moves a line between the group and all groups, and none that is for a project or the Group Leader", () => {
  const [own, all] = [line("a", { to: "group" }), line("b", { to: "everywhere" }, { list: "everywhere" })];
  expect([own, all, line("c", QUIZ), line("d", { to: "first-mate" })].map(otherPlace)).toEqual(["everywhere", "group", undefined, undefined]);
  expect([takes("everywhere", own), takes("group", own), takes("group", { ...own, isNew: true }), takes("group", line("c", QUIZ, { isNew: true }))]).toEqual([true, false, true, false]);
});

it("keeps a line that is edited as it was and where it was, until the list after the edit", () => {
  const [a, b, c] = [line("a", { to: "group" }), line("b", { to: "group" }), line("c", { to: "group" })];
  const held = { line: b, at: 1, seen: [] };
  expect(withHeld([a, c], [held])).toEqual([a, b, c]);
  expect(withHeld([a, { ...b, isNew: true }, c], [held])[1]).toBe(b);
  const list = [a, b, c];
  expect(stillHeld([{ ...held, until: list }], list)).toHaveLength(1);
  expect(stillHeld([{ ...held, until: list }], [...list])).toEqual([]);
});

it("says what another hand has made of a line, with the words the Owner wrote", () => {
  const was = line("a", { to: "group" });
  expect(goneWords("Not saved", was, line("b", { to: "group" }), "Shop", "c")).toEqual(["Not saved: the direction was changed meanwhile. It now says: “b”", "You wrote: “c”"]);
  expect(goneWords("Not moved", was, { ...was, reach: { to: "everywhere" } }, "Shop")).toEqual(["Not moved: the direction was moved meanwhile. It is now under “Every group”."]);
  expect(goneWords("Not moved", was, undefined, "Shop")[0]).toContain("changed or removed meanwhile");
});

it("says who suggested a new line, and only whom it reaches when a person wrote it", () => {
  const said = (suggestedBy?: string) => originWords(line("a", { to: "group" }, { isNew: true, ...(suggestedBy === undefined ? {} : { suggestedBy }) }), "Shop");
  expect(said("the first mate")).toBe("The whole Shop group · suggested by Group Leader");
  expect(said("the crewmate of QUIZ-3")).toBe("The whole Shop group · suggested by QUIZ-3, through the Group Leader");
  expect(said("Nora")).toBe("The whole Shop group · suggested by Nora");
  expect(said()).toBe("The whole Shop group");
});
