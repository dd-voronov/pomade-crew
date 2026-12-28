/**
 * What the captain chose for all work of one host to merge without them (`HostMergeRules.alone`), behind the one merge
 * gate: the rules of Crew's backend (`src/backend/engine/mergeRules.ts`) over a real CrewSupervisor and change
 * delivery. The stand-in GitHub counts what was merged; the last cases land a real branch of a project without a host.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { RiskDeclaration } from "@shared/cards";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  setup,
  tick,
} from "../../../tests/helpers/crewHarness";
import { APPROVED, approved, editPolicies, gitRepo } from "../../../tests/helpers/crewHarnessGit";
import type { HostMergeRules } from "./hostMerges";
import { mergesByHostsChoice } from "./settleRefusals";

vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);

fakeCrewTimersEachTest();

type Choice = "nothing" | "low" | "everything";
type Line = { name: string; line: object; direction: object };

// Read by Node itself: Crew's code is no part of the engine's type check or bundle.
let mergeRules: (directions: { lines: () => Line[] }, choice: () => Choice) => HostMergeRules;
beforeAll(async () => {
  const path = join(import.meta.dirname, "../../../../src/backend/engine/mergeRules.ts");
  ({ mergeRules } = (await import(/* @vite-ignore */ pathToFileURL(path).href)) as {
    mergeRules: typeof mergeRules;
  });
});

/** The rules with a choice and directions that a test changes as it goes. */
function chosen(choice: Choice, directions: string[] | "unreadable" = []) {
  const now = { choice, directions };
  const lines = (): Line[] => {
    if (now.directions === "unreadable") throw new Error("the disk is away");
    return now.directions.map((text, at) => ({
      name: `d${at}`,
      line: { heard: { from: "turn" } },
      direction: { text, reach: { to: "group" }, revision: 1, isNew: false },
    }));
  };
  return { now, rules: mergeRules({ lines }, () => now.choice) };
}

const LOW = Object.fromEntries(
  ["blast", "behavior", "undo", "evidence", "sensitivity", "novelty", "deps"].map((name) => [
    name,
    { level: "low", why: "small" },
  ]),
) as RiskDeclaration;
const MEDIUM: RiskDeclaration = { ...LOW, deps: { level: "medium", why: "a new package" } };
const RATINGS = {
  low: LOW,
  "one medium": MEDIUM,
  none: undefined,
};

const TITLE = "Ready to merge the meter";
type Harness = Awaited<ReturnType<typeof approved>>;

/** The project asks before merging, and its crewmate shows a merge card with these ratings. */
async function shown(at: ReturnType<typeof chosen>, risk: RiskDeclaration | undefined) {
  const h = await asking(at);
  h.supervisor.closeCard(h.card.id, { kind: "crewmate", taskId: h.taskId }, "replaced");
  await h.supervisor.steer.steerCrewmate(h.taskId, "show the merge card again");
  await rate(h, risk);
  h.crewmate.finishPrompt();
  await tick();
  return { h, card: () => cardOf(h) };
}
/** Its crewmate's first merge card is up, unrated, from before the choice. */
async function asking(at: ReturnType<typeof chosen>) {
  const { choice } = at.now;
  at.now.choice = "nothing";
  const h = await approved({ mergeRules: at.rules });
  at.now.choice = choice;
  return h;
}
const cardOf = (h: Harness) => h.cards().find(({ title }) => title === TITLE);
/** The merge card as its crewmate emits it, with ratings. */
const rate = (h: Harness, risk: RiskDeclaration | undefined, title = TITLE) =>
  h.emit(title, risk);
const gate = (h: Harness, actor: "app" | "firstmate" = "firstmate") => {
  const record = h.tasks.get(h.taskId);
  if (!record) throw new Error("no task");
  return h.supervisor.settling.settle.mergeRefusal(record, "merge-pr", actor)?.text;
};
const offersMerge = (card: ReturnType<typeof cardOf>) =>
  card?.actions.some(({ effect }) => effect?.kind === "merge") ?? false;

