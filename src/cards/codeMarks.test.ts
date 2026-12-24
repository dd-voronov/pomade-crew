import { expect, it } from "vitest";

import { runsOf, withoutCodeMarks } from "./codeMarks.ts";

/** Each run's words, the code in brackets, a link with its number. */
const drawn = (text: string, links: Parameters<typeof runsOf>[1] = []): string[] =>
  runsOf(text, links).map(({ code, pieces }) => {
    const words = pieces.map(({ text: part, link }) => (link === undefined ? part : `${part}→${link}`)).join("|");
    return code ? `[${words}]` : words;
  });
const LINKS = [{ name: "docs/plan.md", paths: ["quiz/docs/plan.md"] }];

it("shows a title's code without its marks, and leaves a mark without its pair", () => {
  expect(withoutCodeMarks("Merge the empty list fix in `average`")).toBe("Merge the empty list fix in average");
  expect(withoutCodeMarks("Run `a` and `b`, not `this")).toBe("Run a and b, not `this");
  expect(withoutCodeMarks("```\nx\n```")).toBe("```\nx\n```");
});

it.each([
  ["code at an end", "Fix `best`", ["Fix ", "[best]"]],
  ["two of them, and a mark alone", "`a` and `b`, not `c", ["[a]", " and ", "[b]", ", not `c"]],
  ["a file whose link stands for the whole of it", "Read `docs/plan.md` now", ["Read |docs/plan.md→0| now"]],
  ["a file within a command", "Run `cat docs/plan.md` now", ["Run ", "[cat |docs/plan.md→0]", " now"]],
  ["code beside a file's link", "Move `best` to docs/plan.md", ["Move ", "[best]", " to |docs/plan.md→0"]],
  ["the words of a Markdown link", "See [`the plan`](docs/plan.md)", ["See |the plan→0"]],
])("tells the code of a text from the rest: %s", (_what, text, runs) => {
  expect(drawn(text, LINKS)).toEqual(runs);
});
