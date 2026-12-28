import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { cardPaths } from "pomade-kit/cards";
import { describe, expect, it } from "vitest";

import { FIRSTMATE_SUMMARY_INSTRUCTIONS } from "../../process/ported/core/prompts/firstmateSummary.ts";
import { taskRecord } from "../../tasks/record.fixture.ts";
import { savedCard } from "../cards.fixture.ts";
import { putTask, tempFolder } from "../tasks.fixture.ts";
import { AT, GATHER_MS, GROUP, mateWorld, quiet } from "./mates.fixture.ts";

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

/** A Group Leader that is idle after its first turn. */
async function idleMate(options: Parameters<typeof mateWorld>[0]) {
  const at = await mateWorld(options);
  await at.begin("We release only on Thursdays.");
  const old = at.mateTab();
  at.idle();
  const caller = { tabId: old, projectId: "__workspace__" };
  return Object.assign(at, {
    old,
    /** What its agent's hook tells Crew. */
    fold: async (moment: "before" | "after" | "done", from = caller) => at.crew.mates.fold(from, await at.host.agentTabs.list(), moment),
  });
}

describe("Start fresh", () => {
  it("ends the conversation at once, and the next message begins another that has nothing of it", async () => {
    const summed: string[] = [];
    const at = await idleMate({
      sessions: claudes(),
      summarize: (file) => {
        summed.push(file);
        return Promise.resolve({ ok: true, summary: { text: SUMMARY, costUsd: 0.25 } });
      },
    });
    expect(await at.crew.mates.startFresh(GROUP)).toEqual({ status: "done" });
    expect(await at.crew.mates.read(GROUP)).toEqual({ doing: "starts with your first message", exchange: [] });
    await expect.poll(() => at.fake.agentTabs.some(({ tabId }) => tabId === at.old)).toBe(false);

    // Put away with its summary, by a run that is neither Group Leader's.
    await expect.poll(() => summed).toHaveLength(1);
    const [past] = at.crew.mates.past(GROUP);
    expect(past).toMatchObject({ about: "We release only on Thursdays.", startedAt: Date.UTC(2026, 11, 20, 9), endedAt: Date.UTC(2026, 11, 20, 9, 1) });
    const text = (): string => readFileSync(join(at.workspace, past?.path ?? ""), "utf8");
    await expect.poll(text).toContain(SUMMARY);
    expect(text()).toMatch(/summary_cost_usd: 0\.25[\s\S]*\*\*You\*\* · 2026-12-20 [^\n]+\n\nWe release only on Thursdays\.\n\n\*\*Group Leader\*\* [^\n]+\n\nNoted: Thursdays\./);
    expect(text()).not.toMatch(/project_scopes|Hm\./);

    // News alone begins nothing.
    at.crew.mates.news(GROUP, "QUIZ-1 is ready.", { wakes: true });
    await quiet(GATHER_MS + 200);
    expect(at.prompts()).toHaveLength(1);
    expect(at.sent()).toEqual([]);
    at.later(1000);
    await at.crew.mates.send(GROUP, "Is it in?");
    await expect.poll(at.prompts).toHaveLength(2);
    const [, prompt = ""] = at.prompts();
    expect(prompt).toMatch(/^You are the first mate of the group "Study"[\s\S]*project_scopes[\s\S]*\[fm-op\] news\n\nQUIZ-1 is ready\.[\s\S]*Is it in\?$/);
    expect(prompt).not.toMatch(/Thursdays|summary|rulings/i);
    expect(at.mateTab()).not.toBe(at.old);
    at.fake.updateAgentTab(at.mateTab(), { sessionId: "m-2", state: "idle" }, "first");
    await expect.poll(() => at.crew.mates.agentOf(GROUP)?.sessionId).toBe("m-2");
    expect((await at.crew.mates.read(GROUP)).exchange.map(({ text }) => text)).toEqual(["Is it in?"]);
  });

  it("tells the next one nothing that was over before, and what the Owner did on a task still open", async () => {
    const at = await idleMate({ sessions: claudes() });
    const past = at.crew;
    const put = (id: string, seq: number, status: "active" | "done", title: string, said: string): void => {
      const folder = putTask(at, taskRecord({ id, key: `QUIZ-${seq}`, seq, title, status, startedBy: { tabId: at.old }, ...(status === "done" ? { closedAt: AT } : {}) }));
      at.files.addEvent(folder, { at: AT, kind: "message", text: said });
      const saved = savedCard(id, { title, actions: [{ id: "yes", label: `Take it: ${title}`, default: true }, { id: "no", label: "No" }] });
      past.cards.files.put({ ...saved, card: { ...saved.card, taskId: id } });
      const place = { owner: saved.owner, cardId: saved.card.id };
      expect(past.cards.files.answer(place, { button: "yes", revision: 1, at: AT })).toMatchObject({ ok: true });
      past.cards.index.follow(cardPaths(place).card);
    };
    put("0000000a", 1, "done", "Name the Kingfisher round", "Kingfisher, please.");
    put("0000000b", 2, "active", "Steady the meter", "By two points.");
    past.mates.news(GROUP, "QUIZ-1 was merged: Kingfisher.", { wakes: false });
    at.later(1000);
    await at.crew.mates.startFresh(GROUP);
    at.later(1000);
    await at.crew.mates.send(GROUP, "Good morning.");
    await expect.poll(at.prompts).toHaveLength(2);
    const [, prompt = ""] = at.prompts();
    expect(prompt).toMatch(/told the crewmate of QUIZ-2: [^\n]*By two points\.[^\n]*Take it: Steady the meter/);
    expect(prompt).not.toMatch(/Kingfisher|QUIZ-1/);
  });

  it("refuses in the middle of a turn, and with no conversation yet", async () => {
    const at = await mateWorld();
    expect(await at.crew.mates.startFresh(GROUP)).toMatchObject({ status: "refused" });
    expect(await at.crew.mates.startFresh("g-gone")).toMatchObject({ status: "refused" });
    expect(at.fake.openedAgentTabs).toEqual([]);
    await at.begin();
    for (const state of ["working", "needs-you"] as const) {
      at.fake.updateAgentTab(at.mateTab(), { state });
      expect(await at.crew.mates.startFresh(GROUP)).toEqual({ status: "refused", reason: "The Group Leader is in the middle of a turn. Try again when it is done." });
    }
    expect(at.crew.mates.agentOf(GROUP)?.sessionId).toBe("m-1");
  });

  it("puts away one whose tab is closed already", async () => {
    const at = await idleMate({ sessions: claudes() });
    at.fake.closeAgentTab(at.old);
    expect(await at.crew.mates.startFresh(GROUP)).toEqual({ status: "done" });
    await expect.poll(() => at.crew.mates.past(GROUP)).toHaveLength(1);
    expect(at.fake.openedAgentTabs).toHaveLength(1);
  });

  it("keeps the tab while its input box holds words, and closes it once it is free", async () => {
    const at = await idleMate({ sessions: claudes() });
    at.fake.setAgentDraft(at.old, true);
    await at.crew.mates.startFresh(GROUP);
    await expect.poll(() => at.crew.mates.past(GROUP)).toHaveLength(1);
    expect(at.fake.agentTabs.some(({ tabId }) => tabId === at.old)).toBe(true);
    at.fake.setAgentDraft(at.old, false);
    at.fake.updateAgentTab(at.old, { state: "working" });
    at.idle();
    await expect.poll(() => at.fake.agentTabs.some(({ tabId }) => tabId === at.old)).toBe(false);
  });

  it("is made again at the next start when Crew stopped right after the conversation was put on the shelf", async () => {
    const at = await idleMate({ sessions: claudes() });
    const file = join(at.state, "first-mates", `${GROUP}.json`);
    const before = readFileSync(file, "utf8");
    await at.crew.mates.startFresh(GROUP);
    at.crew.stop();
    writeFileSync(file, before);
    const crew = await at.open("run-1");
    expect(crew.mates.agentOf(GROUP)).toBeUndefined();
    await expect.poll(() => crew.mates.past(GROUP)).toHaveLength(1);
    await crew.mates.send(GROUP, "Hello");
    await expect.poll(at.prompts).toHaveLength(2);
  });
});

describe("a fold of the Group Leader's conversation", () => {
  it("has the summary's instructions before, GROUP.md as it is now after, and all facts with the next turn", async () => {
    const at = await idleMate({ sessions: claudes() });
    expect(await at.fold("before")).toBe(FIRSTMATE_SUMMARY_INSTRUCTIONS);
    writeFileSync(join(at.workspace, FOLDER, "GROUP.md"), "# Study\n\nPrices are whole cents.\n");
    const after = await at.fold("after");
    expect(after).toContain("Prices are whole cents.");
    expect(after).toMatch(/read your instructions whole/);
    await at.fold("done");
    await at.crew.mates.send(GROUP, "Go on.");
    await expect.poll(at.sent).toHaveLength(1);
    expect(at.sent()[0]).toMatch(/project_scopes[\s\S]*Go on\.$/);
    expect(at.prompts()).toHaveLength(1);
  });

  it("gives nothing to a session that is not the group's leader", async () => {
    const at = await idleMate({ sessions: claudes() });
    for (const moment of ["before", "after", "done"] as const) expect(await at.fold(moment, { tabId: "tab-1", projectId: "quizlab" })).toBe("");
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
