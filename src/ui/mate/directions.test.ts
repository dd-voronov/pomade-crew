import { expect, it } from "vitest";

import type { Direction, Reach } from "../../directions/api";
import { approvedParts, originWords } from "./directions";

const line = (text: string, reach: Reach, more: Partial<Direction> = {}): Direction => ({ id: `d-${text}`, text, reach, list: "group", isNew: false, ...more });
const QUIZ: Reach = { to: "project", id: "quizlab", name: "QuizLab" };

it("puts the approved lines under whom they reach, and leaves out a heading with none", () => {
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
    ["Project QuizLab", ["b", "e"]],
    ["Project Attic, not in this group", ["c"]],
    ["First mate only", ["a"]],
  ]);
});

it("says who suggested a new line, and only whom it reaches when a person wrote it", () => {
  const said = (suggestedBy?: string) => originWords(line("a", { to: "group" }, { isNew: true, ...(suggestedBy === undefined ? {} : { suggestedBy }) }), "Shop");
  expect(said("the first mate")).toBe("The whole Shop group · suggested by First mate");
  expect(said("the crewmate of QUIZ-3")).toBe("The whole Shop group · suggested by QUIZ-3, through the first mate");
  expect(said("Nora")).toBe("The whole Shop group · suggested by Nora");
  expect(said()).toBe("The whole Shop group");
});
