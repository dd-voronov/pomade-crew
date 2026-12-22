import { expect, it } from "vitest";

import { type MergedUnder, withMergedList } from "./mergedWithoutAsking.ts";

const merge = (key: string, more: Partial<MergedUnder> = {}): MergedUnder => ({ taskId: `id-${key}`, key, title: "Say how long", direction: "Docs merge without asking.", ...more });
const itemsIn = (body: string): string[] => [...body.matchAll(/<strong>([^<]+)</g)].map(([, key = ""]) => key);

it("leaves a body alone when nothing merged without asking", () => {
  expect(withMergedList("<p>Done.</p>", [])).toBe("<p>Done.</p>");
});

it("keeps what the version before listed, each merge once, whatever the agent sends back", () => {
  const first = withMergedList("<p>Done.</p>", [merge("QUIZ-1")]);
  const second = withMergedList(first.replace("Done.", "All done."), [merge("QUIZ-1"), merge("QUIZ-2")], first);
  expect(itemsIn(second)).toEqual(["QUIZ-1", "QUIZ-2"]);
  expect(second).toContain("<p>All done.</p>");
  expect(second.match(/Merged without asking/g)).toHaveLength(1);
  // An agent that drops the list does not take it off its card.
  expect(itemsIn(withMergedList("<p>Short.</p>", [], second))).toEqual(["QUIZ-1", "QUIZ-2"]);
});

it("writes the words of a task and a direction as words", () => {
  expect(withMergedList("", [merge("QUIZ-1", { title: "<b>x</b>", direction: "a & b" })])).toMatch(/&lt;b&gt;x&lt;\/b&gt;: under “a &amp; b”/);
});
