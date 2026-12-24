import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { AgentTabInfo } from "pomade-kit/protocol";
import { HostError } from "pomade-kit/sdk";
import { expect, it, onTestFinished, vi } from "vitest";

import { tempFolder } from "../tasks.fixture.ts";
import { conversations } from "./conversations.ts";
import { shelf, SHELF_FILE, type ShelfHost, type ShelfOptions } from "./shelf.ts";
import type { SummaryRun } from "./summaryRun.ts";

const GROUP = "g-quiz";
const DONE: SummaryRun = { ok: true, summary: { text: "We release on Thursdays.", costUsd: 0.1 } };
const AT = Date.UTC(2026, 11, 24);

/** A Crew with one own session's transcript, and Pomade with one tab. */
function world(over: Partial<ShelfOptions> = {}) {
  const root = tempFolder();
  const projects = join(root, "ws/Agents/Crew-agent/projects/-ws");
  mkdirSync(projects, { recursive: true });
  const state = join(root, "state");
  mkdirSync(state);
  writeFileSync(join(projects, "s-1.jsonl"), `${JSON.stringify({ type: "user", timestamp: "2026-12-20T09:00:00.000Z", message: { role: "user", content: "\u2063FIRSTMATE_OP: v1 context: Facts.\n\n\u2063FIRSTMATE_OP: v1 wake crewmate-report: [fm-op] QUIZ-1 is ready.\n\n\u2063FIRSTMATE_OP: v1 user captain: [user]\nPlan the shelf" } })}\n`);
  let clock = AT;
  const did: string[] = [];
  const tab: { state: AgentTabInfo["state"]; draft: boolean; open: boolean } = { state: "idle", draft: false, open: false };
  const host = {
    apps: { call: () => Promise.reject(new HostError("not-found", "no such session")) },
    agentTabs: {
      list: () => Promise.resolve(tab.open ? [{ tabId: "t-1", sessionId: "s-1", state: tab.state } as AgentTabInfo] : []),
      interrupt: () => {
        did.push("interrupt");
        tab.state = "idle";
        return Promise.resolve({ interrupted: true as const });
      },
      close: () => {
        did.push("close");
        if (tab.draft) return Promise.resolve({ closed: false as const, reason: "draft" as const });
        tab.open = false;
        return Promise.resolve({ closed: true as const });
      },
    },
  } as unknown as ShelfHost;
  const said: string[] = [];
  const summarize = vi.fn<NonNullable<ShelfOptions["summarize"]>>(() => Promise.resolve(DONE));
  const open = () => {
    const made = shelf({ state, workspace: join(root, "ws"), host: () => host, nameOf: () => Promise.resolve("Study"), summarize, changed: () => {}, say: (words) => said.push(words), now: () => clock, retryMs: 20, againMs: 1000, servedMs: 5000, ...over });
    onTestFinished(made.stop);
    return made;
  };
  const past = conversations(join(root, "ws"));
  return {
    state, did, tab, said, summarize, open, past,
    text: () => past.list(GROUP, undefined).map(({ path }) => readFileSync(join(root, "ws", path), "utf8"))[0] ?? "",
    on: () => (JSON.parse(readFileSync(join(state, SHELF_FILE), "utf8")) as { sessionId: string; tries?: number }[]),
    later: (ms: number) => (clock += ms),
  };
}
const ENDED = { groupId: GROUP, sessionId: "s-1", tabId: "t-1", at: AT };

it("ends the turn, closes the tab, writes the conversation down and then has it summed up, once", async () => {
  const at = world();
  Object.assign(at.tab, { open: true, state: "working" });
  at.summarize.mockImplementation(() => {
    at.did.push(`sum ${at.text().includes("Plan the shelf") ? "what is written down" : "nothing"}`);
    return Promise.resolve(DONE);
  });
  const one = at.open();
  one.put([ENDED, ENDED]);
  one.put([ENDED]);
  one.go();
  expect(at.did).toEqual([]);
  one.ready();
  await expect.poll(at.on).toEqual([]);
  expect(at.did).toEqual(["interrupt", "close", "sum what is written down"]);
  expect(at.text()).toMatch(/summary_cost_usd: 0\.1\n---[\s\S]*\*\*Crew\*\*[^\n]*\n\nQUIZ-1 is ready\.[\s\S]*\*\*You\*\*[^\n]*\n\nPlan the shelf[\s\S]*We release on Thursdays\.\n$/);
  expect(at.text()).not.toContain("Facts.");
  expect(at.said.join()).toContain("for $0.1000");
  // A second end of the same one, as after a stop in between, costs no second run and keeps the summary.
  one.put([ENDED]);
  one.go();
  await expect.poll(at.on).toEqual([]);
  expect(at.summarize).toHaveBeenCalledTimes(1);
  expect(at.text()).toContain("We release on Thursdays.");
});

