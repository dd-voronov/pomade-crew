import { expect, it } from "vitest";

import { encode } from "../process/local/toon.ts";

it("writes data as TOON", () => {
  expect(
    encode({
      title: "Flour is low",
      quoted: 'error: "no"',
      line: "a\nb",
      number: "42",
      negative: "-1",
      empty: "",
      count: 2,
      none: null,
      left: undefined,
      answer: { label: "Buy", at: 3 },
      words: ["a", "b, c"],
      nothing: [],
      rows: [
        { id: "x", ok: true },
        { id: "y", ok: false },
      ],
      mixed: [{ id: "x", deep: { a: 1 } }, "plain"],
    }),
  ).toBe(
    [
      "title: Flour is low",
      'quoted: "error: \\"no\\""',
      'line: "a\\nb"',
      'number: "42"',
      'negative: "-1"',
      'empty: ""',
      "count: 2",
      "none: null",
      "answer:",
      "  label: Buy",
      "  at: 3",
      'words[2]: a,"b, c"',
      "nothing[0]:",
      "rows[2]{id,ok}:",
      "  x,true",
      "  y,false",
      "mixed[2]:",
      "  - id: x",
      "    deep:",
      "      a: 1",
      "  - plain",
    ].join("\n"),
  );
});
