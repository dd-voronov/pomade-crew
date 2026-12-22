import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { HostError } from "pomade-kit/sdk";
import { describe, expect, it, vi } from "vitest";

import { FIRSTMATE_SUMMARY_INSTRUCTIONS } from "../../process/ported/core/prompts/firstmateSummary.ts";
import { tempFolder } from "../tasks.fixture.ts";
import { GATHER_MS, GROUP, mateWorld, quiet } from "./mates.fixture.ts";

const SUMMARY = '4. The captain\'s rulings\n"We release only on Thursdays."';
const FOLDER = `Apps/pomade-crew/groups/${GROUP}`;

/** The transcript of the first conversation, as Claude Code writes one. */
function transcript(): string {
  const file = join(tempFolder(), "m-1.jsonl");
  const line = (type: string, minute: number, content: unknown) => JSON.stringify({ type, timestamp: `2026-12-20T09:0${minute}:00.000Z`, message: { role: type, content } });
  writeFileSync(
    file,
    [
      line("user", 0, 'You are the first mate of the group "Study" in Crew. Read x.\n\n[fm-op] context (not the user)\nproject_scopes: quizlab\n\n[captain] message:ab12\n\nWe release only on Thursdays.'),
      line("assistant", 1, [{ type: "thinking", thinking: "Hm." }, { type: "text", text: "Noted: Thursdays." }]),
    ].join("\n"),
  );
  return file;
}
const claudes = () => ({ "m-1": { provider: "claude-code", transcript: transcript() } });

/** A first mate that is idle after its first turn. */
async function idleMate(options: Parameters<typeof mateWorld>[0]) {
  const at = await mateWorld(options);
  await at.begin("We release only on Thursdays.");
  const old = at.mateTab();
  at.idle();
  const caller = { tabId: old, projectId: "__workspace__" };
  return Object.assign(at, {
    old,
    /** What its agent's hook tells Crew. */
    fold: async (moment: "before" | "after" | "done", summary?: string, from = caller) => at.crew.mates.fold(from, await at.host.agentTabs.list(), moment, summary),
    doing: async () => (await at.crew.mates.read(GROUP)).doing,
    summaryFile: join(at.state, "first-mates", GROUP, "summary.md"),
  });
}

