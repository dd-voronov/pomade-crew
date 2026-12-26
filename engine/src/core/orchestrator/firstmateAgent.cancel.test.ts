/** The captain cancels a message the first mate has not read (`TakeBacks.cancel`). */

import { describe, expect, it, vi } from "vitest";
import {
  drained,
  fakeClockEachTest,
  setup,
  tick,
  toolsOf,
} from "../../../tests/helpers/firstmateHarness";
import { FIRSTMATE_RECIPIENT, InboxStore } from "../storage/inboxStore";

fakeClockEachTest();

type Fixture = ReturnType<typeof setup>;
const WAITS = "Delete the old logs too.";
const lane = (f: Fixture) => {
  const inbox = new InboxStore(f.db);
  return [...inbox.allFor(FIRSTMATE_RECIPIENT), ...inbox.inFlight(FIRSTMATE_RECIPIENT)];
};
const asks = (f: Fixture) => f.tasks.capture.listAsks().map((ask) => ask.text);
const idOf = (f: Fixture, text: string) => {
  const ask = f.tasks.capture.listAsks().find((each) => each.text === text);
  if (!ask) throw new Error(`no message says ${text}`);
  return ask.id;
};
const standing = (f: Fixture) =>
  f.agent.unendedMessages().map(({ ask, waits, cancels }) => [ask.text, waits, cancels]);
const finish = async (f: Fixture) => {
  f.session.emitTurnEnd("Noted.");
  f.session.resolveNextPrompt();
  await tick();
};
/** Ends each turn until none is left, and says what they all began with. */
const allPrompts = async (f: Fixture) => {
  for (let turn = 0; turn < 6; turn += 1) await finish(f);
  return f.session.prompts.join("\n");
};
const told = (f: Fixture) => [...f.session.prompts, ...f.session.steers].join("\n");
/** Nothing is left that wakes the first mate, stands open or tells of it. */
const isGone = (f: Fixture, text = WAITS) => {
  expect(JSON.stringify(lane(f))).not.toContain(text);
  expect(asks(f)).not.toContain(text);
  expect(JSON.stringify(f.tasks.list())).not.toContain(text);
};

/** A turn that runs, and messages its session holds until the turn's next step. */
async function busy(...waiting: string[]) {
  const f = setup({ silent: true });
  await f.agent.converse("Look at the build logs.");
  await drained(f.session, 1);
  f.session.holdSteers();
  for (const text of waiting) await f.agent.converse(text);
  return f;
}

describe("a message the captain cancels", () => {
  it("leaves the running turn's session, whichever of those that wait it is", async () => {
    const f = await busy("First.", WAITS, "Last.");
    expect(standing(f)).toEqual([
      ["Look at the build logs.", false, false],
      ["First.", true, true],
      [WAITS, true, true],
      ["Last.", true, true],
    ]);
    // Longer than a take back would wait for.
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(await f.agent.cancelMessage(idOf(f, WAITS))).toBe("cancelled");
    isGone(f);
    const prompts = await allPrompts(f);
    expect(prompts).toContain("First.");
    expect(prompts).toContain("Last.");
    expect(prompts).not.toContain(WAITS);
  });

  it("does not come back after a restart, and wakes nobody", async () => {
    const f = await busy(WAITS);
    await f.agent.cancelMessage(idOf(f, WAITS));
    f.agent.dispose();
    f.session.resolveNextPrompt();
    await tick();
    const again = setup({ silent: true, db: f.db, servesCutAgain: true });
    isGone(again);
    again.agent.pokeInbox();
    await drained(again.session, 1);
    expect(told(again)).toContain("Look at the build logs.");
    expect(told(again)).not.toContain(WAITS);
  });

  it("can wait on the lane over a restart and be cancelled there", async () => {
    const f = await busy(WAITS);
    f.agent.dispose();
    f.session.resolveNextPrompt();
    await tick();
    const again = setup({ silent: true, db: f.db, servesCutAgain: true });
    expect(standing(again).at(-1)).toEqual([WAITS, true, true]);
    expect(await again.agent.cancelMessage(idOf(again, WAITS))).toBe("cancelled");
    isGone(again);
  });

  it("is dropped while it is still being handed over", async () => {
    let release = () => {};
    const source = new Promise<never>((resolve) => {
      release = () => resolve(undefined as never);
    });
    const f = setup({ silent: true, selfSourceFactsAsync: () => source });
    const sending = f.agent.converse(WAITS);
    await vi.waitFor(() => expect(standing(f)).toEqual([[WAITS, true, true]]));
    expect(await f.agent.cancelMessage(idOf(f, WAITS))).toBe("cancelled");
    release();
    await sending;
    await tick();
    expect(told(f)).toBe("");
    isGone(f);
  });

  it("stays when the turn has read it, began with it, or ended with it", async () => {
    const f = await busy(WAITS);
    const id = idOf(f, WAITS);
    expect(await f.agent.cancelMessage(idOf(f, "Look at the build logs."))).toBe("read");
    f.session.readSteers();
    expect(standing(f).at(-1)).toEqual([WAITS, false, false]);
    expect(await f.agent.cancelMessage(id)).toBe("read");
    await finish(f);
    expect(await f.agent.cancelMessage(id)).toBe("read");
    expect(asks(f)).toContain(WAITS);
    expect(told(f)).not.toContain("took back");
  });

  it("stays when it is read in the very moment of the cancel", async () => {
    const f = await busy(WAITS);
    const withdraw = f.session.withdrawSteer?.bind(f.session);
    f.session.withdrawSteer = async (text) => {
      f.session.readSteers();
      return (await withdraw?.(text)) ?? false;
    };
    expect(await f.agent.cancelMessage(idOf(f, WAITS))).toBe("read");
    expect(asks(f)).toContain(WAITS);
    await finish(f);
  });

  it("reaches the next turn when the session neither read it nor gives it back", async () => {
    const f = await busy(WAITS);
    f.session.withdrawSteer = async () => false;
    expect(await f.agent.cancelMessage(idOf(f, WAITS))).toBe("read");
    expect(await allPrompts(f)).toContain(WAITS);
  });

  it("answers a second press as the first, and one for a message that is gone", async () => {
    const f = await busy(WAITS);
    const id = idOf(f, WAITS);
    const both = await Promise.all([f.agent.cancelMessage(id), f.agent.cancelMessage(id)]);
    expect(both).toEqual(["cancelled", "cancelled"]);
    expect(await f.agent.cancelMessage(id)).toBe("cancelled");
    await finish(f);
  });

  it("leaves the turn's last words beside the message that turn answered", async () => {
    const f = await busy(WAITS);
    await f.agent.cancelMessage(idOf(f, WAITS));
    await finish(f);
    expect(f.tasks.capture.lastTurn()).toMatchObject({
      you: "Look at the build logs.",
      reply: { text: "Noted." },
      previous: null,
    });
  });

  it("is not cancelled once work was filed for it by name", async () => {
    const f = await busy(WAITS);
    const id = idOf(f, WAITS);
    await toolsOf(f.specs).get("create_task")?.execute("t", {
      title: "Delete the logs",
      goal: "The logs are gone.",
      ask_id: id,
    });
    expect(standing(f).at(-1)).toEqual([WAITS, true, false]);
    expect(await f.agent.cancelMessage(id)).toBe("read");
    await finish(f);
  });
});
