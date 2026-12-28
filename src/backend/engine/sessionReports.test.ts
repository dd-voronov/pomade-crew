import { mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { checkAppPageOf, type JsonValue, parseManifest, type ProviderSession, REPORT_SESSIONS_MAX } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";
import { expect, it, onTestFinished } from "vitest";

import type { EngineSessions, EngineTaskRecord } from "../../engine/contract.ts";
import { quiet } from "../mates/mates.fixture.ts";
import { standInReports } from "../provider/agents.fixture.ts";
import { AGENTS_READY } from "../provider/ready.ts";
import { FEE, fakeEngine, PLAN } from "./engineCards.fixture.ts";
import { ENDED_NEWS, PROGRAMS_NEWS, STARTED_NEWS } from "./engines.ts";
import { NO_SESSIONS } from "./sessions.fixture.ts";
import { sessionReports } from "./sessionReports.ts";

type Listed = ReturnType<EngineSessions["all"]>;

/** The group Shop with a running Group Leader that had a conversation before, a crewmate at work and one whose task is closed. */
function world() {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "crew-reports-")));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  symlinkSync(folder, `${folder}-link`);
  onTestFinished(() => rmSync(`${folder}-link`));
  const agents = standInReports();
  const fake = fakeEngine();
  const said: string[] = [];
  const pids: Record<string, number[]> = { "mate-now": [100], "crew-now": [200] };
  let all: Listed = [{ id: "mate-now", lane: "firstmate" }, { id: "mate-old", lane: "firstmate", past: true }, { id: "crew-old", lane: "9f2c1a7b" }, { id: "crew-now", lane: "9f2c1a7b" }, { id: "crew-done", lane: "aaaaaaaa" }];
  fake.tasks["aaaaaaaa"] = { key: "SHOP-1", title: "", project: "r-elsewhere", closed: true, works: false };
  let changed: ((change: { tasks: string[]; removed: string[]; all: boolean }) => void) | undefined;
  fake.running.pidsOf = (session) => pids[session] ?? [];
  fake.running.engine.sessions = { ...NO_SESSIONS, all: () => all };
  fake.running.engine.records = {
    ...fake.running.engine.records,
    task: () => ({ worktreeDir: `${folder}-link` }) as EngineTaskRecord,
    onChange: (hear) => {
      changed = hear;
      return () => (changed = undefined);
    },
  };
  let ready: (() => void) | undefined;
  const host = {
    apps: { call: (_app: string, method: string, params: JsonValue) => Promise.resolve().then(() => agents.api[method]?.(params, { from: "pomade-crew" })) },
    events: { subscribe: (event: string, hear: () => void) => Promise.resolve(void (event === AGENTS_READY && (ready = hear))) },
  } as unknown as HostClient;
  const reports = sessionReports({ running: () => [fake.running], say: (words) => said.push(words), pace: { settleMs: 5, retryMs: [20] } });
  onTestFinished(() => reports.stop());
  return {
    folder,
    agents,
    fake,
    said,
    pids,
    host,
    reports,
    list: (next: Listed) => (all = next),
    change: (id: string) => changed?.({ tasks: [id], removed: [], all: false }),
    ready: () => ready?.(),
    heard: (channel: string) => reports.heard("g-shop", channel, undefined),
    session: (id: string): ProviderSession | undefined => agents.sessions.get(id),
  };
}

const MANIFEST = parseManifest(JSON.parse(readFileSync(new URL("../../../app/manifest.json", import.meta.url), "utf8")));

it("reports every session of the crew, running, closed and past, each with a page that opens it", async () => {
  const at = world();
  await at.reports.connected(at.host);
  at.heard(STARTED_NEWS);
  await expect.poll(() => [...at.agents.sessions.keys()].sort()).toEqual(["crew-done", "crew-now", "crew-old", "mate-now", "mate-old"]);
  expect(at.agents.refused).toEqual([]);
  if (!MANIFEST.ok) throw new Error("the manifest is not read");
  for (const { page } of at.agents.sessions.values()) expect(checkAppPageOf(page, MANIFEST.manifest)).toMatchObject({ ok: true });

  const mate = { member: "first-mate:g-shop", place: { group: "g-shop" }, page: { screen: { screen: "first-mate", key: "g-shop" } } };
  expect(at.session("mate-now")).toMatchObject({ ...mate, live: { state: "idle", pids: [100] } });
  expect(at.session("mate-now")?.live).not.toHaveProperty("cwd");
  expect(at.session("mate-old")).toMatchObject(mate);
  expect(at.session("crew-now")).toMatchObject({
    member: "crewmate:9f2c1a7b",
    task: { id: "9f2c1a7b", label: "SHOP-9", title: "Shipping", closed: false },
    place: { project: "p-shop" },
    page: { tab: { key: "session-of:crew-now", kind: "session", route: "session-of/crew-now", projectId: "p-shop" } },
    live: { state: "idle", cwd: at.folder, pids: [200] },
  });
  // One whose project Pomade does not know is the group's, and still opens.
  expect(at.session("crew-done")).toMatchObject({ task: { closed: true }, place: { group: "g-shop" }, page: { tab: { route: "session-of/crew-done" } } });
  for (const id of ["mate-old", "crew-old", "crew-done"]) expect(at.session(id)).not.toHaveProperty("live");
  expect(at.agents.agents.at(-1)).toMatchObject({ id: "crew", folder: "Crew-agent" });
});

