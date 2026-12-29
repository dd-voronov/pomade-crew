// What this Mac, the workspace and Pomade hold of the Group Leaders is under the process's name, "first mate". These are
// such files, keys and tabs as they lie there, written out: a changed name in the code would lose what they hold.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import manifest from "../../app/manifest.json" with { type: "json" };
import { GROUP_LEADER_MODEL_KEY, groupLeaderPickOf, STARTING_TABLE } from "../tasks/models.ts";
import { ownMates } from "./engine/ownMates.ts";
import { mateStates } from "./mates/mateState.ts";
import { GROUP_LEADER, mateScreen } from "./provider/facts.ts";
import { groupLeaderOf } from "./provider/memberSessions.ts";

let state = "";
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), "crew-saved-names-"));
});
afterEach(() => rmSync(state, { recursive: true, force: true }));
const say = (words: string): void => {
  throw new Error(words);
};

it("goes on with the conversations of `own-first-mates.json`", async () => {
  const file = join(state, "own-first-mates.json");
  writeFileSync(file, '{"g-study":{"session":"s-1","endedAt":5}}\n');
  const shelf = { put: vi.fn(), go: vi.fn() };
  const mates = ownMates({ state, shelf, say });
  expect(mates.endedAt("g-study")).toBe(5);
  await mates.started("g-study", { mate: { present: () => "s-1", fresh: () => Promise.resolve(true) } });
  expect(shelf.put).not.toHaveBeenCalled();
  expect(readFileSync(file, "utf8")).toBe('{"g-study":{"session":"s-1","endedAt":5}}\n');
});

it("reads what `first-mates/` keeps of one in a terminal", () => {
  mkdirSync(join(state, "first-mates"));
  writeFileSync(join(state, "first-mates/g-study.json"), '{"session":{"id":"s-1"},"waiting":[],"told":["x"],"answered":{}}\n');
  const states = mateStates(state, say);
  expect([states.groups(), states.read("g-study").told]).toEqual([["g-study"], ["x"]]);
});

it("runs on the model that `firstMateModel` names", () => {
  expect(GROUP_LEADER_MODEL_KEY).toBe("firstMateModel");
  expect(groupLeaderPickOf({ model: "sonnet", effort: "low" }, STARTING_TABLE)).toEqual({ model: "sonnet", effort: "low" });
});

it("has the screen that was open, and is the same member to the Agents app", () => {
  expect(manifest.screens["first-mate"]).toEqual({ title: "Group Leader" });
  expect(manifest.groupRow).toEqual({ title: "Group Leader", icon: "flag.svg", screen: "first-mate" });
  expect(mateScreen("g-study")).toEqual({ screen: { screen: "first-mate", key: "g-study" } });
  expect([groupLeaderOf("g-study"), GROUP_LEADER.id]).toEqual(["first-mate:g-study", "first-mate"]);
});
