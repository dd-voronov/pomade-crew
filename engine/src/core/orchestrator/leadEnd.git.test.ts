/**
 * A team lead after its merge (`leadEnd.ts`): it stays until the captain has
 * pressed on its test card, repairs what they write there, does the closing
 * work under a merge card of its own, and only then ends its task. Real git
 * (`leadHarness.ts`).
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { appDeclineOf } from "@shared/cardDecline";
import { type Card, onStage } from "@shared/cards";
import { OWNER_TESTED_OP } from "@shared/hostOps";
import { expect, it, vi } from "vitest";
import { type FakeCrewmate, fakeCrewmate, fakeCrewTimersEachTest, reboot, tick } from "../../../tests/helpers/crewHarness";
import { gitIn, led } from "../../../tests/helpers/leadHarness";
import { CardStore } from "../storage/cardStore";
import { InboxStore } from "../storage/inboxStore";
import { TaskService } from "../tasks/taskService";
import { isDocument, isTestCard, TESTED_LABEL } from "./leadEnd";

vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);
fakeCrewTimersEachTest();
vi.setConfig({ testTimeout: 30_000 });

type Led = Awaited<ReturnType<typeof led>>;
const TEST = { title: "Try the fees", body: "<p>Open the fees. Each stands once.</p>" };

/** Waits on real work, such as git's, while the fake clock goes on. */
const until = (fact: () => void) =>
  vi.waitFor(
    async () => {
      await new Promise((done) => setImmediate(done));
      fact();
    },
    { timeout: 60_000, interval: 20 },
  );

const life = (h: Led) => {
  const stage = () => h.tasks.get(h.leadId)?.shape?.lead_end;
  const testCard = (): Card | undefined => [...h.supervisor.cards.values()].find((card) => card.taskId === h.leadId && isTestCard(card));
  /** The lead is in a turn, as it is whenever it calls a tool. */
  const turn = async () => {
    if (h.supervisor.facts.turnStartedAt(h.leadId) !== null) return;
    await h.supervisor.steer.steerCrewmate(h.leadId, "Go on.");
    await tick();
  };
  /** The captain presses Merge on the lead's own card. */
  const land = async () => {
    const card = [...h.supervisor.cards.values()].find((each) => each.taskId === h.leadId && each.actions.some(({ effect }) => effect?.kind === "merge"));
    if (!card) throw new Error("no merge card of the lead");
    const tip = gitIn(h.dirOf(h.leadId), "rev-parse", "HEAD");
    const before = stage()?.merged;
    const button = card.actions.find(({ effect }) => effect?.kind === "merge")?.id ?? "";
    h.supervisor.cardActions.act(card.id, button);
    await until(() => expect(gitIn(h.project.dir, "branch", "--contains", tip, "--format=%(refname:short)").split("\n")).toContain("main"));
    await until(() => expect(stage()?.merged).not.toBe(before));
    await tick();
  };
  const show = async () => {
    await turn();
    return h.show(h.leadId);
  };
  const change = async (file: string, text: string) => {
    mkdirSync(join(h.dirOf(h.leadId), "docs"), { recursive: true });
    h.commit(h.leadId, file, text);
    return show();
  };
  const ask = async () => {
    await turn();
    const answer = await h.tools.showTestCard(TEST);
    await h.end(h.leadId, "They test it now.");
    return answer;
  };
  const press = () => {
    const card = testCard();
    if (!card) throw new Error("no test card");
    return h.supervisor.cardActions.act(card.id, card.actions[0]?.id ?? "");
  };
  return { stage, testCard, turn, show, land, change, ask, press };
};

/** A lead whose first change is merged and whose test card is up. */
async function tested(extras: Parameters<typeof led>[0] = {}) {
  const h = await led(extras);
  const at = life(h);
  await at.show();
  await at.land();
  await at.ask();
  return { ...h, ...at };
}

/** The app again over the same record. */
function again(h: Led) {
  if (!h.realWorkspace) throw new Error("no real workspace");
  const mates: FakeCrewmate[] = [];
  const specs: typeof h.specs = [];
  const tasks = new TaskService({ db: h.db, strict: true });
  const inbox = new InboxStore(h.db);
  const ops: string[] = [];
  const next = reboot(
    { ...h, workspace: h.realWorkspace, tasks, inbox, cardStore: new CardStore(h.db) },
    async () => {
      const mate = fakeCrewmate();
      mates.push(mate);
      return mate;
    },
    { specs, validateLocalStory: h.validateLocalStory },
  );
  next.setFirstmateHooks({ notifyOp: (wake: unknown) => void ops.push(JSON.stringify(wake)), retryConverse: () => {} } as never);
  const heard = () =>
    [...inbox.allFor(h.leadId).map((row) => JSON.stringify(row)), ...mates.flatMap((each) => [...each.promptCalls, ...each.steer.mock.calls.map(String)])].join("\n");
  return { next, tasks, inbox, ops, heard, mates };
}

