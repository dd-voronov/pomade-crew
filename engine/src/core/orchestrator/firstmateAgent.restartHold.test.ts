/** The first mate's lane while a restart holds it (`HostCapabilities.restartHold`). */

import { describe, expect, it } from "vitest";
import { fakeClockEachTest, setup, tick } from "../../../tests/helpers/firstmateHarness";
import { FIRSTMATE_RECIPIENT, InboxStore } from "../storage/inboxStore";

fakeClockEachTest();

function held() {
  const lanes = new Set([FIRSTMATE_RECIPIENT, "t-1"]);
  const f = setup({
    restartHold: { holds: (lane) => lanes.has(lane), release: (lane) => void lanes.delete(lane) },
    beforeBoot: ({ db }) => {
      new InboxStore(db).enqueue(FIRSTMATE_RECIPIENT, "The build on main is red.");
    },
  });
  return { ...f, lanes };
}

describe("a first mate a restart holds", () => {
  it("is delivered nothing, whatever pokes its lane, until its lane is let go", async () => {
    const f = held();
    f.agent.startDeliveryAtBoot();
    f.agent.pokeInbox();
    await tick();
    expect(f.session.prompts).toEqual([]);
    expect(new InboxStore(f.db).allFor(FIRSTMATE_RECIPIENT)).toHaveLength(1);
    f.lanes.delete(FIRSTMATE_RECIPIENT);
    f.agent.pokeInbox();
    await tick();
    expect(f.session.prompts.join("\n")).toContain("The build on main is red.");
  });

  it("answers the captain's own message, which ends the hold for it alone", async () => {
    const f = held();
    await f.agent.converse("What is open?");
    await tick();
    expect(f.session.prompts.join("\n")).toContain("What is open?");
    expect([...f.lanes]).toEqual(["t-1"]);
  });
});
