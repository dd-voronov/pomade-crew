/** The whole core under a host that holds what a restart left (`HostCapabilities.restartHold`). */

import { afterEach, describe, expect, it } from "vitest";
import { fakeHost, quotaFixture } from "../../tests/helpers/bootedCore";
import { scratchDir } from "../../tests/helpers/scratchDirs";
import { type Core, startCore } from "./index";
import { catalogRefreshesSettled } from "./pi/modelRuntime";
import type { RestartHold } from "./restartHold";
import { openDatabase } from "./storage/db";
import { FIRSTMATE_RECIPIENT, InboxStore } from "./storage/inboxStore";
import { TaskService } from "./tasks/taskService";

describe("a core whose host holds what a restart left", () => {
  let core: Core | undefined;

  afterEach(async () => {
    await core?.dispose();
    core = undefined;
    await catalogRefreshesSettled();
    delete process.env.INFINITARY_QUOTA_FIXTURE_DIR;
    delete process.env.PI_OFFLINE;
  });

  it("names every lane before anything moves, starts nothing, and says what waits", async () => {
    const userDataDir = scratchDir("restart-hold-");
    quotaFixture("restart-hold-quota-");
    process.env.PI_OFFLINE = "1";
    const db = openDatabase(userDataDir);
    const service = new TaskService({ db, strict: true });
    const { id } = service.create({
      id: "later",
      repoId: null,
      title: "Later",
      kind: "work",
      prompt: "Start Later",
    });
    const inbox = new InboxStore(db);
    inbox.enqueue(FIRSTMATE_RECIPIENT, "The build on main is red.");
    // Neither starts by itself: each waits for Later. One has a word to go on with, one a standing notice alone.
    for (const [title, wake] of [
      ["Told", "Use the new list."],
      ["Quiet", { facts: { kind: "task-allowed-changed", task: { id: "quiet", key: null, title: "Quiet" } } }],
    ] as const) {
      const task = service.create({
        id: title.toLowerCase(),
        repoId: null,
        title,
        kind: "work",
        prompt: title,
        blockedBy: [id],
      });
      inbox.enqueue(task.id, wake as never);
    }
    db.close();

    const held = new Set<string>();
    let side: Parameters<RestartHold["attach"]>[0] | undefined;
    core = await startCore({
      ...fakeHost(userDataDir).host,
      restartHold: {
        begin: (lanes) => {
          for (const lane of lanes) held.add(lane);
        },
        holds: (lane) => held.has(lane),
        release: (lane) => void held.delete(lane),
        attach: (given) => {
          side = given;
        },
      },
    });
    expect([...held]).toEqual([FIRSTMATE_RECIPIENT, id, "told", "quiet"]);
    await core.services.supervisor.watch.sweepGates(Date.now() + 60 * 60_000);
    expect(core.services.tasks.get(id)?.status).toBe("open");
    expect(side?.waiting()).toEqual([
      { lane: FIRSTMATE_RECIPIENT, crashed: false },
      { lane: "told", title: "Told", crashed: false },
      { lane: id, title: "Later", crashed: false },
    ]);
  });
});
