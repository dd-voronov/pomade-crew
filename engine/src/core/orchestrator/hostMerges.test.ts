/**
 * Crew's rules for a merge nobody pressed, behind the engine's one merge gate: the module Crew's backend gives an engine
 * (`src/backend/engine/mergeRules.ts`) over real files of standing directions, a real CrewSupervisor and change
 * delivery. The stand-in GitHub counts what was merged.
 */
import { chmodSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ForgeError } from "../forge";
import { DecisionStore } from "../storage/decisionStore";
import { fakeCrewTimersEachTest, tick } from "../../../tests/helpers/crewHarness";
import { APPROVED, approved, conflict, editPolicies } from "../../../tests/helpers/crewHarnessGit";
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
}) => {
  change: (change: {
    op: "add" | "revise";
    id?: string;
    text: string;
    reason: string;
    reach?: { to: "group" };
    heard?: { from: "turn" };
  }) => { id: string } | { refusal: string };
};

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
  const directions = groupDirections({ workspace, group: () => group, say: () => {} });
  return {
    /** Saves a line, or new words of one, with the captain's own words behind it unless `heard` is false. */
    save(text: string, { id, heard = true }: { id?: string; heard?: boolean } = {}): string {
      const made = directions.change({
        text,
        reason: "less asking",
        ...(id ? { op: "revise", id } : { op: "add", reach: { to: "group" } }),
        ...(heard ? { heard: { from: "turn" } } : {}),
      });
      if (!("id" in made)) throw new Error(made.refusal);
      return made.id;
    },
    write: (words: string) => writeFileSync(path, words),
    lock: () => chmodSync(path, 0),
    unlock: () => chmodSync(path, 0o600),
    rules: mergeRules(directions),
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

/** The project asks before merging, and the crewmate's merge card is open. */
const asking = (at: ReturnType<typeof lists>) =>
  approved({
    mergeRules: at.rules,
    // No model is asked: only the ledger of what was decided is used.
    mergeDecision: (db) => ({
      ledger: new DecisionStore(db),
      models: {} as never,
      words: () => "",
      directions: () => [],
    }),
  });

describe("a merge the first mate names a direction for", () => {
  it("is the app's own from the open merge card, recorded with the captain's words", async () => {
    const at = lists();
    const h = await asking(at);
    const id = at.save("Merge fixes of the meter without asking.");
    const made = await h.supervisor.crewmateCards.mergeUnderDirection(h.taskId, `d:${id}`);
    expect(made).toMatchObject({ ok: true, text: expect.stringContaining(`under d:${id}`) });
    await vi.waitFor(() => expect(h.forge.merges).toEqual([APPROVED]));
    await vi.waitFor(() =>
      expect(h.tasks.get(h.taskId)?.delivery?.mergedByDirection).toMatchObject({
        id,
        words: "Merge fixes of the meter without asking.",
      }),
    );
    await h.supervisor.disposeAll();
  });

  it("is refused with the reason, and the card keeps its button", async () => {
    const at = lists();
    const h = await asking(at);
    const merge = (id: string) => h.supervisor.crewmateCards.mergeUnderDirection(h.taskId, id);
    const idea = await merge(at.save("Merge fixes without asking.", { heard: false }));
    expect(idea).toMatchObject({ ok: false, text: expect.stringContaining("is new") });
    const rated = await merge(at.save("Merge what is low on everything without asking."));
    expect(rated).toMatchObject({ ok: false, text: expect.stringContaining("did not give") });
    const id = at.save("Merge fixes of the meter without asking.");
    at.save("Ask me before you merge.");
    expect(await merge(id)).toMatchObject({ ok: false, text: expect.stringContaining("leaves") });
    at.lock();
    expect(await merge(id)).toMatchObject({ ok: false, text: expect.stringContaining("cannot be") });
    at.unlock();
    expect(h.forge.merges).toEqual([]);
    expect(h.supervisor.cards.get(h.card.id)?.actions.length).toBeGreaterThan(0);
    await h.supervisor.disposeAll();
  });

  it("is not sent once the direction was reworded while the merge waited", async () => {
    const at = lists();
    const h = await asking(at);
    const id = at.save("Merge fixes of the meter without asking.");
    const held = h.supervisor.settling.locks.claim(h.taskId, "discard");
    expect((await h.supervisor.crewmateCards.mergeUnderDirection(h.taskId, id)).text).toContain(
      "under way",
    );
    held.release();
    h.forge.refuse = new ForgeError("refused", conflict);
    await h.supervisor.crewmateCards.mergeUnderDirection(h.taskId, id);
    await vi.waitFor(() =>
      expect(h.authorization()).toMatchObject({
        issuer: "direction",
        waiting: { on: "conflict" },
      }),
    );
    at.save("Merge typos of the meter without asking.", { id });
    h.forge.refuse = undefined;
    await h.supervisor.settling.kept.runMergeAuthorization(h.taskId);
    expect(h.forge.merges).toEqual([]);
    expect(h.authorization()?.status).toBe("revoked");
    await h.supervisor.disposeAll();
  });
});

describe("a task a direction set to merge on its own", () => {
  it("does so only while that direction covers it, in the words that set it", async () => {
    const at = lists();
    const h = await asking(at);
    const id = at.save("Merge fixes of the meter without asking.");
    const policies = { autonomy: true, autonomyDirection: { id, revision: 1 } };
    h.tasks.updateFields(h.taskId, { policies }, "firstmate");
    const gate = () => {
      const record = h.tasks.get(h.taskId);
      if (!record) throw new Error("no task");
      return h.supervisor.settling.settle.mergeRefusal(record, "merge-pr", "app")?.text;
    };
    expect(gate()).toBeUndefined();
    at.save("Merge typos of the meter without asking.", { id });
    expect(gate()).toContain("has changed since");
    await h.supervisor.disposeAll();
  });
});
