/**
 * Crew's rules for a merge nobody pressed, behind the engine's one merge gate: the module Crew's backend gives an engine
 * (`src/backend/engine/mergeRules.ts`) over real files of standing directions, a real CrewSupervisor and change
 * delivery. The stand-in GitHub counts what was merged.
 */
import { chmodSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { fakeCrewTimersEachTest, tick } from "../../../tests/helpers/crewHarness";
import { APPROVED, approved, editPolicies } from "../../../tests/helpers/crewHarnessGit";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import type { HostMergeRules } from "./hostMerges";

vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);

fakeCrewTimersEachTest();

type Project = { id: string; name: string; root: string };
type Directions = (options: {
  workspace: string;
  group: () => { id: string; name: string; projects: Project[] };
  say: (words: string) => void;
}) => object;

// Read by Node itself: Crew's code is no part of the engine's type check or bundle.
let groupDirections: Directions;
let mergeRules: (directions: object) => HostMergeRules;
beforeAll(async () => {
  const load = (name: string) =>
    import(
      /* @vite-ignore */ pathToFileURL(
        join(import.meta.dirname, "../../../../src/backend/engine", name),
      ).href
    );
  ({ groupDirections } = (await load("directions.ts")) as { groupDirections: Directions });
  ({ mergeRules } = (await load("mergeRules.ts")) as { mergeRules: typeof mergeRules });
});

/** A group's list of directions, and the rules over it. */
function lists(text = "") {
  const workspace = realpathSync(scratchDir("crew-merge-rules-"));
  const path = join(workspace, "Apps/pomade-crew/groups/g-quiz/DIRECTIONS.md");
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  const group = { id: "g-quiz", name: "Quiz", projects: [] };
  return {
    write: (words: string) => writeFileSync(path, words),
    lock: () => chmodSync(path, 0),
    unlock: () => chmodSync(path, 0o600),
    rules: mergeRules(groupDirections({ workspace, group: () => group, say: () => {} })),
  };
}

const TITLE = "Ready to merge the meter";

/** The project merges automatically, and its crewmate shows its merge card. */
async function shown(at: ReturnType<typeof lists>) {
  const h = await approved({ mergeRules: at.rules });
  h.repos.configure(h.repos.list()[0]?.id ?? "", { autonomy: true });
  h.supervisor.closeCard(h.card.id, { kind: "crewmate", taskId: h.taskId }, "replaced");
  await h.supervisor.steer.steerCrewmate(h.taskId, "show the merge card again");
  await h.emit(TITLE);
  h.crewmate.finishPrompt();
  await tick();
  return { h, card: () => h.cards().find((entry) => entry.title === TITLE) };
}

describe("a project that merges automatically", () => {
  it("merges when no direction says to ask", async () => {
    const { h } = await shown(lists("- Keep questions short.\n- Ask me when unsure.\n"));
    await vi.waitFor(() => expect(h.forge.merges).toEqual([APPROVED]));
    await h.supervisor.disposeAll();
  });

  it("merges nothing while the directions cannot be read, and the card says why", async () => {
    const at = lists("- Ask me first before you merge.\n");
    at.lock();
    const { h, card } = await shown(at);
    expect(card()?.actions.some(({ effect }) => effect?.kind === "merge")).toBe(true);
    expect(card()?.body).toContain("Your standing directions cannot be read now");
    const settled = await h.supervisor.settling.settle.settleTaskDetailed(h.taskId, "merge-pr");
    expect(settled.refusal?.refused).toBe("autonomy-off");
    expect(settled.text).toContain("directions cannot be read now");
    expect(h.forge.merges).toEqual([]);
    at.unlock();
    await h.supervisor.disposeAll();
  });

  it("leaves a merge to the captain under a line that says to ask first, and names the line", async () => {
    const { h, card } = await shown(lists("- Ask me first before you merge.\n"));
    expect(card()?.actions.some(({ effect }) => effect?.kind === "merge")).toBe(true);
    expect(card()?.body).toContain("Your direction “Ask me first before you merge.” leaves this");
    expect(h.forge.merges).toEqual([]);
    const merge = card()?.actions.find(({ effect }) => effect?.kind === "merge");
    h.supervisor.cardActions.act(card()?.id ?? "", merge?.id ?? "");
    await vi.waitFor(() => expect(h.forge.merges).toEqual([APPROVED]));
    await h.supervisor.disposeAll();
  });

  it("looks again before a kept merge is sent: the directions went unreadable while it waited", async () => {
    const at = lists("- Keep questions short.\n");
    const h = await approved({ mergeRules: at.rules });
    const held = h.supervisor.settling.locks.claim(h.taskId, "merge-pr");
    await editPolicies(h, { autonomy: true });
    expect(h.authorization()).toMatchObject({ status: "standing", issuer: "autonomy" });
    at.lock();
    held.release();
    await vi.waitFor(() => expect(h.authorization()?.status).toBe("revoked"));
    expect(h.authorization()?.reason).toContain("directions cannot be read now");
    expect(h.forge.merges).toEqual([]);
    at.unlock();
    await h.supervisor.disposeAll();
  });
});
