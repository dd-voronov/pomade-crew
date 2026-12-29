/** Messages the host brings from the captain, and the way back (`passedRequests.ts`). */

import { describe, expect, it, vi } from "vitest";
import {
  drained,
  fakeClockEachTest,
  setup,
  tick,
  toolsOf,
} from "../../../tests/helpers/firstmateHarness";
import type { HostPassedRequests } from "./passedRequests";

fakeClockEachTest();

type Fixture = ReturnType<typeof setup>;
const ID = "7a1c0f3e-0000-4000-8000-000000000001";
const WORDS = "Fix the shipping price of the bakery’s shop.";

function host(states: Record<string, "open" | "back"> = { [ID]: "open" }) {
  const kept: [string, string][] = [];
  const passed: HostPassedRequests = {
    state: (id) => states[id],
    sendBack: (id, reason) => {
      states[id] = "back";
      kept.push([id, reason]);
    },
  };
  return { passed, kept, states };
}
const call = async (f: Fixture, name: string, params: object): Promise<string> => {
  const tool = f.specs.length > 0 ? toolsOf(f.specs).get(name) : undefined;
  if (!tool) throw new Error(`no tool ${name}`);
  return tool.execute("t", params as Record<string, unknown>).then(
    ({ content }) => content.map(({ text }) => text ?? "").join("\n"),
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  );
};
const back = (f: Fixture, reason = "The shop is Bakery’s, and this group is QuizLab.", id = ID) =>
  call(f, "send_back_request", { ask_id: id, reason });
const create = (f: Fixture, more: object = {}) =>
  call(f, "create_task", { title: "Fix the price", goal: "The price is right.", ...more });
const finish = async (f: Fixture, text = "Done.") => {
  f.session.emitTurnEnd(text);
  f.session.resolveNextPrompt();
  await tick();
};
const work = (f: Fixture) => f.tasks.list().filter(({ kind }) => kind === "work");
const told = (f: Fixture) => [...f.session.prompts, ...f.session.steers].join("\n");

async function reading(options: Parameters<typeof setup>[0] = {}, own = host()) {
  const f = setup({ silent: true, passedRequests: own.passed, ...options });
  await f.agent.converse({ text: WORDS, captainText: WORDS, askId: ID });
  await drained(f.session, 1);
  return { f, ...own };
}