it("a merge leaves the lead at work, and its test card has the one button", async () => {
  const h = await led();
  const at = life(h);
  expect(await h.tools.showTestCard(TEST)).toContain("Nothing of yours is merged");
  await at.show();
  expect(await h.tools.showTestCard(TEST)).toMatch(/^No card was shown\./);
  expect(await h.tools.finish({ summary: "Done." })).toContain("The captain has not said that it is tested");
  await at.land();
  expect(h.tasks.get(h.leadId)?.status).toBe("active");
  expect(at.stage()).toEqual({ merged: expect.any(Number), story: expect.any(Number) });
  expect(await at.ask()).toContain("The captain gets the card");
  const card = at.testCard();
  expect(card).toMatchObject({ title: TEST.title, actions: [{ label: TESTED_LABEL, effect: { kind: "host", op: OWNER_TESTED_OP, arg: h.leadId } }] });
  expect(card && onStage(card)).toBe(true);
  expect(card && appDeclineOf(card)).toBeUndefined();
  // Nobody but the captain presses it, and nothing presses it by itself.
  expect(() => h.supervisor.cardActions.act(card?.id ?? "", card?.actions[0]?.id ?? "", "supervisor" as never)).toThrow();
  expect(at.stage()).toEqual({ merged: expect.any(Number), story: expect.any(Number) });
  expect(await h.tools.finish({ summary: "Done." })).toContain("your test card waits for them");
  await h.end(h.leadId);
  expect(h.tasks.get(h.leadId)?.status).toBe("active");
  // Shown again, it is the same card.
  await h.tools.showTestCard({ ...TEST, title: "Try every fee" });
  await h.end(h.leadId);
  expect(at.testCard()).toMatchObject({ id: card?.id, title: "Try every fee" });
  await h.supervisor.disposeAll();
});

it("the press starts the closing work, whose documents have a card of their own, and then the lead ends", async () => {
  const h = await tested();
  const card = h.testCard();
  h.press();
  expect(h.supervisor.cardActions.act(card?.id ?? "", card?.actions[0]?.id ?? "")).toEqual({});
  await tick();
  expect(h.stage()).toMatchObject({ tested: expect.any(Number) });
  expect(h.heard().split("The captain pressed on your card").length).toBe(2);
  // The first mate is told nothing of a press that is the lead's to act on.
  expect(h.ops.join("\n")).not.toContain(TESTED_LABEL);
  expect(await h.tools.showTestCard(TEST)).toContain("has said that it is tested");

  await h.change("docs/fees.md", "Where a fee stands\n");
  const merge = h.cardOf(h.leadId);
  expect(merge?.body).toContain("<section data-crew-documents><p>Documents this changes:</p><ul><li><code>docs/fees.md</code></li></ul></section>");
  expect(await h.tools.finish({ summary: "Done." })).toMatch(/^Your task stays open\. Your merge card is still up/);
  await h.land();
  expect(h.stage()).toMatchObject({ tested: expect.any(Number) });
  expect(await h.tools.finish({ summary: "Every fee stands in one file." })).toContain("closes when this turn ends");
  expect(h.tasks.get(h.leadId)?.status).toBe("active");
  await h.end(h.leadId, "Good-bye.");
  await until(() => expect(h.tasks.get(h.leadId)).toMatchObject({ status: "done", closedReason: "finished" }));
  await until(() => expect(h.ops.join("\n")).toContain("It says: Every fee stands in one file."));
  expect(h.ops.filter((line) => line.includes("has ended its task"))).toHaveLength(1);
  await h.supervisor.disposeAll();
});

it("words instead of the press bring a repair, a second merge and a new test card", async () => {
  const h = await tested();
  const first = h.testCard();
  h.supervisor.cardActions.replyToCard(first?.id ?? "", "The second fee stands twice.");
  await tick();
  expect(h.heard()).toContain("The second fee stands twice.");
  expect(h.stage()).not.toHaveProperty("tested");
  expect(await h.tools.finish({ summary: "Done." })).toMatch(/^Your task stays open/);
  expect(await h.tools.showTestCard(TEST)).toContain("Answer there with reply first");
  await h.specs.findLast((each) => each.taskId === h.leadId)?.onReply?.({ cardId: first?.id ?? "", text: "I repair it." });
  await h.change("fees.md", "One\nTwo\n");
  expect(h.testCard()).toBeUndefined();
  expect(h.cardOf(h.leadId)?.body).not.toContain("data-crew-documents");
  await h.land();
  expect(h.tasks.get(h.leadId)?.status).toBe("active");
  await h.ask();
  expect(h.testCard()?.id).not.toBe(first?.id);
  h.press();
  await tick();
  expect(h.stage()).toMatchObject({ tested: expect.any(Number) });
  await h.supervisor.disposeAll();
});