describe("the choice for all work, on a project that asks before merging", () => {
  const ask = ["Ask me first before you merge."];
  it.each([
    ["nothing", "low", [], false],
    ["low", "low", [], true],
    ["low", "one medium", [], false],
    ["low", "none", [], false],
    ["low", "low", ask, false],
    ["low", "low", "unreadable", false],
    ["everything", "low", [], true],
    ["everything", "one medium", [], true],
    ["everything", "none", [], true],
    ["everything", "low", ask, false],
    ["everything", "none", "unreadable", false],
  ] as const)("%s, rated %s, with the directions %j: merges %s", async (choice, rated, directions, merges) => {
    const at = chosen(choice, directions === "unreadable" ? directions : [...directions]);
    const { h, card } = await shown(at, RATINGS[rated]);
    if (merges) await vi.waitFor(() => expect(h.forge.merges).toEqual([APPROVED]));
    else {
      expect(offersMerge(card())).toBe(true);
      expect(gate(h)).toContain("is not yours to do");
      expect(h.forge.merges).toEqual([]);
    }
    await h.supervisor.disposeAll();
  });

  it("tells the captain on the card that took no press of theirs", async () => {
    const { h, card } = await shown(chosen("low"), LOW);
    await vi.waitFor(() => expect(h.forge.merges).toEqual([APPROVED]));
    await vi.waitFor(() => expect(h.tasks.get(h.taskId)?.status).toBe("done"));
    expect(card()?.actions).toEqual([]);
    expect(card()?.body).toContain("Merged on its own at");
    expect(h.cards().filter(({ taskId }) => taskId === h.taskId)).toHaveLength(1);
    await h.supervisor.disposeAll();
  });

  it("says on the waiting card where that was set", async () => {
    const at = chosen("low");
    const h = await asking(at);
    const held = h.supervisor.settling.locks.claim(h.taskId, "merge-pr");
    await rate(h, LOW);
    const card = [...h.supervisor.cards.values()].find(({ title }) => title === TITLE);
    expect(card?.actions).toEqual([]);
    expect(card?.body).toContain("Set for this group.");
    held.release();
    await h.supervisor.disposeAll();
  });
});

describe("what was said of the task itself", () => {
  it("goes before the choice, both ways", async () => {
    const at = chosen("everything");
    const h = await asking(at);
    expect(gate(h)).toBeUndefined();
    await editPolicies(h, { autonomy: false });
    expect(gate(h)).toContain("autonomy is off for this task");
    at.now.choice = "nothing";
    h.tasks.updateFields(h.taskId, { policies: { autonomy: true } }, "firstmate");
    expect(gate(h)).toBeUndefined();
    await h.supervisor.disposeAll();
  });

  it("is only for work that goes into the project's branch", async () => {
    const { rules } = chosen("everything");
    const h = await asking(chosen("nothing"));
    const record = h.tasks.get(h.taskId);
    if (!record) throw new Error("no task");
    const host = { tasks: h.tasks, repos: h.repos, mergeRules: rules };
    const into = (branch?: string) => ({
      ...record,
      shape: { kind: "fix" as const, ...(branch ? { into: branch } : {}) },
    });
    expect(mergesByHostsChoice(host, into())).toBe(true);
    expect(mergesByHostsChoice(host, into("release"))).toBe(false);
    expect(mergesByHostsChoice(host, into(), { review: "another pull request" })).toBe(false);
    expect(mergesByHostsChoice({ ...host, mergeRules: undefined }, into())).toBe(false);
    await h.supervisor.disposeAll();
  });
});

