// The switch as the settings page asks for it, over Crew's whole backend in a process of its own.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { taskRecord } from "../../tasks/record.fixture.ts";
import { taskFiles, tasksFolderOf } from "../taskFiles.ts";
import { ELSEWHERE, GROUP, runWorld } from "./run.fixture.ts";

type World = Awaited<ReturnType<typeof runWorld>>;
const others = ({ fake }: World): string[] => fake.agentTabs.filter(({ groupId }) => groupId === undefined).map(({ tabId, state }) => `${tabId} ${state}`);
const OTHERS = ["owners working", "another-app idle"];
const isAway = ({ steps }: World): boolean => steps().some((path) => path.endsWith("settings.json"));
const shelfIsEmpty = ({ shelf }: World): boolean => shelf().length === 0;
/** Killed in the middle of the summary's run, Crew leaves a while before the next try. */
const hurries = async (at: World): Promise<void> => {
  await expect.poll(() => shelfIsEmpty(at) || at.shelf().every(({ nextAt = 0 }) => nextAt > Date.now()), { timeout: 15_000 }).toBe(true);
  if (at.ends.includes("SIGKILL") && !shelfIsEmpty(at) && !at.written().includes("The secret summary.")) await at.hurry();
};

/** After the switch from the terminals, however often Crew was killed on the way. */
async function isWhollyOwn(at: World): Promise<void> {
  await at.on("own");
  expect(at.setting()).toBe('{ "crewmates": 2,\n  "sessions": "own" }\n');
  await expect.poll(() => at.written().match(/The secret summary\./g)?.length, { timeout: 15_000 }).toBe(1);
  await expect.poll(() => shelfIsEmpty(at), { timeout: 15_000 }).toBe(true);
  expect(at.mateTab()).toBeUndefined();
  expect(others(at)).toEqual(OTHERS);
  expect(await at.mate()).toEqual({ doing: "starts with your first message", own: true, exchange: [] });
  expect((await at.past()).map(({ about }) => about)).toEqual(["Plan the shelf"]);
}
async function isWhollyTerminals(at: World): Promise<void> {
  await at.on("terminals");
  expect(at.setting()).toBe('{ "crewmates": 2,\n  "sessions": "terminals" }\n');
  await expect.poll(() => at.written().match(/The secret summary\./g)?.length, { timeout: 15_000 }).toBe(1);
  await expect.poll(() => shelfIsEmpty(at), { timeout: 15_000 }).toBe(true);
  expect(await at.mate()).toEqual({ doing: "starts with your first message", exchange: [] });
  expect((await at.past()).map(({ about }) => about)).toEqual(["Plan the shelf"]);
  expect(others(at)).toEqual(OTHERS);
}

