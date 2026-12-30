/**
 * A crewmate's declared heavy run on a whole core with Crew's own host. The intent is the repair of runs that never
 * started: with room and no pressure warning a small run starts and ends with its command's exit code, and a host that
 * can't read this Mac's memory offers no command that would wait for ever.
 */

import { execFile } from "node:child_process";
import { cpSync } from "node:fs";
import { join, resolve } from "node:path";
import { nameHostClaudeFolder } from "@core/claude/hostFolder";
import type { HostCapabilities } from "@core/host";
import { hostEnv } from "@core/hostEnv";
import { type Core, startCore } from "@core/index";
import type { TaskRuntime } from "@core/orchestrator/crewRuntime";
import { catalogRefreshesSettled } from "@core/pi/modelRuntime";
import { forkChildProcess } from "@core/sql/forkChildProcess";
import { seedTask } from "@core/tasks/seedTask";
import { afterEach, beforeAll, expect, it, onTestFinished } from "vitest";
import { bundleAxiProcess } from "../../tests/helpers/axiProcessBundle";
import { fakeHost, quotaFixture } from "../../tests/helpers/bootedCore";
import { scratchDir } from "../../tests/helpers/scratchDirs";
import { firstStart } from "./firstStart";
import { crewHost } from "./host";

let core: Core | undefined;
let axiEntry: string;

beforeAll(async () => {
  axiEntry = await bundleAxiProcess();
}, 60_000);

afterEach(async () => {
  await core?.dispose();
  core = undefined;
  await catalogRefreshesSettled();
  nameHostClaudeFolder(undefined);
  delete process.env.INFINITARY_QUOTA_FIXTURE_DIR;
  delete process.env.PI_OFFLINE;
});

/** What a crewmate of this Mac is given, on a core that `change` may have altered the host of. */
async function crewmateOn(change: (host: HostCapabilities) => HostCapabilities) {
  const data = scratchDir("heavy-run-");
  const login = scratchDir("heavy-run-login-");
  quotaFixture("heavy-run-quota-");
  process.env.PI_OFFLINE = "1";
  nameHostClaudeFolder(login);
  firstStart(data, login);
  const { app, keychain, recordProcess } = fakeHost(data).host;
  cpSync(resolve("resources/axi-bin"), join(app.resourcesDir, "axi-bin"), { recursive: true });
  const crews = crewHost({
    dataDir: data,
    version: "9.9.9",
    built: join(data, "none"),
    say: () => {},
  });
  // Stand-ins only for what needs a built engine or the Keychain.
  const { sqlProcess, programProcess, setAsideProcess, ...rest } = crews;
  core = await startCore(
    change({ ...rest, app, keychain, recordProcess, axiProcess: forkChildProcess(axiEntry) }),
  );
  const { tasks, supervisor, loadLine } = core.services;
  const task = seedTask(tasks, { id: "4f1c2ab9", title: "Run the checks", status: "idle" });
  const hooks = supervisor.toolHooks.crewmateHooks({ id: task.id } as TaskRuntime, undefined);
  return { hooks, loadLine };
}

it("a small declared run starts when nothing presses on the memory, and gives its exit code", async () => {
  const { hooks, loadLine } = await crewmateOn((host) => {
    const read = host.resourceMemory;
    if (!read) return host;
    // The Mac's own pressure is not this test's: other work may hold it at a warning.
    const calm = async () => {
      const memory = await read();
      return memory && { ...memory, memoryPressure: "normal" as const };
    };
    return { ...host, resourceMemory: calm };
  });
  const ending = new AbortController();
  onTestFinished(() => ending.abort());
  let ended: { code: unknown; out: string } | undefined;
  execFile(
    join(hooks.shell?.path[0] ?? "", "pomade-crew-load"),
    ["run", "--processors", "1", "--memory-mib", "200", "--", "/bin/sh", "-c", "echo started; exit 7"],
    { env: { ...hostEnv(), ...hooks.shell?.env }, signal: ending.signal },
    (error, out) => {
      ended = { code: error?.code ?? 0, out };
    },
  );
  await expect
    .poll(() => ended ?? loadLine.snapshot().runs, { timeout: 30_000 })
    .toEqual({ code: 7, out: "started\n" });
}, 60_000);

it("a host that can't read the memory offers its crewmates no heavy runs", async () => {
  const { hooks } = await crewmateOn(({ resourceMemory: _, ...host }) => host);
  expect(hooks.shell).toBeDefined();
  expect(hooks.load).toBeUndefined();
}, 60_000);
