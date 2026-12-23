// A first mate that was in the middle of its turn when Pomade quit.

import { describe, expect, it } from "vitest";

import { GATHER_MS, GROUP, mateWorld, quiet, WORK_LASTS_MS } from "./mates.fixture.ts";

const CUT = "in the middle of your last turn";

/** Pomade quits, `state` being what its tab last said, and is there again with the tab, its agent resumed. */
async function restarted(state: "working" | "idle" | "needs-you" = "working") {
  const at = await mateWorld();
  await at.begin();
  at.fake.updateAgentTab(at.mateTab(), { state });
  await quiet(50);
  at.crew.stop();
  at.fake.updateAgentTab(at.mateTab(), { state: "exited" });
  await quiet(50);
  await at.open("run-2");
  at.fake.updateAgentTab(at.mateTab(), { state: "idle" });
  await quiet(50);
  return Object.assign(at, { read: () => at.crew.mates.read(GROUP) });
}

describe("a first mate that Pomade's quit cut off", () => {
  it.each(["working", "needs-you"] as const)("says so when it was last %s, and gets nothing until the Owner acts", async (state) => {
    const at = await restarted(state);
    expect(await at.read()).toMatchObject({ doing: "cut off when Pomade quit", cutOff: true });
    at.crew.mates.news(GROUP, "A report.", { wakes: true });
    // The Owner did something else in the group.
    await quiet(GATHER_MS + 200);
    expect(at.sent()).toEqual([]);
    expect((await at.read()).doing).toBe("cut off when Pomade quit · reads the news of its crew with your next message");
  });

  it("goes on with Continue all, once however often it is pressed, and looks first at what took effect", async () => {
    const at = await restarted();
    expect(await Promise.all([at.crew.mates.sendOn(GROUP), at.crew.mates.sendOn(GROUP)])).toEqual([[], []]);
    expect(at.sent()).toHaveLength(1);
    expect(at.sent()[0]).toMatch(/\[fm-op\] news\n\nThe app closed[^]*check what already took effect[^]*Carry on from where you stopped\.$/);
    expect(at.sent()[0]).not.toContain("[captain]");
    expect((await at.read()).cutOff).toBeUndefined();
    expect(await at.crew.mates.sendOn(GROUP)).toEqual([]);
    at.idle();
    await quiet();
    expect(at.sent()).toHaveLength(1);
  });

  it("goes on with the Owner's message when that comes first, which says so too, and is not sent on again", async () => {
    const at = await restarted();
    await at.crew.mates.send(GROUP, "What about my last message?");
    await expect.poll(at.sent).toHaveLength(1);
    expect(at.sent()[0]).toMatch(new RegExp(`${CUT}[^]*Go by the captain's words below[^]*What about my last message\\?$`));
    expect(await at.read()).not.toHaveProperty("cutOff");
    expect(await at.crew.mates.sendOn()).toEqual([]);
    await at.crew.mates.send(GROUP, "And now?");
    await expect.poll(at.sent).toHaveLength(2);
    expect(at.sent()[1]).not.toContain(CUT);
  });

  it("is brought back by Continue all when its session is in no tab", async () => {
    const at = await restarted();
    at.fake.closeAgentTab(at.mateTab());
    expect(await at.crew.mates.sendOn()).toEqual([]);
    expect(at.fake.openedAgentTabs.at(-1)).toMatchObject({ groupId: GROUP, sessionId: "m-1" });
    expect(at.sent()).toEqual([expect.stringContaining(CUT)]);
  });

  it("says why it could not be sent on yet, still counts, and goes on once it can", async () => {
    const at = await restarted();
    at.fake.setAgentDraft(at.mateTab(), true);
    expect(await at.crew.mates.sendOn(GROUP)).toEqual(["The first mate was not sent on yet. The first mate's input box holds text you have not sent."]);
    expect((await at.read()).cutOff).toBe(true);
    at.fake.setAgentDraft(at.mateTab(), false);
    at.fake.updateAgentTab(at.mateTab(), { state: "needs-you" });
    at.idle();
    await expect.poll(at.sent).toHaveLength(1);
    expect((await at.read()).cutOff).toBeUndefined();
  });

  it("forgets a press that the next quit came before", async () => {
    const at = await restarted();
    at.fake.setAgentDraft(at.mateTab(), true);
    await at.crew.mates.sendOn(GROUP);
    at.crew.stop();
    at.fake.setAgentDraft(at.mateTab(), false);
    await at.open("run-3");
    await quiet();
    expect(at.sent()).toEqual([]);
    expect((await at.read()).cutOff).toBe(true);
    // An act of the Owner's elsewhere in the group is not that press.
    at.crew.mates.ownerActed(GROUP);
    await quiet();
    expect(at.sent()).toEqual([]);
  });

  it("stays cut off when it looks at work for a moment, as a session that is brought back may", async () => {
    const at = await restarted();
    for (let time = 0; time < 3; time += 1) {
      at.fake.updateAgentTab(at.mateTab(), { state: "working" });
      await quiet(WORK_LASTS_MS / 2);
      at.idle();
      await quiet(20);
    }
    await quiet(WORK_LASTS_MS);
    expect(await at.read()).toMatchObject({ doing: "cut off when Pomade quit", cutOff: true });
    expect(await at.crew.mates.sendOn(GROUP)).toEqual([]);
    expect(at.sent()).toEqual([expect.stringContaining(CUT)]);
  });

  it("is not cut off any more once it works again, as after the Owner's words in its terminal", async () => {
    const at = await restarted();
    at.fake.updateAgentTab(at.mateTab(), { state: "working" });
    await expect.poll(async () => (await at.read()).doing).toBe("working");
    at.idle();
    await quiet(50);
    expect(await at.read()).toMatchObject({ doing: "idle" });
    expect((await at.read()).cutOff).toBeUndefined();
  });
});

