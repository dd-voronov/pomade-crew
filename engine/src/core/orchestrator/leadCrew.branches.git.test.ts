/**
 * The branches of a team lead's crew: a crewmate starts from its lead's
 * branch, its merge card is the lead's to decide, and only the lead's word
 * takes its work into that branch, in the lead's own working copy. Nothing
 * of it reaches the project's main branch before the lead's own work does.
 *
 * Real git: a project folder, the lead's working copy and one for each
 * crewmate. The story steps are stand-ins, as in crewmateCards.localRework.test.ts.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Card, onStage } from "@shared/cards";
import { type ChangePresentation, readyPresentation } from "@shared/changePresentation";
import { expect, it, vi } from "vitest";
import {
  type FakeCrewmate,
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  METER_RISK,
  reboot,
  setup,
  tick,
} from "../../../tests/helpers/crewHarness";
import { gitRepo } from "../../../tests/helpers/crewHarnessGit";
import { presentationCardBody, presentationContentHash } from "../forge";
import { leadDecides } from "./chain";
import type { HostMergeRules } from "./hostMerges";
import type { MergeCardWalk } from "./mergeCardSteps";

vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);
fakeCrewTimersEachTest();
vi.setConfig({ testTimeout: 20_000 });

const gitIn = (dir: string, ...args: string[]): string =>
  execFileSync(
    "git",
    ["-C", dir, "-c", "user.name=Test", "-c", "user.email=test@localhost", ...args],
    { encoding: "utf8" },
  ).trim();

/** A project on this Mac alone, and a team lead at work in it with two files of its own committed. */
async function led(extras: Parameters<typeof setup>[1] = {}) {
  const sessions = Array.from({ length: 5 }, () => fakeCrewmate());
  const [own] = sessions as [FakeCrewmate, ...FakeCrewmate[]];
  const stories = new Map<string, ChangePresentation>();
  let next: MergeCardWalk | undefined;
  const validateLocalStory = async (taskId: string): Promise<string> => gitIn(dirOf(taskId), "rev-parse", "HEAD");
  const h = setup(own, {
    crewmates: sessions.slice(1),
    realWorkspace: true,
    prepareChange: async () => "Prepared.",
    openChange: async () => "Opened.",
    checkChange: async () => "Passed.",
    mergeCardSteps: vi.fn(async () => structuredClone(next as MergeCardWalk)),
    completionPresentation: async (taskId: string, revision: number) => {
      const story = stories.get(taskId);
      if (!story) throw new Error("No story yet");
      return {
        title: story.title,
        body: presentationCardBody(story),
        riskDeclaration: story.risk,
        requiredActions: story.requiredActions,
        pictures: story.pictures,
        revision,
      };
    },
    validateLocalStory,
    ...extras,
  });
  const project = gitRepo("quizlab");
  const { repo } = await h.repos.setup({ kind: "adopt", path: project.dir, name: "quizlab" });
  h.repos.configure(repo.id, { delivery: "local-only", rigor: "quick" });
  const main = gitIn(project.dir, "rev-parse", "main");
  const lead = async (title: string) => {
    const { taskId, started } = await h.supervisor.intake.commission({
      title,
      intent: intentOf(title.toLowerCase()),
      repoId: repo.id,
      shape: { role: "lead" },
    });
    await started;
    await tick();
    return taskId;
  };
  const leadId = await lead("Move the fees");
  const dirOf = (id: string): string => h.tasks.get(id)?.worktreeDir ?? "none";
  const branchOf = (id: string): string => h.tasks.get(id)?.branch ?? "none";
  const commit = (id: string, file: string, text: string): string => {
    writeFileSync(join(dirOf(id), file), text);
    gitIn(dirOf(id), "add", file);
    gitIn(dirOf(id), "commit", "--quiet", "-m", `feat: ${file}`);
    return gitIn(dirOf(id), "rev-parse", "HEAD");
  };
  commit(leadId, "fees.md", "One\nTwo\nThree\n");
  const specOf = (id: string) => h.specs.findLast((each) => each.taskId === id);
  const toolsOf = (id: string) => {
    const tools = specOf(id)?.lead;
    if (!tools) throw new Error("no tools of a lead");
    return tools;
  };
  const tools = toolsOf(leadId);
  const start = async (title: string, more: Partial<Parameters<typeof tools.start>[0]> = {}, by = leadId) => {
    const answer = await toolsOf(by).start({ title, intent: `${title}.`, changes: true, ...more });
    const id = h.tasks.list().find((row) => row.title === title)?.id;
    if (!id) throw new Error(answer);
    await vi.waitFor(() => expect(specOf(id)).toBeDefined());
    await tick();
    return id;
  };
  const sessionOf = (id: string): FakeCrewmate => {
    const at = h.specs.findIndex((each) => each.taskId === id);
    return sessions[at] as FakeCrewmate;
  };
  const end = async (id: string, text = "Done.") => {
    sessionOf(id).emit({ type: "assistant_delta", taskId: id, text });
    sessionOf(id).emit({ type: "turn_end", taskId: id });
    sessionOf(id).finishPrompt();
    await tick();
  };
  /** The crewmate shows its merge card for what it committed, and ends its turn. */
  const show = async (id: string) => {
    const head = gitIn(dirOf(id), "rev-parse", "HEAD");
    const revision = (stories.get(id)?.revision ?? 0) + 1;
    const title = h.tasks.get(id)?.title ?? "";
    const saved: ChangePresentation = {
      version: 1,
      taskId: id,
      revision,
      destination: { kind: "local", project: repo.id },
      title,
      base: main,
      head,
      why: ["The fees stood in two places."],
      whatChanged: ["They stand in one."],
      before: ["Two places."],
      after: [`One place, take ${revision}.`],
      views: [],
      noPicture: "No view changes.",
      verification: ["The tests passed."],
      risk: METER_RISK,
      requiredActions: [],
      unfinished: [],
      projectText: "",
      assets: [],
      pictures: [],
    };
    stories.set(id, saved);
    h.tasks.delivery.updateChangePresentation(id, (current) => ({
      ...(current ?? {}),
      revisions: [...(current?.revisions ?? []), saved],
      receipts: current?.receipts ?? [],
      completion: { revision, head, contentHash: presentationContentHash(saved) },
    }));
    next = { did: ["Prepared the committed story."], ready: { revision, title, head } };
    const told = () => heard().split(`"${title}" has a change ready for you`).length;
    const before = told();
    const answer = await specOf(id)?.onShowMergeCard?.({ card: { id: `merge-${id}` } });
    await tick();
    // It says so in a report, while its turn goes on: nothing could be merged yet.
    await specOf(id)?.onReport?.("The change is ready to be read.", "The change is ready.");
    await tick();
    expect(told()).toBe(before);
    await end(id);
    return answer;
  };
  const cardOf = (id: string): Card | undefined =>
    [...h.supervisor.cards.values()].find((card) => card.taskId === id && card.actions.length > 0);
  const work = async (title: string, file: string, text: string) => {
    const id = await start(title);
    commit(id, file, text);
    await show(id);
    return id;
  };
  const read = (id: string, file: string): string | undefined =>
    existsSync(join(dirOf(id), file)) ? readFileSync(join(dirOf(id), file), "utf8") : undefined;
  const heard = (id = leadId): string => {
    const session = sessionOf(id);
    return [...session.promptCalls.slice(1), ...session.steer.mock.calls.map((call) => String(call[0]))].join("\n");
  };
  const isMainAsItWas = (): boolean => gitIn(project.dir, "rev-parse", "main") === main;
  const status = (id = leadId): string => gitIn(dirOf(id), "status", "--porcelain");
  const merge = (task: string) => tools.merge({ task });
  await end(leadId, "I plan.");
  return { ...h, validateLocalStory, project, repo, main, leadId, lead, tools, toolsOf, start, commit, show, work, end, merge, dirOf, branchOf, cardOf, read, heard, isMainAsItWas, status, sessions, sessionOf };
}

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
