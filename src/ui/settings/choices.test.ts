import { expect, it } from "vitest";

import type { ProjectRoster } from "../../tasks/projectRoster";
import { modelName } from "./choices";

const roster: ProjectRoster = { agents: [{ agent: "a", name: "a", provider: "claude", account: null, blocked: null, models: [{ model: "fable", name: "The fable", efforts: null, blocked: null, leftPercent: null }] }], accounts: [] };

it("models are named as the Agents app names them, and one it does not have by its id", () => {
  expect(modelName(roster, "fable")).toBe("The fable");
  expect(modelName(roster, "opus-9")).toBe("Opus-9");
  expect(modelName(undefined, "fable")).toBe("Fable");
});
