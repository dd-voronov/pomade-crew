import { describe, expect, it, vi } from "vitest";
import { drained, fakeClockEachTest, setup, tick, toolsOf } from "../../tests/helpers/firstmateHarness";
import { passedMessages } from "./passed";

fakeClockEachTest();

const ID = "7a1c0f3e-0000-4000-8000-000000000001";
const LATER = "7a1c0f3e-0000-4000-8000-000000000002";
const WORDS = "Fix the shipping price.\n\nIt is 0 for every order.";

function world(options: Parameters<typeof setup>[0] = {}) {
  const f = setup({ silent: true, passedRequests: { state: () => "open", sendBack: () => {} }, ...options });
  const say = vi.fn();
  const passed = passedMessages(
    {
      firstmate: f.agent,
      tasks: f.tasks,
      recordDatabase: f.db,
      captainPlaces: { sourceComputer: () => undefined },
    } as unknown as Parameters<typeof passedMessages>[0],
    say,
  );
  return { f, passed, say };
}
const create = (f: ReturnType<typeof setup>, askId: string) =>
  toolsOf(f.specs).get("create_task")?.execute("t", { title: "Fix the price", goal: "It is right.", ask_id: askId });

describe("the captain's messages that Crew brings", () => {
  it("are taken once, and tell how far each got and what came of it", async () => {
    const { f, passed } = world();
    expect(passed.request(ID)).toBeUndefined();
    await passed.take({ id: ID, text: WORDS });
    await passed.take({ id: ID, text: WORDS });
    await drained(f.session, 1);
    expect(f.tasks.capture.listAsks().map(({ id, text }) => [id, text])).toEqual([[ID, WORDS]]);
    expect(f.tasks.capture.captainAskText(ID)).toBe(WORDS);
    expect(passed.request(ID)).toEqual({ state: "heard", tasks: [] });
    f.session.holdSteers();
    await passed.take({ id: LATER, text: "And the tax." });
    await tick();
    expect(passed.request(LATER)).toEqual({ state: "waiting", tasks: [] });
    await create(f, ID);
    const [task] = f.tasks.list().filter(({ kind }) => kind === "work");
    expect(passed.request(ID)?.tasks).toEqual([
      { id: task?.id, key: task?.key, title: "Fix the price", status: "open", began: true },
    ]);
    // Cancelled in the group's own screen, nothing is left of it.
    expect(await f.agent.cancelMessage(LATER)).toBe("cancelled");
    expect(passed.request(LATER)).toBeUndefined();
    f.session.emitTurnEnd("Filed.");
    f.session.resolveNextPrompt();
    await tick();
    expect(passed.request(ID)?.state).toBe("ended");
  });

  it("are refused when nothing of them was saved, and only then", async () => {
    const { f, passed, say } = world();
    await expect(passed.take({ id: ID, text: "  " })).rejects.toThrow("did not take");
    vi.spyOn(f.tasks.capture, "openAsk").mockImplementationOnce(() => {
      throw new Error("The disk is full.");
    });
    await expect(passed.take({ id: ID, text: WORDS })).rejects.toThrow("The disk is full.");
    expect(passed.request(ID)).toBeUndefined();
    await passed.take({ id: ID, text: WORDS });
    expect(passed.request(ID)).toBeDefined();
    await drained(f.session, 1);
    expect(say).not.toHaveBeenCalled();
  });
});
