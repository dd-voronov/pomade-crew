/** The Owner takes a message that Crew brought back from the first mate (`passed.ts`), with what was begun for it. */

import { seedTask } from "@core/tasks/seedTask";
import { describe, expect, it, vi } from "vitest";
import { drained, fakeClockEachTest, setup, tick, toolsOf } from "../../tests/helpers/firstmateHarness";
import { gitIn, led } from "../../tests/helpers/leadHarness";
import { passedMessages } from "./passed";

vi.mock("@core/utilityQos", async (importOriginal) =>
  (await import("../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);
fakeClockEachTest();
vi.setConfig({ testTimeout: 30_000 });

const ID = "7a1c0f3e-0000-4000-8000-000000000001";
const LATER = "7a1c0f3e-0000-4000-8000-000000000002";
const WORDS = "Fix the shipping price.";

type Fixture = ReturnType<typeof setup>;
type Services = Parameters<typeof passedMessages>[0];

/** As Crew's record says it: called back from the moment the Owner pressed. */
function world() {
  const back = new Set<string>();
  const f = setup({
    silent: true,
    passedRequests: { state: (id) => (back.has(id) ? "called-back" : "open"), sendBack: vi.fn() },
  });
  const passed = passedMessages(
    {
      firstmate: f.agent,
      tasks: f.tasks,
      recordDatabase: f.db,
      supervisor: f.supervisor,
      captainPlaces: { sourceComputer: () => undefined },
    } as unknown as Services,
    vi.fn(),
  );
  const callBack = (id = ID) => {
    back.add(id);
    return passed.callBack(id);
  };
  return { f, passed, callBack };
}
const call = async (f: Fixture, name: string, params: object): Promise<string> => {
  const answer = await toolsOf(f.specs).get(name)?.execute("t", params as Record<string, unknown>);
  return answer?.content.map(({ text }) => text ?? "").join("\n") ?? "no such tool";
};
const create = (f: Fixture, title: string, askId = ID) =>
  call(f, "create_task", { title, goal: `${title} is done.`, ask_id: askId });
const finish = async (f: Fixture) => {
  f.session.emitTurnEnd("Noted.");
  f.session.resolveNextPrompt();
  await tick();
};
const taskOf = (f: Fixture, title: string) => {
  const task = f.tasks.list().find((each) => each.title === title);
  if (!task) throw new Error(`no task ${title}`);
  return task;
};
const told = (f: Fixture): string => [...f.session.prompts, ...f.session.steers].join("\n");

describe("a message the Owner calls back", () => {
  it("never reaches a first mate that has not heard it, and leaves no trace", async () => {
    const { f, passed, callBack } = world();
    await f.agent.converse("Look at the build logs.");
    await drained(f.session, 1);
    f.session.holdSteers();
    f.session.withdrawSteer = () => Promise.resolve(true);
    await passed.take({ id: ID, text: WORDS });
    await tick();
    expect(await callBack()).toBe("cancelled");
    expect(passed.request(ID)).toBeUndefined();
    expect(passed.calledBack(ID)).toEqual([]);
    expect(await callBack()).toBe("cancelled");
  });

  it("is taken back however old it is, and nothing more is done for it", async () => {
    const { f, passed, callBack } = world();
    await passed.take({ id: ID, text: WORDS });
    await drained(f.session, 1);
    await passed.take({ id: LATER, text: "And the tax." });
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(await callBack()).toBe("undoing");
    expect(await create(f, "Fix the price")).toContain(`The captain took back message ${ID}`);
    expect(await create(f, "Fix the tax", LATER)).not.toContain("took back");
    expect(passed.request(ID)?.state).toBe("heard");
    await finish(f);
    expect(passed.request(ID)?.state).toBe("ended");
    // The turn that undoes it runs, and is none that could begin work for it.
    expect(await callBack()).toBe("undoing");
    expect(passed.request(ID)?.state).toBe("ended");
    await finish(f);
    // Asked to undo once, however often it was called back.
    expect(f.session.prompts.filter((each) => each.includes(`took back their message ${ID}`))).toHaveLength(1);
  });

  it("leaves the tasks to the app and only the rest to the first mate", async () => {
    const { f, passed, callBack } = world();
    await passed.take({ id: ID, text: WORDS });
    await drained(f.session, 1);
    await create(f, "Fix the price");
    await callBack();
    await finish(f);
    const wake = f.session.prompts.at(-1) ?? "";
    expect(wake).toContain("The app itself stops and closes the tasks that came only from this message");
    expect(wake).toContain("tell a crewmate it steered to ignore those words");
    expect(wake).not.toContain("drop a task it filed");
  });

  it("waits for a turn that never read it too, for that one may be at work on it", async () => {
    const { f, passed, callBack } = world();
    await passed.take({ id: ID, text: WORDS });
    await drained(f.session, 1);
    await create(f, "Fix the price");
    await finish(f);
    expect(passed.request(ID)?.state).toBe("ended");
    await f.agent.converse("Look at the build logs.");
    await tick();
    const before = told(f);
    await callBack();
    expect(passed.request(ID)?.state).toBe("heard");
    expect(told(f)).toBe(before);
    await finish(f);
    expect(passed.request(ID)?.state).toBe("ended");
    // The other message's own reminder has its turn first.
    await finish(f);
    expect(told(f)).toContain(`took back their message ${ID}`);
  });

  it("a task the first mate begins at the very moment of the press is found and closed", async () => {
    const { f, passed, callBack } = world();
    await passed.take({ id: ID, text: WORDS });
    await drained(f.session, 1);
    const creating = create(f, "Fix the price");
    const calling = callBack();
    expect(await creating).not.toContain("took back");
    await calling;
    await finish(f);
    expect(passed.calledBack(ID)).toMatchObject([{ title: "Fix the price", is: "stops" }]);
    await passed.stopWork(ID);
    expect(passed.calledBack(ID)).toMatchObject([{ is: "over" }]);
    expect(taskOf(f, "Fix the price")).toMatchObject({ status: "dropped", closedReason: "discarded" });
  });
});

describe("the work begun for it", () => {
  /** Tasks the message began, each then given what the title says. */
  async function begun(...titles: string[]) {
    const w = world();
    const { f, passed } = w;
    seedTask(f.tasks, { id: "old", title: "Old", status: "queued" });
    await vi.advanceTimersByTimeAsync(1000);
    await passed.take({ id: ID, text: WORDS });
    await drained(f.session, 1);
    for (const title of titles) await create(f, title);
    const is = (): Record<string, string> => Object.fromEntries(passed.calledBack(ID).map(({ title, is }) => [title, is]));
    return { ...w, is };
  }

  it("is closed where the message alone began it, and nothing else is touched", async () => {
    const { f, passed, callBack, is } = await begun("Alone", "Shared", "Merged", "Kept merge", "Approved", "Folder", "Done");
    const id = (title: string): string => taskOf(f, title).id;
    f.tasks.capture.attachAsk(ID, "old", "tool:steer_crewmate", false);
    await passed.take({ id: LATER, text: "And the tax." });
    await tick();
    f.tasks.capture.attachAsk(LATER, id("Shared"), "tool:steer_crewmate", false);
    f.tasks.placement.setLeadEnd(id("Kept merge"), { merged: 1 });
    f.tasks.close(id("Merged"), { status: "done", reason: "merged", actor: "captain" } as never);
    f.tasks.close(id("Done"), { status: "done", reason: "finished", actor: "firstmate" } as never);
    f.tasks.delivery.setPendingSettle(id("Approved"), { mode: "land", actor: "captain", requestedAt: 1, proceedWithOpen: false });
    f.db.prepare("UPDATE tasks SET started_at = 1 WHERE id = ?").run(id("Folder"));
    f.tasks.placement.recordShape(id("Folder"), { in_place: { folder: true } } as never, undefined as never);
    const before = { Alone: "stops", Shared: "shared", Merged: "landed", "Kept merge": "landed", Approved: "merging", Folder: "in-folder", Done: "finished", Old: "before" };
    expect(is()).toEqual(before);
    await callBack();
    await passed.stopWork(ID);
    expect(is()).toEqual({ ...before, Alone: "over" });
    const statuses = (): string[] => f.tasks.list().map(({ title, status }) => `${title} ${status}`);
    const after = statuses();
    expect(after.filter((each) => each.endsWith("dropped"))).toEqual(["Alone dropped"]);
    await passed.stopWork(ID);
    expect(statuses()).toEqual(after);
  });

  it("shared with a message that is called back too is closed with the second", async () => {
    const { f, passed, callBack, is } = await begun("Shared");
    await passed.take({ id: LATER, text: "And the tax." });
    await tick();
    f.tasks.capture.attachAsk(LATER, taskOf(f, "Shared").id, "tool:steer_crewmate", false);
    expect(is()).toEqual({ Shared: "shared" });
    await callBack(LATER);
    expect(is()).toEqual({ Shared: "stops" });
  });

  it("is not discarded a second time, which would remove a copy that could not be saved", async () => {
    const { f, passed } = await begun("Alone");
    const discard = vi.spyOn(f.supervisor.settling.settle, "requestDiscard");
    await passed.stopWork(ID);
    await passed.stopWork(ID);
    expect(discard).toHaveBeenCalledTimes(1);
  });

  it("closes a team lead with its two crewmates in mid-turn, and keeps the changes of all three", async () => {
    const h = await led();
    const one = await h.start("Move the taxes");
    const two = await h.start("Move the tips");
    h.commit(one, "taxes.md", "A tenth\n");
    h.commit(two, "tips.md", "None\n");
    h.tasks.capture.openAsk({ id: ID, at: 0, text: WORDS });
    h.tasks.capture.attachAsk(ID, h.leadId, "tool:spawn_crewmate", true);
    const passed = passedMessages(
      { firstmate: {}, tasks: h.tasks, recordDatabase: h.db, supervisor: h.supervisor, captainPlaces: {} } as unknown as Services,
      vi.fn(),
    );
    // One of its crew may be writing to its branch.
    const lease = h.supervisor.settling.locks.claim(one, "land");
    expect(passed.calledBack(ID)).toMatchObject([{ id: h.leadId, is: "merging" }]);
    lease.release();
    expect(passed.calledBack(ID)).toMatchObject([{ id: h.leadId, is: "stops" }]);
    await passed.stopWork(ID);
    await vi.waitFor(async () => {
      await new Promise((done) => setImmediate(done));
      expect([h.leadId, one, two].map((id) => h.tasks.get(id)?.status)).toEqual(["dropped", "dropped", "dropped"]);
      const kept = (id: string, file: string): string => gitIn(h.project.dir, "show", `refs/infinitary/kept/${id}:${file}`);
      expect([kept(h.leadId, "fees.md"), kept(one, "taxes.md"), kept(two, "tips.md")]).toEqual(["One\nTwo\nThree", "A tenth", "None"]);
    }, { timeout: 20_000, interval: 50 });
    expect(h.isMainAsItWas()).toBe(true);
    await h.supervisor.disposeAll();
  });
});