it("closing work that changes more than documents makes a test due again", async () => {
  const h = await tested();
  h.press();
  await tick();
  await h.change("fees.ts", "export const fee = 2;\n");
  expect(h.stage()).not.toHaveProperty("tested");
  await h.land();
  expect(await h.tools.finish({ summary: "Done." })).toContain("has not said that it is tested");
  expect(await h.ask()).toContain("The captain gets the card");
  await h.supervisor.disposeAll();
});

it("the lead can't end with crew at work, work in no commit, or commits that are not on the main branch", async () => {
  const h = await tested();
  h.press();
  await tick();
  const id = await h.start("Read the prices", { changes: false });
  expect(await h.tools.finish({ summary: "Done." })).toContain('"Read the prices". Close each first.');
  expect(await h.tools.showTestCard(TEST)).toMatch(/^No card was shown/);
  await h.end(id, "Read.");
  await h.tools.close({ task: id, reason: "read", confirm: true });
  writeFileSync(join(h.dirOf(h.leadId), "left.md"), "Left\n");
  expect(await h.tools.finish({ summary: "Done." })).toContain("files that are in no commit");
  gitIn(h.dirOf(h.leadId), "add", "left.md");
  gitIn(h.dirOf(h.leadId), "commit", "--quiet", "-m", "docs: left");
  expect(await h.tools.finish({ summary: "Done." })).toContain("a commit that is not on the main branch");
  gitIn(h.dirOf(h.leadId), "reset", "--quiet", "--hard", "HEAD~1");
  expect(await h.tools.finish({ summary: "Done." })).toContain("closes when this turn ends");
  await h.supervisor.disposeAll();
});

it("its own merge card waits until its crew is closed", async () => {
  const h = await led();
  await h.start("Move the taxes");
  await expect(life(h).show()).resolves.toContain("Still open in your crew");
  expect(h.cardOf(h.leadId)).toBeUndefined();
  await h.supervisor.disposeAll();
});

it("what comes in before the lead's end is read first", async () => {
  const h = await tested();
  h.press();
  await tick();
  await h.tools.finish({ summary: "Done." });
  h.inbox.enqueue(h.leadId, { facts: { kind: "first-mate-wrote", crewmate: "crewmate 9", text: "One thing more." } });
  await h.end(h.leadId);
  expect(h.tasks.get(h.leadId)?.status).toBe("active");
  expect(h.stage()).not.toHaveProperty("finish");
  expect(h.heard()).toContain("One thing more.");
  expect(h.heard()).toContain("Your task did not close as your turn ended.");
  await h.supervisor.disposeAll();
});

it("a quit after the press loses neither the press nor its wake, and one after the last word still ends the task", async () => {
  const h = await tested();
  // The app goes away at once after the press is on the record.
  vi.spyOn(h.supervisor.hostOps, "runHostOp").mockReturnValue({});
  h.press();
  await h.supervisor.disposeAll();
  expect(h.heard()).not.toContain("The captain pressed on your card");
  const second = again(h);
  await until(() => expect(second.heard()).toMatch(/owner-tested|The captain pressed on your card/));
  expect(second.tasks.get(h.leadId)?.shape?.lead_end).toMatchObject({ tested: expect.any(Number) });
  await second.next.disposeAll();

  // The lead asked to end, and the app was closed before its turn was over.
  second.inbox.deleteFor(h.leadId);
  second.tasks.placement.setLeadEnd(h.leadId, { finish: "Every fee stands in one file." });
  const third = again(h);
  await until(() => expect(third.tasks.get(h.leadId)).toMatchObject({ status: "done", closedReason: "finished" }));
  await until(() => expect(third.ops.join("\n")).toContain("lead-ended"));
  await third.next.disposeAll();
});