it("has it to read at once while words in the input box keep its tab, and sums it up only after that", async () => {
  const at = world();
  Object.assign(at.tab, { open: true, draft: true });
  const one = at.open();
  one.put([ENDED]);
  one.ready();
  await expect.poll(at.text).toContain("Plan the shelf");
  await expect.poll(() => at.did.length).toBeGreaterThan(2);
  expect(at.summarize).not.toHaveBeenCalled();
  at.tab.draft = false;
  await expect.poll(at.on).toEqual([]);
  expect(at.summarize).toHaveBeenCalledTimes(1);
});

it("tries three times, and leaves the conversation without a summary", async () => {
  const at = world();
  at.summarize.mockResolvedValue({ ok: false, later: false, reason: "Claude Code gave no summary" });
  const one = at.open();
  one.put([ENDED]);
  one.ready();
  for (const tries of [1, 2, 3]) {
    await expect.poll(() => at.summarize.mock.calls.length).toBe(tries);
    await expect.poll(() => at.on()[0]?.tries).toBe(tries);
    one.go();
    await new Promise((done) => setTimeout(done, 40));
    expect(at.summarize).toHaveBeenCalledTimes(tries);
    at.later(1000);
    one.go();
  }
  await expect.poll(at.on).toEqual([]);
  expect(at.summarize).toHaveBeenCalledTimes(3);
  expect(at.text()).toContain("Plan the shelf");
  expect(at.said.join()).toContain("stays without a summary");
});

it("leaves a conversation no run can sum up without one after the first", async () => {
  const at = world();
  at.summarize.mockResolvedValue({ ok: false, later: false, never: true, reason: "Claude Code said: Not enough messages to compact." });
  const one = at.open();
  one.put([ENDED]);
  one.ready();
  await expect.poll(() => at.summarize.mock.calls.length).toBe(1);
  await expect.poll(at.on).toEqual([]);
  expect(at.text()).toContain("Plan the shelf");
  expect(at.said.join()).toContain("stays without a summary: Claude Code said: Not enough messages to compact.");
});

it("asks a signed-out or used-up account again later for a week, which costs no try", async () => {
  const at = world();
  at.summarize.mockResolvedValue({ ok: false, later: true, reason: "Not logged in" });
  const one = at.open();
  one.put([ENDED]);
  one.ready();
  for (let runs = 1; runs <= 5; runs += 1) {
    await expect.poll(() => at.summarize.mock.calls.length).toBe(runs);
    await expect.poll(() => at.on()[0]?.tries).toBe(0);
    at.later(5000);
    one.go();
  }
  await expect.poll(() => at.summarize.mock.calls.length).toBe(6);
  at.later(8 * 24 * 60 * 60_000);
  one.go();
  await expect.poll(at.on).toEqual([]);
  expect(at.summarize).toHaveBeenCalledTimes(6);
});

it("goes on after a stop in the middle of a run, which is no try, and after a kill, which is one", async () => {
  const at = world();
  let signal: AbortSignal | undefined;
  at.summarize.mockImplementation((_file, given) => {
    signal = given;
    return new Promise(() => {});
  });
  const one = at.open();
  one.put([ENDED]);
  one.ready();
  await expect.poll(() => at.on()[0]?.tries).toBe(1);
  one.stop();
  expect(signal?.aborted).toBe(true);
  expect(at.on()[0]?.tries ?? 0).toBe(0);
  const two = at.open();
  two.ready();
  await expect.poll(() => at.on()[0]?.tries).toBe(1);
  // As it is on the disk when Crew is killed now.
  const file = readFileSync(join(at.state, SHELF_FILE), "utf8");
  two.stop();
  writeFileSync(join(at.state, SHELF_FILE), file);
  at.summarize.mockResolvedValue(DONE);
  at.later(1000);
  at.open().ready();
  await expect.poll(at.on).toEqual([]);
  expect(at.text()).toContain("We release on Thursdays.");
});

it("keeps nothing of a conversation in which nobody said anything", async () => {
  const left = vi.fn();
  const at = world({ left });
  const one = at.open();
  one.put([{ groupId: GROUP, sessionId: "s-none", at: AT }, { groupId: GROUP, tabId: "t-gone", at: AT }]);
  one.ready();
  await expect.poll(at.on).toEqual([]);
  expect(left).toHaveBeenCalledExactlyOnceWith(GROUP, "s-none");
  expect(at.past.list(GROUP, undefined)).toEqual([]);
  expect(readdirSync(at.state)).toEqual([SHELF_FILE]);
});