describe("Start fresh", () => {
  it("writes nothing more once Crew stops while the old conversation is put away", async () => {
    const at = await idleMate({ sessions: claudes() });
    const file = join(at.state, "first-mates", `${GROUP}.json`);
    let atStop: string | undefined;
    vi.spyOn(at.host.agentTabs, "close").mockImplementation(() => {
      at.crew.stop();
      atStop = readFileSync(file, "utf8");
      return Promise.resolve({ closed: true });
    });
    await at.crew.mates.startFresh(GROUP);
    await expect.poll(at.sent).toEqual(["/compact"]);
    await at.fold("done", SUMMARY);
    await expect.poll(() => atStop).toBeDefined();
    await quiet(50);
    expect(JSON.parse(atStop ?? "{}")).toMatchObject({ ended: [{ sessionId: "m-1", tabId: at.old }] });
    expect(readFileSync(file, "utf8")).toBe(atStop);
  });

  it("has the conversation fold, and opens the next one with that summary and what came meanwhile", async () => {
    const at = await idleMate({ sessions: claudes() });
    expect(await at.crew.mates.startFresh(GROUP)).toEqual({ status: "done" });
    await expect.poll(at.sent).toEqual(["/compact"]);
    at.fake.updateAgentTab(at.old, { state: "working" });
    expect(await at.doing()).toBe("writing a summary for a new conversation");
    expect(await at.crew.mates.startFresh(GROUP)).toMatchObject({ status: "refused" });

    // Neither goes to the conversation that ends.
    at.crew.mates.news(GROUP, "QUIZ-1 is ready.", { wakes: true });
    await at.crew.mates.send(GROUP, "Is it in?");
    await quiet(GATHER_MS + 200);
    expect(at.sent()).toEqual(["/compact"]);
    expect((await at.crew.mates.read(GROUP)).exchange.at(-1)?.waits).toBe("It goes to the new conversation, once the first mate has written its summary.");

    at.idle();
    expect(await at.fold("done", SUMMARY)).toBe("");
    await expect.poll(at.prompts).toHaveLength(2);
    const [, prompt = ""] = at.prompts();
    expect(prompt).toMatch(/^You are the first mate of the group "Study"[\s\S]*\[fm-op\] summary\n[\s\S]*We release only on Thursdays\.[\s\S]*project_scopes[\s\S]*\[fm-op\] news\n\nQUIZ-1 is ready\.[\s\S]*Is it in\?$/);
    expect(at.mateTab()).not.toBe(at.old);
    await expect.poll(() => at.fake.agentTabs.some(({ tabId }) => tabId === at.old)).toBe(false);

    // The crew's reports reach the new one, once.
    at.fake.updateAgentTab(at.mateTab(), { sessionId: "m-2", state: "idle" }, "first");
    await expect.poll(() => at.crew.mates.agentOf(GROUP)?.sessionId).toBe("m-2");
    at.crew.mates.news(GROUP, "QUIZ-2 is ready.", { wakes: true });
    await expect.poll(at.sent, { timeout: 5000 }).toHaveLength(2);
    expect(at.fake.sentAgentTexts.at(-1)?.tabId).toBe(at.mateTab());
    expect(at.sent()[1]).toContain("QUIZ-2 is ready.");
    expect(at.sent()[1]).not.toMatch(/fm-op\] summary|QUIZ-1 is ready/);

    // And the old one stays to read.
    await expect.poll(() => at.crew.mates.past(GROUP)).toHaveLength(1);
    const [past] = at.crew.mates.past(GROUP);
    expect(past).toMatchObject({ about: "We release only on Thursdays.", startedAt: Date.UTC(2026, 11, 20, 9), endedAt: Date.UTC(2026, 11, 20, 9, 1) });
    const text = readFileSync(join(at.workspace, past?.path ?? ""), "utf8");
    expect(text).toMatch(/\*\*You\*\* · 2026-12-20 [\d:]+\n\nWe release only on Thursdays\.\n\n\*\*First mate\*\* [^\n]+\n\nNoted: Thursdays\./);
    expect(text).toContain(SUMMARY);
    expect(text).not.toMatch(/project_scopes|Hm\./);
  });

  it("asks an agent that is not Claude Code in words, and waits for its file and the end of its turn", async () => {
    const at = await idleMate({ sessions: { "m-1": { provider: "codex", transcript: "/nowhere" } } });
    await at.crew.mates.startFresh(GROUP);
    await expect.poll(at.sent).toHaveLength(1);
    expect(at.sent()[0]).toContain(at.summaryFile);
    expect(at.sent()[0]).toContain(FIRSTMATE_SUMMARY_INSTRUCTIONS);
    at.fake.updateAgentTab(at.old, { state: "working" });
    writeFileSync(at.summaryFile, SUMMARY);
    await quiet();
    expect(at.prompts()).toHaveLength(1);
    at.idle();
    await expect.poll(at.prompts).toHaveLength(2);
    expect(at.prompts()[1]).toContain("We release only on Thursdays.");
  });

  it("asks in words when a fold gives no summary, then leaves the conversation as it was and gives it what waited", async () => {
    const at = await idleMate({ sessions: claudes(), restMs: 150 });
    await at.crew.mates.startFresh(GROUP);
    await expect.poll(at.sent).toHaveLength(2);
    await at.crew.mates.send(GROUP, "Still there?");
    await expect.poll(at.sent).toHaveLength(3);
    expect(at.sent()[2]).toMatch(/Still there\?$/);
    expect(at.fake.sentAgentTexts.at(-1)?.tabId).toBe(at.old);
    expect(at.prompts()).toHaveLength(1);
    expect(await at.doing()).toMatch(/^idle/);
  });

  it("keeps the conversation when no new session can be opened, and says so", async () => {
    const at = await idleMate({ sessions: claudes() });
    await at.crew.mates.startFresh(GROUP);
    await expect.poll(at.sent).toHaveLength(1);
    vi.spyOn(at.host.agentTabs, "launch").mockRejectedValueOnce(new HostError("io-error", "No room."));
    await at.fold("done", SUMMARY);
    await expect.poll(at.doing).toContain("did not start fresh: Pomade did not open its session: No room.");
    expect(at.crew.mates.agentOf(GROUP)?.tabId).toBe(at.old);
    await at.crew.mates.send(GROUP, "Go on.");
    await expect.poll(at.sent).toHaveLength(2);
    expect(await at.doing()).toBe("idle");
  });

  it("opens an ended session again to have its summary", async () => {
    const at = await idleMate({ sessions: claudes() });
    at.fake.closeAgentTab(at.old);
    await at.crew.mates.startFresh(GROUP);
    await expect.poll(at.sent).toEqual(["/compact"]);
    expect(at.fake.openedAgentTabs[1]).toMatchObject({ groupId: GROUP, sessionId: "m-1" });
  });

  it("goes on after a restart of Crew, and after one of Pomade once the Owner has acted", async () => {
    const at = await idleMate({ sessions: claudes() });
    await at.crew.mates.startFresh(GROUP);
    await expect.poll(at.sent).toHaveLength(1);
    await at.crew.mates.send(GROUP, "Keep this.");
    at.crew.stop();
    let crew = await at.open("run-1");
    await quiet();
    expect(at.sent()).toHaveLength(1);
    crew.stop();
    crew = await at.open("run-2");
    await quiet();
    expect(at.sent()).toHaveLength(1);
    expect((await crew.mates.read(GROUP)).doing).toContain("starts fresh with your next message");
    crew.ownerActed(GROUP);
    await expect.poll(at.sent).toEqual(["/compact", "/compact"]);
    await at.fold("done", SUMMARY);
    await expect.poll(at.prompts).toHaveLength(2);
    expect(at.prompts()[1]).toMatch(/Keep this\.$/);
  });

  it("gives the new conversation its summary again when Pomade did not hand the first text over", async () => {
    const at = await idleMate({ sessions: claudes() });
    await at.crew.mates.startFresh(GROUP);
    await expect.poll(at.sent).toHaveLength(1);
    await at.fold("done", SUMMARY);
    await expect.poll(() => at.crew.mates.agentOf(GROUP)?.tabId).not.toBe(at.old);
    at.crew.mates.promptDropped(at.mateTab());
    await at.crew.mates.send(GROUP, "Hello");
    await expect.poll(at.sent).toHaveLength(2);
    expect(at.sent()[1]).toMatch(/^You are the first mate[\s\S]*\[fm-op\] summary[\s\S]*Hello$/);
  });

  it("names a file for a summary too long for one text", async () => {
    const at = await idleMate({ sessions: claudes() });
    await at.crew.mates.startFresh(GROUP);
    await expect.poll(at.sent).toHaveLength(1);
    await at.fold("done", `${"An ask of theirs. ".repeat(1100)}BLUE HERON`);
    await expect.poll(at.prompts).toHaveLength(2);
    const file = /\[fm-op\] summary\nThis part is too long to send\. Read it whole before you go on: (.+)/.exec(at.prompts()[1] ?? "")?.[1] ?? "";
    expect(readFileSync(file, "utf8")).toContain("BLUE HERON");
  });

  it("refuses with no conversation yet", async () => {
    const at = await mateWorld();
    expect(await at.crew.mates.startFresh(GROUP)).toMatchObject({ status: "refused" });
    expect(await at.crew.mates.startFresh("g-gone")).toMatchObject({ status: "refused" });
    expect(at.fake.openedAgentTabs).toEqual([]);
  });
});

