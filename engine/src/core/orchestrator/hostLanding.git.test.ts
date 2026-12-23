/**
 * Local work a host lands itself, as one commit (`HostCapabilities.landing`):
 * the branch's commits are never in the main line's history, so every
 * question of what merged has to hold without them, a crash on the way ends
 * landed once or not landed, and the task ends as after the core's own merge.
 *
 * Real git, the real workspace, task record and settle owners. The host is a
 * stand-in that squashes with git and answers as Crew's does.
 */
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { freshDatabase } from "../../../tests/helpers/database";
import { service } from "../../../tests/helpers/workspaceServices";
import { CardStore } from "../storage/cardStore";
import { InboxStore } from "../storage/inboxStore";
import type { PendingSettleIntent } from "../storage/taskRecords";
import { seedTask } from "../tasks/seedTask";
import { TaskService } from "../tasks/taskService";
import { git } from "../workspace/git";
import type { HostLanded, HostLanding } from "../workspace/hostLanding";
import { keptRefFor, type TaskWorkspace, WorkspaceService } from "../workspace/workspaceService";
import { askEndingOf } from "./askEnding";
import { CardService } from "./cardService";
import type { SettleServiceHost } from "./settleHost";
import { createSettleOwners } from "./settleOwners";

vi.setConfig({ testTimeout: 20_000 });
vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

/** Squashes a branch onto main once, and remembers it as the host's own refs would. */
function squashingHost() {
  const known: HostLanded[] = [];
  const asked: Parameters<HostLanding["land"]>[0][] = [];
  const landing: HostLanding = {
    land: async (work) => {
      asked.push(work);
      const { repoDir, branch, head, title, message } = work;
      const before = known.find((each) => each.head === head);
      if (before) return { sha: before.sha, from: before.from };
      const from = await git(repoDir, ["rev-parse", "main"]);
      await git(repoDir, ["merge", "--squash", branch]);
      await git(repoDir, ["commit", "-m", message ?? title ?? branch]);
      const landed = { sha: await git(repoDir, ["rev-parse", "main"]), from };
      known.push({ head, ...landed });
      return landed;
    },
    landed: async () => known,
  };
  return { landing, asked, known };
}

async function commit(cwd: string, file: string, text: string): Promise<string> {
  writeFileSync(join(cwd, file), text);
  await git(cwd, ["add", "-A"]);
  await git(cwd, ["commit", "-m", `feat: ${file}`]);
  return git(cwd, ["rev-parse", "HEAD"]);
}

async function world(id: string) {
  const { paths } = await service();
  const host = squashingHost();
  const workspace = new WorkspaceService(paths, { pool: false, landing: host.landing });
  const task = await workspace.createTaskWorktree(id);
  const first = await commit(task.cwd, "timer.txt", "tick\n");
  const head = await commit(task.cwd, "sound.txt", "tock\n");
  const main = () => git(task.repoDir, ["rev-parse", "main"]);
  const commits = async () =>
    Number(await git(task.repoDir, ["rev-list", "--count", `${from}..main`]));
  const from = await main();
  return { ...host, paths, workspace, task, first, head, from, main, commits };
}