it("is cut off by the quit itself too, which Crew may hear of before it goes", async () => {
  const at = await mateWorld();
  await at.begin();
  await quiet(50);
  at.crew.mates.tabExited({ tabId: at.mateTab(), projectId: "__workspace__", agentId: "claude", sessionId: "m-1", reason: "quit" });
  expect((await at.crew.mates.read(GROUP)).cutOff).toBe(true);
  at.crew.stop();
  at.fake.updateAgentTab(at.mateTab(), { state: "idle" });
  await at.open("run-2");
  expect(await at.crew.mates.read(GROUP)).toMatchObject({ doing: "cut off when Pomade quit", cutOff: true });
});

describe("a first mate that was not cut off", () => {
  it("was idle when Pomade quit", async () => {
    const at = await restarted("idle");
    expect((await at.read()).doing).toBe("idle");
    expect(await at.crew.mates.sendOn(GROUP)).toEqual([]);
    expect(at.sent()).toEqual([]);
  });

  it("was at work when Crew alone started again", async () => {
    const at = await mateWorld();
    await at.begin();
    await quiet(50);
    at.crew.stop();
    await at.open("run-1");
    expect((await at.crew.mates.read(GROUP)).doing).toBe("working");
  });

  it("ended by itself before", async () => {
    const at = await mateWorld();
    await at.begin();
    await quiet(50);
    const exit = { tabId: at.mateTab(), projectId: "__workspace__", agentId: "claude", sessionId: "m-1" };
    at.crew.mates.tabExited({ ...exit, reason: "exit" });
    at.crew.stop();
    at.fake.closeAgentTab(at.mateTab());
    await at.open("run-2");
    expect((await at.crew.mates.read(GROUP)).doing).toBe("not running");
  });

  it("was starting fresh, which goes on by its own rules", async () => {
    const at = await mateWorld();
    await at.begin();
    at.idle();
    await at.crew.mates.startFresh(GROUP);
    await expect.poll(at.sent).toHaveLength(1);
    at.fake.updateAgentTab(at.mateTab(), { state: "working" });
    await quiet(50);
    at.crew.stop();
    at.fake.updateAgentTab(at.mateTab(), { state: "exited" });
    await quiet(50);
    await at.open("run-2");
    const now = await at.crew.mates.read(GROUP);
    expect(now.doing).toContain("starts fresh with your next message");
    expect(now.cutOff).toBeUndefined();
  });
});