describe("a fold of the first mate's conversation", () => {
  it("has the summary's instructions before, GROUP.md as it is now after, and all facts with the next turn", async () => {
    const at = await idleMate({ sessions: claudes() });
    expect(await at.fold("before")).toBe(FIRSTMATE_SUMMARY_INSTRUCTIONS);
    writeFileSync(join(at.workspace, FOLDER, "GROUP.md"), "# Study\n\nPrices are whole cents.\n");
    const after = await at.fold("after");
    expect(after).toContain("Prices are whole cents.");
    expect(after).toMatch(/read your instructions whole/);
    await at.fold("done", SUMMARY);
    await at.crew.mates.send(GROUP, "Go on.");
    await expect.poll(at.sent).toHaveLength(1);
    expect(at.sent()[0]).toMatch(/project_scopes[\s\S]*Go on\.$/);
    expect(at.sent()[0]).not.toContain("[fm-op] summary");
    expect(at.prompts()).toHaveLength(1);
  });

  it("gives nothing to a session that is not the group's first mate", async () => {
    const at = await idleMate({ sessions: claudes() });
    for (const moment of ["before", "after", "done"] as const) expect(await at.fold(moment, SUMMARY, { tabId: "tab-1", projectId: "quizlab" })).toBe("");
  });

  it("keeps a conversation the Owner cleared", async () => {
    const at = await idleMate({ sessions: claudes() });
    at.fake.updateAgentTab(at.old, { sessionId: "m-2" }, "clear");
    await expect.poll(() => at.crew.mates.past(GROUP)).toHaveLength(1);
    expect(at.fake.agentTabs.some(({ tabId }) => tabId === at.old)).toBe(true);
  });

  it("puts the hooks into the group's own folder and nowhere else", async () => {
    const at = await idleMate({ sessions: claudes() });
    expect(existsSync(join(at.workspace, FOLDER, ".claude/settings.json"))).toBe(true);
    expect(existsSync(join(at.workspace, ".claude"))).toBe(false);
  });
});