describe("what merged, once a host landed it as one commit", () => {
  it("lands the branch as one commit and names it", async () => {
    const w = await world("hlnd1111");
    const result = await w.workspace.landTaskWork({
      ...w.task,
      title: "Add a timer",
      authored: { head: w.head, subject: "feat: add a timer", body: "It ticks." },
    });
    expect(result).toEqual({
      mode: "merge",
      into: "main",
      landed: { sha: await w.main(), from: w.from },
    });
    expect(await w.commits()).toBe(1);
    expect(w.asked).toEqual([
      {
        repoDir: w.task.repoDir,
        branch: w.task.branch,
        into: "main",
        head: w.head,
        title: "Add a timer",
        message: "feat: add a timer\n\nIt ticks.",
      },
    ]);
  });

  it("asks the last look before the host, and lands nothing it refuses", async () => {
    const w = await world("hlnd2222");
    await expect(w.workspace.landTaskWork(w.task, () => "it asks first now")).rejects.toThrow(
      "it asks first now",
    );
    expect(w.asked).toEqual([]);
    expect(await w.main()).toBe(w.from);
  });

  it("counts its commits as merged everywhere, and one after them as not", async () => {
    const w = await world("hlnd3333");
    const { workspace, task } = w;
    expect(await workspace.landedHead(task)).toBeUndefined();
    expect(await workspace.commitOnMain(task.repoDir, w.first)).toBe(false);
    expect((await workspace.taskWorkStatus(task)).unlandedCommits).toBe(2);

    await workspace.landTaskWork(task);
    expect(await workspace.landedHead(task)).toBe(w.head);
    for (const sha of [w.first, w.head])
      expect(await workspace.commitOnMain(task.repoDir, sha)).toBe(true);
    expect(await workspace.taskWorkStatus(task, { strict: true })).toEqual({
      dirty: false,
      unlandedCommits: 0,
    });
    expect(await workspace.keepUnlandedWork(task)).toBeNull();
    // Another task's copy started from main holds the work, one from before does not.
    const next = await workspace.createTaskWorktree("hlnd3334");
    expect(await workspace.holdsWork(next.cwd, w.head, "HEAD")).toBe(true);
    expect(await workspace.holdsWork(task.repoDir, w.head, w.from)).toBe(false);

    const later = await commit(task.cwd, "later.txt", "later\n");
    expect(await workspace.landedHead(task)).toBeUndefined();
    expect(await workspace.commitOnMain(task.repoDir, later)).toBe(false);
    expect((await workspace.taskWorkStatus(task)).unlandedCommits).toBe(1);
  });

  it("removes a landed copy and saves nothing of it", async () => {
    const w = await world("hlnd4444");
    await w.workspace.landTaskWork(w.task);
    expect(await w.workspace.retireTaskWorktree(w.task)).toMatchObject({ outcome: "removed" });
    expect(existsSync(w.task.cwd)).toBe(false);
    expect(await w.workspace.branchHead(w.task.repoDir, w.task.branch)).toBeNull();
    expect(await w.workspace.branchHead(w.task.repoDir, keptRefFor("hlnd4444"))).toBeNull();
    // A commit of it named later is still known to be in.
    expect(await w.workspace.commitOnMain(w.task.repoDir, w.head)).toBe(true);
  });

  it("goes on from the landed commit, so the next land brings only what is new", async () => {
    const w = await world("hlnd5555");
    const { landed } = await w.workspace.landTaskWork(w.task);
    writeFileSync(join(w.task.cwd, "timer.txt"), "an edit\n");
    expect(await w.workspace.goOnFrom(w.task, landed!.sha)).toBe(false);
    await git(w.task.cwd, ["checkout", "--", "timer.txt"]);
    expect(await w.workspace.goOnFrom(w.task, landed!.sha)).toBe(true);
    expect(await git(w.task.cwd, ["symbolic-ref", "--short", "HEAD"])).toBe(w.task.branch);
    expect(await git(w.task.cwd, ["rev-parse", "HEAD"])).toBe(landed!.sha);

    // The same line once more: over its own old commits this would conflict.
    await commit(w.task.cwd, "timer.txt", "tick tock\n");
    await w.workspace.landTaskWork(w.task);
    expect(await w.commits()).toBe(2);
    expect(await git(w.task.repoDir, ["show", "main:timer.txt"])).toBe("tick tock");
  });
});

/** The settle owners over one task record, as a start of the app makes them; more than one start may follow. */
async function crew(id: string, mergeAfter?: "continue") {
  const w = await world(id);
  const db = freshDatabase();
  cleanups.push(() => db.close());
  const tasks = new TaskService({ db, strict: true, now: () => 1000 });
  seedTask(tasks, {
    id,
    title: "Add a timer",
    status: "idle",
    repoDir: w.task.repoDir,
    worktreeDir: w.task.cwd,
    branch: w.task.branch,
    workspaceState: "present",
    shape: { kind: "fix", kind_source: "test", rigor_ask: "quick", delivery_ask: "local-only" },
  });
  const start = (
    options: { landing?: HostLanding; workspace?: WorkspaceService; asksFirst?: boolean } = {},
  ) => {
    const inbox = new InboxStore(db);
    const cards = new CardService({
      now: () => 1000,
      tasks,
      cardStore: new CardStore(db),
      syncCaptainGate: () => {},
      closeAnsweredTask: () => false,
      settleFacts: () => undefined,
      followupNotice: () => undefined,
      broadcastCrewCounts: () => {},
      broadcastEvent: () => {},
      broadcastCards: () => {},
      broadcastThread: () => {},
    });
    cleanups.push(() => cards.dispose());
    const restConversation = vi.fn(async () => true);
    const host = {
      now: () => 1000,
      tasks,
      inbox,
      cards,
      repos: { get: () => undefined, list: () => [] },
      askEnding: askEndingOf(tasks, cards),
      workspace:
        options.workspace ??
        new WorkspaceService(w.paths, { pool: false, landing: options.landing ?? w.landing }),
      runtimeState: () => undefined,
      stopRuntime: () => undefined,
      restConversation,
      hasRunningJobs: () => false,
      endLiveTask: () => {},
      isPersonalTask: () => false,
      deliverableOf: () => "change",
      taskDelivery: () => "local-only",
      taskAutonomy: () => options.asksFirst !== true,
      resolveTaskRef: () => tasks.get(id),
      notifyOp: vi.fn(),
      pokeInbox: () => {},
      sweepGates: async () => {},
      broadcastCrewCounts: () => {},
      broadcastEvent: () => {},
    } as unknown as SettleServiceHost;
    return { ...createSettleOwners(host), restConversation };
  };
  const press = (owners: ReturnType<typeof start>) =>
    owners.settle.reportCardSettle(id, "land", undefined, false, mergeAfter);
  const record = () => tasks.get(id)!;
  return { ...w, tasks, start, press, record };
}