it("after a quit between the merge and the test card the lead is told what it owes", async () => {
  const h = await led();
  const at = life(h);
  await at.show();
  await at.land();
  await h.supervisor.disposeAll();
  const second = again(h);
  await tick();
  const record = second.tasks.get(h.leadId);
  expect(record?.shape?.lead_end).toMatchObject({ merged: expect.any(Number) });
  const since = record?.idleSince ?? Date.now();
  for (const minute of [0, 10, 11, 20]) {
    second.next.watch.reconcileIdle(since + minute * 60_000 + 1);
    await tick();
  }
  expect(second.heard()).toContain("Your work is merged, and the captain has not been asked to test it.");
  await second.next.disposeAll();
});

it("a lead with nothing to merge asks for the test once it has reported its result", async () => {
  const h = await led();
  const at = life(h);
  gitIn(h.dirOf(h.leadId), "reset", "--quiet", "--hard", "HEAD~1");
  expect(await h.tools.showTestCard(TEST)).toContain("report your result with finished true first");
  await at.turn();
  await h.specs.findLast((each) => each.taskId === h.leadId)?.onReport?.("The fees are right as they are.", "The fees are right.", { finished: true });
  expect(await at.ask()).toContain("The captain gets the card");
  at.press();
  await tick();
  await h.tools.finish({ summary: "The fees were right." });
  await h.end(h.leadId);
  await until(() => expect(h.tasks.get(h.leadId)?.status).toBe("done"));
  await h.supervisor.disposeAll();
});

it("a lead whose captain tests for three days is not nudged, takes no place at work and troubles nobody", async () => {
  const h = await tested();
  const [heard, told] = [h.heard(), h.ops.length];
  const since = Date.now();
  for (const hours of [0, 1, 5, 24, 48, 72]) {
    h.supervisor.watch.reconcileIdle(since + hours * 3_600_000 + 1);
    await tick();
  }
  expect(h.heard()).toBe(heard);
  expect(h.ops.slice(told)).toEqual([]);
  expect(h.tasks.get(h.leadId)).toMatchObject({ status: "active", activity: "idle" });
  expect(h.testCard()).toBeDefined();
  expect([...h.supervisor.cards.values()].map(({ title }) => title)).toEqual([TEST.title]);
  await h.supervisor.disposeAll();
});

it("the first mate can't end a lead before the captain's test, and the captain can", async () => {
  const h = await tested();
  const { done } = h.supervisor.settling;
  // The open test card holds it, and so does a merge whose card is still to come.
  expect(await done.close(h.leadId, { why: "finished", evidence: "It is merged." })).toMatchObject({ ok: false });
  h.supervisor.cards.takeDown(h.testCard()?.id ?? "", "for this test");
  const refused = await done.close(h.leadId, { why: "finished", evidence: "It is merged." });
  expect(refused.text).toContain("has not said yet that they tested it");
  expect(await done.close(h.leadId, { why: "finished", evidence: "It is merged.", captainWords: "Close it, I have seen it." })).toMatchObject({ ok: true });
  expect(h.tasks.get(h.leadId)?.status).toBe("done");
  await h.supervisor.disposeAll();
});

it("the crew of a dropped lead keeps what is its own, and no copy of the lead's work", async () => {
  const h = await led();
  const own = await h.start("Move the taxes");
  const none = await h.start("Read the prices");
  const head = h.commit(own, "taxes.md", "A tenth\n");
  await h.end(own);
  await h.end(none);
  await h.end(h.leadId);
  const copies = [own, none].map(h.dirOf);
  await h.supervisor.settling.closing.closeTask(h.leadId, { status: "dropped", reason: "cancelled", actor: "captain" });
  await until(() => {
    for (const id of [h.leadId, own, none]) expect(h.tasks.get(id)?.status).toBe("dropped");
  });
  // A copy is taken away once what it holds is saved.
  await until(() => expect(copies.filter(existsSync)).toEqual([]));
  const kept = () => gitIn(h.project.dir, "for-each-ref", "--format=%(refname)", "refs/infinitary/kept/").split("\n");
  await until(() => expect(kept()).toContain(`refs/infinitary/kept/${own}`));
  expect(kept()).toContain(`refs/infinitary/kept/${h.leadId}`);
  expect(kept()).not.toContain(`refs/infinitary/kept/${none}`);
  expect(gitIn(h.project.dir, "merge-base", "--is-ancestor", head, `refs/infinitary/kept/${own}`)).toBe("");
  await h.supervisor.disposeAll();
});

it.each([
  ["README.md", true],
  ["docs/a b.svg", true],
  ["LICENSE", true],
  ["packages/fees/docs/index.html", true],
  ["src/index.html", false],
  ["src/fees.ts", false],
  ["package.json", false],
  ["Makefile", false],
  ["requirements.txt", false],
  ["docs/build.js", false],
])("%s is a document: %s", (path, is) => {
  expect(isDocument(path)).toBe(is);
});