describe("the switch", () => {
  it("goes there and back: a Group Leader on a turn is ended, its tab closed, and the new one gets nothing of it", async () => {
    const at = await runWorld("terminals");
    await at.tell("Plan the shelf");
    expect(await at.look()).toEqual({ sessions: "terminals", holders: [], mates: [{ groupId: GROUP, name: "Study", onTurn: true }], stays: [], waits: { tasks: 0, cards: 0 } });
    expect(await at.go("own")).toEqual({ status: "switching" });
    await isWhollyOwn(at);
    expect(at.ends).toEqual([0]);

    // The conversation in Crew's own sessions, and back.
    await at.tell("Paint the wall");
    const told = (): string => readFileSync(join(at.workspace, `Apps/pomade-crew/engine/${GROUP}/.pomade/data/mate.json`), "utf8");
    expect(told()).not.toMatch(/shelf|secret/);
    expect(await at.look()).toMatchObject({ sessions: "own", holders: [], mates: [{ groupId: GROUP, name: "Study", onTurn: false }] });
    expect(await at.go("terminals")).toEqual({ status: "switching" });
    await at.on("terminals");
    await expect.poll(async () => (await at.past()).map(({ about }) => about), { timeout: 15_000 }).toEqual(["Paint the wall", "Plan the shelf"]);
    await expect.poll(() => at.written().match(/The secret summary\./g)?.length, { timeout: 15_000 }).toBe(2);
    await at.call("mates.send", { groupId: GROUP, text: "Good morning" });
    await expect.poll(() => at.fake.openedAgentTabs.length, { timeout: 15_000 }).toBe(2);
    const prompts = JSON.stringify(at.fake.openedAgentTabs[1]);
    expect(prompts).toContain("Good morning");
    expect(prompts).not.toMatch(/shelf|wall|secret/);

    // Once more: the engine's conversation from before has ended and is not gone on with.
    at.fake.updateAgentTab(at.mateTab() ?? "", { state: "idle" });
    expect(await at.go("own")).toEqual({ status: "switching" });
    await at.on("own");
    expect(await at.mate()).toMatchObject({ doing: "starts with your first message", exchange: [] });
    expect(others(at)).toEqual(OTHERS);
  });

  it("is held by a crewmate at work, and names it; one that is idle, and its work, stay", async () => {
    const at = await runWorld("terminals");
    const files = taskFiles(tasksFolderOf(at.workspace));
    const tabId = "another-app";
    files.put(taskRecord({ groupId: GROUP, crewmate: { agentId: "claude", tabId, sessionId: "other" } }));
    at.fake.updateAgentTab(tabId, { state: "working" });
    const held = await at.settled(at.look, ({ holders }) => holders.length === 1);
    expect(held).toMatchObject({ holders: [{ groupId: GROUP, group: "Study", key: "QUIZ-1", why: "working" }], stays: [{ groupId: GROUP, name: "Study", tasks: 1, cards: 0 }] });
    expect(await at.go("own")).toEqual({ status: "refused", look: held });
    expect(at.sessions()).toBe("terminals");
    // Nothing is held still after a refusal.
    await at.call("mates.send", { groupId: GROUP, text: "Good morning" });
    await expect.poll(at.mateTab, { timeout: 15_000 }).toBeDefined();
    at.fake.updateAgentTab(tabId, { state: "idle" });
    expect(await at.go("own")).toEqual({ status: "switching" });
    expect((await at.on("own")).waits).toEqual({ tasks: 1, cards: 0 });
    expect(at.fake.agentTabs.some((tab) => tab.tabId === tabId)).toBe(true);
  });

  it("is held by the crew's own sessions too: a turn, a command and a merge, each with its why", async () => {
    const at = await runWorld("own");
    const data = join(at.workspace, `Apps/pomade-crew/engine/${GROUP}/.pomade/data`);
    writeFileSync(join(data, "holding.json"), JSON.stringify({ turns: ["a", "b"], commands: ["c"], merging: ["b"], firstmate: true }));
    const { holders, mates } = await at.look();
    expect(holders.map(({ why }) => why)).toEqual(["working", "landing", "command"]);
    expect(holders[0]).toEqual({ groupId: GROUP, group: "Study", key: "QUIZ-7", title: "Add a score", why: "working" });
    expect(mates).toEqual([{ groupId: GROUP, name: "Study", onTurn: true }]);
    expect(await at.go("terminals")).toMatchObject({ status: "refused" });
    writeFileSync(join(data, "holding.json"), JSON.stringify({ turns: [], commands: [], merging: [], firstmate: true }));
    expect(await at.go("terminals")).toEqual({ status: "switching" });
    await at.on("terminals");
  });

  it("leaves a settings file it cannot read as it is, and a page of the way before the switch presses nothing", async () => {
    const at = await runWorld("terminals");
    expect(await at.go("terminals")).toMatchObject({ status: "refused", look: { sessions: "terminals" } });
    writeFileSync(join(at.workspace, "Apps/pomade-crew/settings.json"), "{ mine");
    expect(await at.go("own")).toMatchObject({ status: "refused", look: { problem: expect.stringContaining("settings.json was left as it is") as unknown } });
    expect(at.setting()).toBe("{ mine");
    expect(at.ends).toEqual([]);
  });

  it("needs no summary: signed out, it is made and the conversation is there to read", async () => {
    const at = await runWorld("terminals");
    at.summing(`echo '{"type":"result","result":"Error during compaction: Not logged in · Please run /login","total_cost_usd":0}'`);
    await at.tell("Plan the shelf");
    await at.go("own");
    await at.on("own");
    await expect.poll(() => at.said().includes("was not summed up yet: Claude Code said: Error during compaction: Not logged in"), { timeout: 15_000 }).toBe(true);
    expect(at.written()).toContain("Plan the shelf");
    expect((await at.past()).map(({ about }) => about)).toEqual(["Plan the shelf"]);
    await at.tell("Paint the wall");
  });

  it("changed by hand in the file, it comes to the same at Crew's next start", async () => {
    const at = await runWorld("terminals");
    await at.tell("Plan the shelf");
    writeFileSync(join(at.workspace, "Apps/pomade-crew/settings.json"), '{ "crewmates": 2,\n  "sessions": "own" }\n');
    at.kill();
    await isWhollyOwn(at);
  });
});

describe.each([
  ["to Crew's own sessions", "terminals", "own", isWhollyOwn],
  ["to Pomade's terminals", "own", "terminals", isWhollyTerminals],
] as const)("Crew killed on the way %s", (_words, from, to, isWholly) => {
  /** One switch with its steps. */
  const switched = async (after: number): Promise<World> => {
    const at = await runWorld(from);
    await at.tell("Plan the shelf");
    at.cutAfter(after);
    // The kill may take the answer along.
    await at.go(to).catch(() => {});
    return at;
  };

  it("before the setting is written, works as before", async () => {
    const at = await runWorld(from);
    await at.tell("Plan the shelf");
    at.kill();
    await at.on(from);
    expect((await at.look()).mates).toHaveLength(1);
    expect(await at.past()).toEqual([]);
    expect(isAway(at)).toBe(false);
  });

  it("after any step from there on, ends up wholly on the other", async () => {
    const whole = await switched(Number.POSITIVE_INFINITY);
    await isWholly(whole);
    const steps = whole.steps();
    expect(steps[0]).toMatch(/settings\.json$/);
    expect(steps.length).toBeGreaterThan(7);
    const cuts = steps.map((_, index) => index + 1);
    while (cuts.length > 0)
      await Promise.all(
        cuts.splice(0, 4).map(async (after) => {
          const at = await switched(after);
          await expect.poll(() => at.ends, { timeout: 15_000 }).toContain("SIGKILL");
          await at.on(to);
          if (steps.slice(0, after).some((path) => path.endsWith(".md"))) await hurries(at);
          await isWholly(at).catch((error: unknown) => {
            throw new Error(`killed after step ${after}, ${steps[after - 1]}: ${String(error)}\n${at.said()}`);
          });
        }),
      );
  });
});

describe("without a value in the settings", () => {
  for (const [workspace, way] of [
    ["new", "own"],
    ["used", "terminals"],
  ] as const)
    it(`a workspace that is ${workspace} starts on ${way}, and stays there over a kill`, async () => {
      const at = await runWorld(workspace);
      const written = `{\n  "sessions": "${way}"\n}\n`;
      expect(at.setting()).toBe(written);
      at.kill();
      await expect.poll(() => at.ends.length, { timeout: 15_000 }).toBe(1);
      await at.on(way);
      expect(at.setting()).toBe(written);
      expect(others(at)).toEqual(OTHERS);
      expect(at.elsewhere()).toBe(ELSEWHERE);
    });
});
