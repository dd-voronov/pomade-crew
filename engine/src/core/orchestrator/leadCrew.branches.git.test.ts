/**
 * The branches of a team lead's crew: a crewmate starts from its lead's
 * branch, its merge card is the lead's to decide, and only the lead's word
 * takes its work into that branch, in the lead's own working copy. Nothing
 * of it reaches the project's main branch before the lead's own work does.
 *
 * Real git (`leadHarness.ts`).
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { onStage } from "@shared/cards";
import { readyPresentation } from "@shared/changePresentation";
import { expect, it, vi } from "vitest";
import {
  type FakeCrewmate,
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  reboot,
  tick,
} from "../../../tests/helpers/crewHarness";
import { gitRepo } from "../../../tests/helpers/crewHarnessGit";
import { gitIn, led } from "../../../tests/helpers/leadHarness";
import { leadDecides } from "./chain";
import type { HostMergeRules } from "./hostMerges";

vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);
fakeCrewTimersEachTest();
vi.setConfig({ testTimeout: 20_000 });

it("a crewmate changes files from its lead's branch, and the lead takes them into it", async () => {
  const h = await led();
  const id = await h.start("Move the taxes");
  expect(h.tasks.get(id)?.shape).toMatchObject({ into: h.branchOf(h.leadId), delivery_ask: "local-only", autonomy_ask: false });
  // It began with what the lead had committed.
  expect(h.read(id, "fees.md")).toBe("One\nTwo\nThree\n");
  expect(h.sessionOf(id).promptCalls[0]).toContain(`Your branch started from its branch, ${h.branchOf(h.leadId)}, and goes back into it.`);
  h.commit(id, "taxes.md", "A tenth\n");
  await h.show(id);
  // The card is the lead's: off the captain's stack, and told to the lead once.
  expect(h.cardOf(id)).toMatchObject({ awaiting: "close-out" });
  expect(h.cards().filter((card) => card.taskId === id && onStage(card))).toEqual([]);
  expect(h.supervisor.cards.place(h.cardOf(id)?.id ?? "")).toEqual({ place: "waiting", wait: { for: "lead" } });
  expect(h.heard()).toContain("has a change ready for you");
  expect(h.heard()).toMatch(/The fees stood in two places\.\nWhat changed\nThey stand in one\./);
  expect(h.heard()).toContain("merge_crewmate takes it into your branch");
  expect(h.ops.join("\n")).not.toContain("Move the taxes");
  // The next move is the lead's, so it does not wait for its crew.
  expect(h.supervisor.waits.witnesses(h.leadId, Date.now()).waitsOnUnderway).toBe(false);
  expect(JSON.parse(await h.tools.crew())).toMatchObject([{ mergeCard: "waits for you", branch: h.branchOf(id) }]);
  expect(await h.tools.close({ task: id, reason: "done" })).toContain("has a change that is not merged; merge_crewmate");

  expect(await h.merge(id)).toMatch(/^Merged .*Its task closed/);
  expect(h.tasks.get(id)).toMatchObject({ status: "done", closedReason: "landed" });
  expect(h.read(h.leadId, "taxes.md")).toBe("A tenth\n");
  expect(h.status()).toBe("");
  expect(gitIn(h.dirOf(h.leadId), "log", "-1", "--format=%P").split(" ")).toHaveLength(2);
  expect(gitIn(h.project.dir, "for-each-ref", "refs/infinitary/merging")).toBe("");
  expect(h.isMainAsItWas()).toBe(true);
  await h.supervisor.disposeAll();
});

it("nobody but its lead merges it, and it reaches nothing but the lead's branch", async () => {
  const everything = { alone: () => ({ words: "Set for this group." }) } as unknown as HostMergeRules;
  const h = await led({ mergeRules: everything });
  const id = await h.work("Move the taxes", "taxes.md", "A tenth\n");
  const { settle } = h.supervisor.settling;
  const before = gitIn(h.dirOf(h.leadId), "rev-parse", "HEAD");
  for (const actor of ["captain", "app"] as const)
    expect((await settle.reportCardSettle(id, "land", undefined, true, undefined, actor)).text).toContain("only that team lead merges it");
  expect(await settle.settleTask(id, "land")).toContain("only that team lead merges it");
  const record = h.tasks.get(id);
  if (!record) throw new Error("no task");
  for (const mode of ["land", "merge-pr"] as const)
    for (const actor of ["captain", "app", "firstmate"] as const)
      expect(settle.mergeRefusal(record, mode, actor)?.text).toContain("only that team lead merges it");
  expect(settle.mergeRefusal(record, "merge-pr", "lead")?.text).toContain("does not go into your branch");
  // A press on its card, from wherever it is still drawn, takes nothing and leaves the card.
  const card = h.cardOf(id);
  const button = card?.actions.find((action) => action.effect?.kind === "merge");
  expect(card && leadDecides(h.tasks, card, () => true)).toBe(true);
  if (button)
    await expect((async () => h.supervisor.cardActions.act(card?.id ?? "", button.id))()).rejects.toThrow();
  expect(h.cardOf(id)?.id).toBe(card?.id);
  expect(gitIn(h.dirOf(h.leadId), "rev-parse", "HEAD")).toBe(before);
  expect(h.isMainAsItWas()).toBe(true);
  // The lead's word reaches no work but its crew's, and not its own.
  const own = h.tasks.get(h.leadId);
  expect(own && settle.mergeRefusal(own, "land", "lead")?.text).toContain("of no team lead's crew");
  await h.supervisor.disposeAll();
});

it("a conflict between two crewmates changes nothing, and goes through once one has settled it", async () => {
  const h = await led();
  const one = await h.start("Raise the first fee");
  const two = await h.start("Drop the first fee");
  h.commit(one, "fees.md", "Ten\nTwo\nThree\n");
  h.commit(two, "fees.md", "None\nTwo\nThree\n");
  await h.show(one);
  await h.show(two);
  expect(await h.merge(one)).toMatch(/^Merged/);
  const before = gitIn(h.dirOf(h.leadId), "rev-parse", "HEAD");
  const refused = await h.merge(two);
  expect(refused).toContain("hit a conflict in fees.md. Nothing was changed.");
  expect(refused).toContain(`Have the crewmate merge ${h.branchOf(h.leadId)} into its own branch`);
  expect(gitIn(h.dirOf(h.leadId), "rev-parse", "HEAD")).toBe(before);
  expect(h.status()).toBe("");
  expect(h.tasks.get(two)?.status).toBe("active");

  expect(() => gitIn(h.dirOf(two), "merge", "--quiet", h.branchOf(h.leadId))).toThrow();
  h.commit(two, "fees.md", "Ten or none\nTwo\nThree\n");
  expect(await h.merge(two)).toBe("Nothing was merged. It has commits its merge card doesn't show yet.");
  await h.tools.write({ task: two, text: "Keep both, and show your card again." });
  await tick();
  await h.show(two);
  // In a turn once more, over a question of the lead's: the lead asks too early, and hears of the card again.
  await h.tools.write({ task: two, text: "Did the tests pass?" });
  await tick();
  const ready = () => h.heard().split('"Drop the first fee" has a change ready').length;
  const heard = ready();
  expect(await h.merge(two)).toContain("is at work. You are woken when its turn ends.");
  await h.end(two);
  expect(ready()).toBe(heard + 1);
  expect(await h.merge(two)).toMatch(/^Merged/);
  expect(h.read(h.leadId, "fees.md")).toBe("Ten or none\nTwo\nThree\n");
  expect(h.isMainAsItWas()).toBe(true);
  await h.supervisor.disposeAll();
});

it("the lead's branch may move on meanwhile, and its uncommitted files are never written over", async () => {
  const h = await led();
  const id = await h.work("Move the taxes", "taxes.md", "A tenth\n");
  h.commit(h.leadId, "plan.md", "The plan\n");
  // The same new file, not committed: git would write over it.
  writeFileSync(join(h.dirOf(h.leadId), "taxes.md"), "Mine\n");
  expect(await h.merge(id)).toMatch(/^Nothing was merged/);
  expect(h.read(h.leadId, "taxes.md")).toBe("Mine\n");
  gitIn(h.dirOf(h.leadId), "clean", "-fq", "taxes.md");
  // A file the merge doesn't touch may stay as it is.
  writeFileSync(join(h.dirOf(h.leadId), "notes.txt"), "Mine too\n");
  expect(await h.merge(id)).toMatch(/^Merged/);
  expect(h.read(h.leadId, "notes.txt")).toBe("Mine too\n");
  expect(h.read(h.leadId, "plan.md")).toBe("The plan\n");
  expect(h.read(h.leadId, "taxes.md")).toBe("A tenth\n");

  writeFileSync(join(h.dirOf(h.leadId), "fees.md"), "Half done\n");
  expect(await h.tools.start({ title: "One more", intent: "One more.", changes: true })).toContain("Commit them first");
  await h.supervisor.disposeAll();
});

it("a lead's own merge waits while a crewmate's work is on its way in, and theirs while its own is", async () => {
  const h = await led();
  const id = await h.work("Move the taxes", "taxes.md", "A tenth\n");
  await h.end(h.leadId);
  const { settle } = h.supervisor.settling;
  const intent = { mode: "land", at: 1, actor: "lead" } as unknown as Parameters<typeof h.tasks.delivery.setPendingSettle>[1];
  h.tasks.delivery.setPendingSettle(id, intent);
  const own = () => {
    const record = h.tasks.get(h.leadId);
    if (!record) throw new Error("no lead");
    return record;
  };
  for (const actor of ["captain", "app", "firstmate"] as const)
    expect(settle.mergeRefusal(own(), "land", actor)?.text).toContain("is on its way into this branch");
  expect((await settle.reportCardSettle(h.leadId, "land", undefined, true)).text).toContain("is on its way into this branch");
  expect(await h.tools.close({ task: id, reason: "no", confirm: true })).toContain("on its way into your branch");
  h.tasks.delivery.setPendingSettle(id, null);
  expect(settle.mergeRefusal(own(), "land", "captain")).toBeUndefined();
  h.tasks.delivery.setPendingSettle(h.leadId, { ...intent, actor: "captain" } as typeof intent);
  expect(await h.merge(id)).toContain("a merge of your own branch is under way");
  h.tasks.delivery.setPendingSettle(h.leadId, null);

  // Its whole crew in, the lead's work goes into main by the captain's word.
  expect(await h.merge(id)).toMatch(/^Merged/);
  await h.end(h.leadId);
  expect(await settle.reportCardSettle(h.leadId, "land")).toMatchObject({ ok: true });
  expect(gitIn(h.project.dir, "show", "main:taxes.md")).toBe("A tenth");
  await h.supervisor.disposeAll();
});

it("a merge that a quit cut off is finished at the start, and its lead hears of it", async () => {
  const h = await led();
  const id = await h.work("Move the taxes", "taxes.md", "A tenth\n");
  const head = gitIn(h.dirOf(id), "rev-parse", "HEAD");
  await h.supervisor.disposeAll();
  h.tasks.delivery.setPendingSettle(id, { mode: "land", at: 1, actor: "lead", questionHead: head, story: readyPresentation(h.tasks.get(id)?.delivery?.presentation) } as unknown as Parameters<typeof h.tasks.delivery.setPendingSettle>[1]);
  if (!h.realWorkspace) throw new Error("no real workspace");
  const opened: FakeCrewmate[] = [];
  const again = reboot({ ...h, workspace: h.realWorkspace }, async () => {
    const session = fakeCrewmate();
    opened.push(session);
    return session;
  }, { validateLocalStory: h.validateLocalStory });
  again.setFirstmateHooks({ notifyOp: () => {}, retryConverse: () => {} });
  await vi.waitFor(() => expect(h.tasks.get(id)).toMatchObject({ status: "done", closedReason: "landed" }));
  expect(h.read(h.leadId, "taxes.md")).toBe("A tenth\n");
  await vi.waitFor(() => {
    const told = [...h.inbox.allFor(h.leadId).map((row) => JSON.stringify(row)), ...opened.flatMap((each) => each.promptCalls)];
    expect(told.join("\n")).toMatch(/Merged .*Move the taxes/);
  });
  expect(h.isMainAsItWas()).toBe(true);
  await again.disposeAll();
});

it("work that a lead gives up is kept, and reaches no branch", async () => {
  const h = await led();
  const id = await h.start("Move the taxes");
  const head = h.commit(id, "taxes.md", "A tenth\n");
  await h.end(id);
  expect(await h.tools.close({ task: id, reason: "not wanted", confirm: true })).toContain("is saved");
  const kept = gitIn(h.project.dir, "for-each-ref", "--contains", head, "--format=%(refname)");
  expect(kept).not.toBe("");
  expect(kept).not.toContain(h.branchOf(h.leadId));
  expect(h.read(h.leadId, "taxes.md")).toBeUndefined();
  await h.supervisor.disposeAll();
});

it("two leads of one project keep their crews apart", async () => {
  const h = await led();
  const other = await h.lead("Move the prices");
  h.commit(other, "prices.md", "Five\n");
  const id = await h.work("Move the taxes", "taxes.md", "A tenth\n");
  const theirs = await h.start("Round the prices", {}, other);
  expect(h.read(theirs, "prices.md")).toBe("Five\n");
  expect(h.read(theirs, "fees.md")).toBeUndefined();
  await expect(h.toolsOf(other).merge({ task: id })).rejects.toThrow("is no task of your crew");
  expect(await h.merge(id)).toMatch(/^Merged/);
  expect(h.read(other, "taxes.md")).toBeUndefined();
  await h.supervisor.disposeAll();
});

it("what the first mate files under a lead goes into the lead's branch too, and stays there", async () => {
  const h = await led();
  const { taskId } = await h.supervisor.intake.commission({ title: "Fix the header", intent: intentOf("fix it"), repoId: h.repo.id, parent: h.leadId });
  await vi.waitFor(() => expect(h.tasks.get(taskId)?.worktreeDir).toBeTruthy());
  expect(h.tasks.get(taskId)?.shape).toMatchObject({ into: h.branchOf(h.leadId), delivery_ask: "local-only" });
  expect(h.read(taskId, "fees.md")).toBe("One\nTwo\nThree\n");
  const elsewhere = gitRepo("taxlab");
  const { repo } = await h.repos.setup({ kind: "adopt", path: elsewhere.dir, name: "taxlab" });
  await expect(h.supervisor.intake.commission({ title: "Far away", intent: intentOf("x"), repoId: repo.id, parent: h.leadId })).rejects.toThrow("works in that team lead's project");
  await h.supervisor.disposeAll();
});
