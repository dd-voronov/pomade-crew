/** A captain's message a quit or crash cut, under a host that has it served again (`HostCapabilities.servesCutAgain`). */

import { describe, expect, it } from "vitest";
import {
  drained,
  fakeClockEachTest,
  setup,
  tick,
  toolsOf,
} from "../../../tests/helpers/firstmateHarness";
import { FIRSTMATE_RECIPIENT, InboxStore } from "../storage/inboxStore";

fakeClockEachTest();

const questions = (f: ReturnType<typeof setup>) =>
  f.tasks.list().filter((record) => record.kind === "question");
const lane = (f: ReturnType<typeof setup>) =>
  new InboxStore(f.db).allFor(FIRSTMATE_RECIPIENT).map((row) => row.facts?.kind);

async function cut(act?: (f: ReturnType<typeof setup>) => Promise<unknown>) {
  const before = setup({ silent: true });
  await before.agent.converse("Write the timer.");
  await act?.(before);
  before.agent.dispose();
  before.session.resolveNextPrompt();
  await tick();
  return setup({ silent: true, db: before.db, servesCutAgain: true });
}

describe("a message of the captain's that a crash cut", () => {
  it("is served again whole, as the same message, when nothing came of it", async () => {
    const f = await cut();
    expect(questions(f)).toEqual([]);
    expect(lane(f)).toEqual(["captain-turn"]);
    f.agent.pokeInbox();
    await drained(f.session, 1);
    expect(f.session.prompts[0]).toContain("[user]\nWrite the timer.");
    await toolsOf(f.specs).get("emit_card")?.execute("c1", {
      title: "The timer",
      body: "<p>It is written.</p>",
    });
    f.session.emitTurnEnd("Done.");
    f.session.resolveNextPrompt();
    await tick();
    expect(f.tasks.capture.listAsks()).toMatchObject([
      { text: "Write the timer.", turnState: "closed", attachedVia: "tool:emit_card" },
    ]);
  });

  it("is not served twice when the second turn is cut too", async () => {
    const f = await cut();
    f.agent.pokeInbox();
    await drained(f.session, 1);
    f.agent.dispose();
    const again = setup({ silent: true, db: f.db, servesCutAgain: true });
    const inbox = new InboxStore(again.db);
    expect([
      ...inbox.allFor(FIRSTMATE_RECIPIENT),
      ...inbox.inFlight(FIRSTMATE_RECIPIENT),
    ].map((row) => row.id)).toHaveLength(1);
    expect(again.tasks.capture.listAsks()).toHaveLength(1);
  });

  it("is not done again when something already came of it", async () => {
    const f = await cut((before) =>
      Promise.resolve(
        toolsOf(before.specs).get("emit_card")?.execute("c1", {
          title: "The timer",
          body: "<p>It is written.</p>",
        }),
      ),
    );
    expect(lane(f)).not.toContain("captain-turn");
  });
});
