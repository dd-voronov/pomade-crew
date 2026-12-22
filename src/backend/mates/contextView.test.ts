import { describe, expect, it } from "vitest";

import { changesSince, type Sections } from "./contextView.ts";

const FACTS: Sections = { zone: { whole: "Europe/Madrid" }, tasks: { rows: [{ id: "Q-1", value: { state: "working" } }, { id: "Q-2", value: { state: "idle" } }] }, notes: { rows: [] } };

describe("what a conversation is told of its facts", () => {
  const first = changesSince(undefined, FACTS);

  it("is all of them at its start, and nothing while they stand", () => {
    expect(first.told).toMatchObject({ zone: "Europe/Madrid", tasks: [{ state: "working" }, { state: "idle" }] });
    expect(first.told).not.toHaveProperty("notes");
    expect(Object.keys(changesSince(first.view, FACTS).told)).toEqual(["delivery"]);
  });

  it("is later the rows that changed, came or went, and a section that is no more", () => {
    const { told } = changesSince(first.view, { zone: { whole: undefined }, tasks: { rows: [{ id: "Q-1", value: { state: "idle" } }, { id: "Q-3", value: { state: "open" } }] } });
    expect(told).toMatchObject({ tasks: { changed: [{ state: "idle" }, { state: "open" }], removed: ["Q-2"] }, removed_sections: ["zone"] });
    expect(told).not.toHaveProperty("zone");
  });
});