describe("a message the host brings", () => {
  it("is the captain's, under the host's id, and is not taken a second time", async () => {
    const { f } = await reading();
    await f.agent.converse({ text: WORDS, askId: ID });
    await tick();
    expect(told(f).split(WORDS)).toHaveLength(2);
    await finish(f);
    await f.agent.converse({ text: WORDS, askId: ID });
    expect(f.tasks.capture.listAsks().map(({ id, text }) => [id, text])).toEqual([[ID, WORDS]]);
  });

  it("known already, frees nothing that a restart holds", async () => {
    const { f, passed } = await reading();
    await finish(f);
    f.agent.dispose();
    const release = vi.fn();
    const again = setup({
      silent: true,
      db: f.db,
      passedRequests: passed,
      restartHold: { holds: () => true, heldAs: () => undefined, release },
    });
    await again.agent.converse({ text: WORDS, askId: ID });
    expect(release).not.toHaveBeenCalled();
    await again.agent.converse("Go on.");
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("goes back once, with its reason, and is answered by that", async () => {
    const { f, kept } = await reading();
    expect(await back(f)).toContain("is sent back, and the app takes it to another group");
    expect(await back(f)).toContain("sent back already");
    expect(kept).toEqual([[ID, "The shop is Bakery’s, and this group is QuizLab."]]);
    await finish(f, "");
    await vi.advanceTimersByTimeAsync(60_000);
    await tick();
    // No retry for a missing answer, and no notice.
    expect(f.session.prompts).toHaveLength(1);
    expect(f.supervisor.cards.snapshot()).toEqual([]);
    expect(f.tasks.capture.getAsk(ID)).toMatchObject({ turnState: "closed", delivery: "covered" });
    expect(work(f)).toEqual([]);
  });

  it("read in the middle of a turn goes back too, and leaves the other message's work alone", async () => {
    const own = host();
    const f = setup({ silent: true, passedRequests: own.passed });
    await f.agent.converse("Look at the build logs.");
    await drained(f.session, 1);
    await f.agent.converse({ text: WORDS, askId: ID });
    await tick();
    expect(await back(f)).toContain("is sent back");
    const direct = f.tasks.capture.listAsks().find(({ id }) => id !== ID)?.id;
    expect(await create(f, { ask_id: ID })).toContain(`You sent message ${ID} back`);
    // Left to the turn, the work would be credited to both.
    expect(await create(f)).toContain(`You sent message ${ID} back`);
    expect(work(f)).toEqual([]);
    await create(f, { ask_id: direct });
    expect(work(f)).toHaveLength(1);
  });

  it("stays when it has work, until that work is dropped", async () => {
    const { f, kept } = await reading();
    await create(f, { ask_id: ID });
    const [task] = work(f);
    expect(await back(f)).toContain(`${task?.key} is work for this message`);
    expect(kept).toEqual([]);
    f.tasks.close(task?.id ?? "", { status: "dropped", reason: "cancelled", outcome: "A mistake.", actor: "firstmate" } as never);
    expect(await back(f)).toContain("is sent back");
  });

  it("has its way back only while the host serves it, from the next turn on", async () => {
    const own = host();
    let isServed = false;
    own.passed.isServed = () => isServed;
    const f = setup({ silent: true, passedRequests: own.passed });
    const newest = () => toolsOf(f.specs.slice(-1)).get("send_back_request");
    const turn = async (words: string, askId?: string) => {
      const before = f.session.prompts.length;
      await f.agent.converse({ text: words, ...(askId === undefined ? {} : { askId }) });
      await vi.waitFor(() => expect(f.session.prompts.slice(before).join()).toContain(words));
    };
    await turn("Look at the build logs.");
    expect(newest()).toBeUndefined();
    await finish(f);
    // The one retry of an answer.
    await finish(f);
    const sessions = f.specs.length;
    isServed = true;
    await turn(WORDS, ID);
    expect(f.specs).toHaveLength(sessions + 1);
    await newest()?.execute("t", { ask_id: ID, reason: "It is another group's." });
    expect(own.kept).toHaveLength(1);
    await finish(f, "");
    isServed = false;
    await turn("Thanks.");
    expect(newest()).toBeUndefined();
  });

  it("is refused for a message of the captain's own, an unknown one, and without a reason", async () => {
    const own = host({});
    const { f, kept } = await reading({}, own);
    expect(await back(f)).toContain("the captain wrote this message to you directly");
    expect(await back(f, "Why", "nobody")).toContain("Not sent back: ask_id must name an open message");
    own.states[ID] = "open";
    expect(await back(f, " ")).toContain("give the reason in one sentence");
    expect(await back(f, "a".repeat(301))).toContain("give the reason in one sentence");
    expect(kept).toEqual([]);
  });

  it("is not sent back when the host could not keep it", async () => {
    const own = host();
    own.passed.sendBack = () => {
      throw new Error("The disk is full.");
    };
    const { f } = await reading({}, own);
    expect(await back(f)).toContain("The disk is full.");
    expect(f.tasks.capture.getAsk(ID)?.answeredAt).toBeNull();
  });

  it("is not served again when its turn fails after it went back", async () => {
    const { f } = await reading();
    await back(f);
    f.session.emitTurnFailed("overloaded");
    f.session.resolveNextPrompt();
    await tick();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    await tick();
    expect(told(f).split(WORDS)).toHaveLength(2);
    expect(f.tasks.capture.listOpenAsks()).toEqual([]);
  });

  it("is not served again after a stop between the host's record and the engine's", async () => {
    const { f, passed, states } = await reading({ servesCutAgain: true });
    f.agent.dispose();
    states[ID] = "back";
    const again = setup({ silent: true, db: f.db, servesCutAgain: true, passedRequests: passed });
    again.agent.pokeInbox();
    await vi.advanceTimersByTimeAsync(10_000);
    await tick();
    expect(told(again)).toBe("");
    expect(again.tasks.capture.getAsk(ID)).toMatchObject({ turnState: "failed" });
    expect(again.tasks.capture.getAsk(ID)?.answeredAt).not.toBeNull();
    expect(again.supervisor.cards.snapshot()).toEqual([]);
  });

  it("without the host's keeping there is no such tool", async () => {
    const f = setup({ silent: true });
    await f.agent.converse(WORDS);
    await drained(f.session, 1);
    const plain = [...toolsOf(f.specs).keys()];
    expect(plain).not.toContain("send_back_request");
    const { f: given } = await reading();
    expect([...toolsOf(given.specs).keys()].filter((name) => !plain.includes(name))).toEqual([
      "send_back_request",
    ]);
  });
});