describe("a choice that changes while a merge card is up", () => {
  it("leaves the card its button, and lets the first mate's merge through from then on", async () => {
    const at = chosen("nothing");
    const { h, card } = await shown(at, LOW);
    expect(gate(h)).toContain("is not yours to do");
    at.now.choice = "low";
    expect(offersMerge(card())).toBe(true);
    expect(gate(h)).toBeUndefined();
    await h.supervisor.disposeAll();
  });

  it("stops a merge that waits, once it is nothing", async () => {
    const at = chosen("everything");
    const h = await asking(at);
    const held = h.supervisor.settling.locks.claim(h.taskId, "merge-pr");
    await rate(h, undefined);
    expect(h.authorization()).toMatchObject({ status: "standing", issuer: "autonomy" });
    at.now.choice = "nothing";
    held.release();
    await h.supervisor.settling.kept.runMergeAuthorization(h.taskId);
    await vi.waitFor(() => expect(h.authorization()?.status).toBe("revoked"));
    expect(h.forge.merges).toEqual([]);
    await h.supervisor.disposeAll();
  });

  it("reads the ratings of the card that asks, not those of the one before", async () => {
    const at = chosen("nothing");
    const { h, card } = await shown(at, LOW);
    at.now.choice = "low";
    await h.supervisor.steer.steerCrewmate(h.taskId, "one more thing");
    await rate(h, MEDIUM);
    expect(offersMerge(card())).toBe(true);
    expect(h.forge.merges).toEqual([]);
    await h.supervisor.disposeAll();
  });
});

const git = (dir: string, ...args: string[]): string =>
  execFileSync(
    "git",
    ["-C", dir, "-c", "user.name=Test", "-c", "user.email=test@localhost", ...args],
    { encoding: "utf8" },
  ).trim();

/** A task of a project without a host, its commit made and its turn over, and no card of it shown. */
async function quiet(at: ReturnType<typeof chosen>) {
  const crewmate = fakeCrewmate();
  const h = setup(crewmate, { realWorkspace: true, mergeRules: at.rules });
  const project = gitRepo("tides");
  const { repo } = await h.repos.setup({ kind: "adopt", path: project.dir, name: "tides" });
  h.repos.configure(repo.id, { delivery: "local-only", rigor: "quick" });
  const { taskId, started } = await h.supervisor.intake.commission({
    title: "Chart the tides",
    intent: intentOf("chart the tides"),
    repoId: repo.id,
  });
  await started;
  await tick();
  const worktree = h.tasks.get(taskId)?.worktreeDir;
  if (!worktree) throw new Error("The task started with no working copy.");
  writeFileSync(join(worktree, "tides.md"), "High tide at noon.\n");
  git(worktree, "add", "-A");
  git(worktree, "commit", "-q", "-m", "docs: chart the tides");
  crewmate.finishPrompt();
  await tick();
  const notes = () => h.supervisor.cards.snapshot().filter((card) => card.taskId === taskId);
  return { h, taskId, notes, land: () => h.supervisor.settling.settle.settleTask(taskId, "land") };
}

describe("a merge of the first mate's with no card of the task up", () => {
  it("is told on a note of its own", async () => {
    const { h, notes, land } = await quiet(chosen("everything"));
    expect(await land()).toContain('Merged "Chart the tides" into main.');
    expect(notes()).toEqual([
      expect.objectContaining({ title: expect.stringContaining("merged"), actions: [] }),
    ]);
    expect(notes()[0]?.body).toContain("Merged on its own at");
    expect(notes()[0]?.body).toContain("Chart the tides");
    expect(notes()[0]?.body).toContain("Set for this group.");
    await h.supervisor.disposeAll();
  });

  it("is told on none where the project itself merges on its own", async () => {
    const { h, notes, land } = await quiet(chosen("everything"));
    h.repos.configure(h.repos.list()[0]?.id ?? "", { autonomy: true });
    expect(await land()).toContain("Merged");
    expect(notes()).toEqual([]);
    await h.supervisor.disposeAll();
  });

  it("is refused where nothing was rated and only the low merge", async () => {
    const { h, taskId, land } = await quiet(chosen("low"));
    expect(await land()).toContain("is not yours to do");
    expect(h.tasks.get(taskId)?.status).not.toBe("done");
    await h.supervisor.disposeAll();
  });
});