it("tells what a session does now, and when it ended", async () => {
  const at = world();
  await at.reports.connected(at.host);
  at.heard(STARTED_NEWS);
  await expect.poll(() => at.session("crew-now")?.live?.state).toBe("idle");
  const task = at.fake.tasks["9f2c1a7b"];
  if (!task) throw new Error("no task");
  at.fake.tasks["9f2c1a7b"] = { ...task, works: true };
  at.change("9f2c1a7b");
  await expect.poll(() => at.session("crew-now")?.live?.state).toBe("working");
  at.fake.tasks["9f2c1a7b"] = task;
  at.change("9f2c1a7b");
  at.fake.open = [FEE, PLAN];
  at.heard("inf:cards");
  await expect.poll(() => at.session("crew-now")?.live?.state).toBe("needs-you");
  // A card that only tells asks nobody.
  expect(at.session("mate-now")?.live?.state).toBe("idle");
  delete at.pids["crew-now"];
  at.heard(PROGRAMS_NEWS);
  await expect.poll(() => at.session("crew-now")?.live).toBeUndefined();
  at.heard(ENDED_NEWS);
  await expect.poll(() => at.session("mate-now")?.live).toBeUndefined();
  expect(at.session("mate-now")?.page).toBeDefined();
});

it("sends nothing twice, only what changed, and all of it to an Agents app that started anew", async () => {
  const at = world();
  await at.reports.connected(at.host);
  at.heard(STARTED_NEWS);
  await expect.poll(() => at.agents.sessions.size).toBe(5);
  const calls = at.agents.calls.length;
  for (const news of [PROGRAMS_NEWS, "inf:cards", "inf:tasks"]) at.heard(news);
  at.reports.look();
  at.change("9f2c1a7b");
  await quiet(60);
  expect(at.agents.calls).toHaveLength(calls);
  at.pids["crew-now"] = [201];
  at.heard(PROGRAMS_NEWS);
  await expect.poll(() => at.agents.calls.slice(calls).map((call) => call.map(({ id }) => id))).toEqual([["crew-now"]]);
  at.agents.sessions.clear();
  at.ready();
  await expect.poll(() => at.agents.sessions.size).toBe(5);
});

it("reports later what an Agents app that was away, or Pomade, did not take", async () => {
  const at = world();
  at.heard(STARTED_NEWS);
  await quiet(30);
  at.agents.down = "app-absent";
  await at.reports.connected(at.host);
  await expect.poll(() => at.said.length).toBe(1);
  expect(at.agents.sessions.size).toBe(0);
  at.agents.down = undefined;
  at.ready();
  await expect.poll(() => at.agents.sessions.size).toBe(5);
  await at.reports.connected(undefined);
  delete at.pids["crew-now"];
  at.heard(PROGRAMS_NEWS);
  await quiet(30);
  expect(at.session("crew-now")?.live).toBeDefined();
  await at.reports.connected(at.host);
  await expect.poll(() => at.session("crew-now")?.live).toBeUndefined();
});

it("keeps to the kit's limit of sessions in one call", async () => {
  const at = world();
  at.list(Array.from({ length: REPORT_SESSIONS_MAX * 2 + 1 }, (_, count) => ({ id: `s-${count}`, lane: "9f2c1a7b" })));
  await at.reports.connected(at.host);
  at.heard(STARTED_NEWS);
  await expect.poll(() => at.agents.calls.map((call) => call.length)).toEqual([REPORT_SESSIONS_MAX, REPORT_SESSIONS_MAX, 1]);
});