const never = new Promise<never>(() => {});

describe("a task whose work the host lands", () => {
  it("closes as landed with its receipt, and its working copy goes", async () => {
    const c = await crew("hset1111");
    const owners = c.start();
    expect((await c.press(owners)).text).toBe('Merged "Add a timer" into main.');
    expect(owners.restConversation).toHaveBeenCalledOnce();
    expect(await c.commits()).toBe(1);
    expect(c.record()).toMatchObject({
      status: "done",
      closedReason: "landed",
      workspaceState: "removed",
      delivery: { landedMode: "merge", mergedSha: await c.main(), landedFrom: c.from },
    });
    expect(c.record().pendingSettle ?? null).toBeNull();
    expect(existsSync(c.task.cwd)).toBe(false);
    expect(await c.workspace.branchHead(c.task.repoDir, c.task.branch)).toBeNull();
  });

  it("goes on after a merge that leaves it open, from the landed commit", async () => {
    const c = await crew("hset2222", "continue");
    expect(await c.press(c.start())).toMatchObject({ ok: true, continued: true });
    expect(c.record().status).not.toBe("done");
    expect(await git(c.task.cwd, ["rev-parse", "HEAD"])).toBe(await c.main());
    expect(c.record().pendingSettle ?? null).toBeNull();
  });

  it.each([
    ["before the host did anything", false],
    ["after the host landed it", true],
  ])("cut off %s, lands once at the next start and closes", async (_when, landedBefore) => {
    const c = await crew(landedBefore ? "hset3333" : "hset3334");
    let reached = () => {};
    const there = new Promise<void>((resolve) => {
      reached = resolve;
    });
    const first = c.start({
      landing: {
        ...c.landing,
        land: async (work) => {
          if (landedBefore) await c.landing.land(work);
          reached();
          return never;
        },
      },
    });
    void c.press(first);
    // Noted in the same step as the press, before anything is waited for.
    expect(c.record().pendingSettle).toMatchObject({ mode: "land", actor: "captain" });
    await there;
    expect(await c.commits()).toBe(landedBefore ? 1 : 0);
    expect(c.record().status).not.toBe("done");

    const { settle } = c.start();
    const resumed = vi.spyOn(settle, "reportCardSettle");
    settle.resumePendingSettles();
    expect(await resumed.mock.results[0]?.value).toMatchObject({ ok: true });
    expect(await c.commits()).toBe(1);
    expect(c.record()).toMatchObject({ status: "done", closedReason: "landed" });
    expect(c.record().pendingSettle ?? null).toBeNull();
    expect(existsSync(c.task.cwd)).toBe(false);
  });

  it("cut off as it closed: the copy still there holds nothing unmerged", async () => {
    const c = await crew("hset4444");
    const workspace = new WorkspaceService(c.paths, { pool: false, landing: c.landing });
    const retiring = vi.spyOn(workspace, "retireTaskWorktree").mockReturnValue(never);
    void c.press(c.start({ workspace }));
    await expect.poll(() => retiring.mock.calls.length, { timeout: 10_000 }).toBe(1);
    expect(c.record()).toMatchObject({ status: "done", pendingSettle: null });
    // What the next start's pass over left copies does.
    expect(await c.workspace.retireTaskWorktree(c.task as TaskWorkspace)).toMatchObject({
      outcome: "removed",
      kept: null,
    });
    expect(await c.commits()).toBe(1);
  });

  it("keeps a first mate's merge on the record only once its last look let it through", async () => {
    const c = await crew("hset5555");
    const noted: (PendingSettleIntent | null | undefined)[] = [];
    const landing: HostLanding = {
      ...c.landing,
      land: async (work) => {
        noted.push(c.record().pendingSettle);
        return c.landing.land(work);
      },
    };
    const refused = c.start({ landing, asksFirst: true });
    const answer = refused.settle.settleTask("hset5555", "land");
    expect(c.record().pendingSettle ?? null).toBeNull();
    expect(await answer).toContain("is not yours to do");
    expect(noted).toEqual([]);
    expect(await c.commits()).toBe(0);

    await c.start({ landing }).settle.settleTask("hset5555", "land");
    expect(noted).toMatchObject([{ mode: "land", actor: "firstmate" }]);
    expect(await c.commits()).toBe(1);
  });

  it("a refusal of the host leaves the task open with its reason", async () => {
    const c = await crew("hset6666");
    const land = async () => {
      throw new Error("An agent is at work in a folder Git would change.");
    };
    const said = await c.press(c.start({ landing: { ...c.landing, land } }));
    expect(said).toMatchObject({ ok: false, problem: expect.stringContaining("An agent") });
    expect(c.record().status).not.toBe("done");
    expect(c.record().pendingSettle ?? null).toBeNull();
    expect(existsSync(c.task.cwd)).toBe(true);
  });
});
