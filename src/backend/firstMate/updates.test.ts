import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vitest";

import { tempFolder } from "../tasks.fixture.ts";
import { crewUpdates, type UpdatesOptions } from "./updates.ts";

// T-072: one card about an update for the whole workspace, once on this Mac.
const releases = ["0.4.0", "0.3.1", "0.3.0", "0.2.2"].map((version) => ({ version, changes: [{ title: `New in ${version}`, text: "Try it." }] }));

function mac({ hasRun = true } = {}) {
  const [state, workspace] = [tempFolder(), tempFolder()];
  if (hasRun) mkdirSync(join(workspace, "Apps/pomade-crew/engine/g-shop"), { recursive: true });
  const said: string[] = [];
  const start = (version: string, more: Partial<UpdatesOptions> = {}) => crewUpdates({ state, workspace, version, releases, say: (words) => said.push(words), ...more });
  /** What the card says after a start at this version: from, to, and the versions whose changes it has. */
  const told = (version: string, more?: Partial<UpdatesOptions>) => {
    const card = start(version, more).card();
    return card && [card.from, card.to, card.releases.map((each) => each.version)];
  };
  return { state, said, start, told };
}

it("tells of a newer version until the Owner closes the card, and never of the same or an older one", () => {
  const { start, told } = mac();
  start("0.3.0").close();
  expect(told("0.3.0")).toBeUndefined();
  expect(told("0.3.1")).toEqual(["0.3.0", "0.3.1", ["0.3.1"]]);
  expect(told("0.3.1")).toEqual(["0.3.0", "0.3.1", ["0.3.1"]]);
  start("0.3.1").close();
  expect(told("0.3.1")).toBeUndefined();
  expect(told("0.4.0")).toEqual(["0.3.1", "0.4.0", ["0.4.0"]]);
  expect(told("0.3.1")).toBeUndefined();
});

it("puts the versions that were skipped, or whose card was not closed, into one card", () => {
  const skipped = mac();
  skipped.start("0.2.2").close();
  expect(skipped.told("0.4.0")).toEqual(["0.2.2", "0.4.0", ["0.4.0", "0.3.1", "0.3.0"]]);
  // Back at an older version with that card unread.
  expect(skipped.told("0.3.1")).toBeUndefined();
  const unread = mac();
  unread.start("0.3.0").close();
  unread.start("0.3.1");
  expect(unread.told("0.4.0")).toEqual(["0.3.0", "0.4.0", ["0.4.0", "0.3.1"]]);
});

it("with no version recorded tells a workspace that Crew ran in what came from 0.3.0 on, and a first use of Crew nothing", () => {
  expect(mac().told("0.3.1")).toEqual([undefined, "0.3.1", ["0.3.1", "0.3.0"]]);
  const first = mac({ hasRun: false });
  expect(first.told("0.3.1")).toBeUndefined();
  expect(first.told("0.4.0")).toEqual(["0.3.1", "0.4.0", ["0.4.0"]]);
});

it("records the version alone while the crew works in Pomade's terminals", () => {
  const { told } = mac();
  expect(told("0.3.0", { quiet: true })).toBeUndefined();
  expect(told("0.3.1", { quiet: true })).toBeUndefined();
  expect(told("0.3.1")).toBeUndefined();
  expect(told("0.4.0")).toEqual(["0.3.1", "0.4.0", ["0.4.0"]]);
});

it("keeps the card and says so when its closing could not be saved", () => {
  const { state, start, said } = mac();
  const updates = start("0.3.1");
  rmSync(state, { recursive: true });
  writeFileSync(state, "");
  expect(updates.close()).toBe("This could not be saved, so the card stays.");
  expect(updates.card()?.to).toBe("0.3.1");
  expect(said).toHaveLength(1);
});
