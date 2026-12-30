import { expect, it } from "vitest";

import { compareVersions, notesProblem } from "./whatsNew.ts";

// T-072: a version cannot be built without notes, or its update card would be empty.
it("refuses a build whose version has no notes, or a change without words", () => {
  const change = { title: "Team leads take big tasks", text: "A lead gives you one merge card." };
  expect(notesProblem("0.3.0", [{ version: "0.3.0", changes: [change] }])).toBeUndefined();
  expect(notesProblem("0.3.1", [{ version: "0.3.0", changes: [change] }])).toContain("no notes for 0.3.1");
  expect(notesProblem("0.3.0", [{ version: "0.3.0", changes: [] }])).toContain("no notes for 0.3.0");
  expect(notesProblem("0.3.0", [{ version: "0.3.0", changes: [change, { ...change, text: " " }] }])).toContain("without a title or a text at 0.3.0");
});

it("orders versions by their numbers", () => {
  expect(["0.10.0", "0.9.2", "0.3.0", "0.2.10", "0.2.9"].sort(compareVersions)).toEqual(["0.2.9", "0.2.10", "0.3.0", "0.9.2", "0.10.0"]);
});
