/**
 * Where a specialist's papers go, over real git: from a working copy of its
 * own into the project by the captain's press alone, and in the project's own
 * folder until they accept.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it, vi } from "vitest";
import {
  bundledRunbooks,
  type FakeCrewmate,
  fakeCrewmate,
  fakeCrewTimersEachTest,
  setup,
  tick,
} from "../../../tests/helpers/crewHarness";
import { gitRepo } from "../../../tests/helpers/crewHarnessGit";
import { hostWith } from "../../../tests/helpers/specialists";
import { createTaskTools } from "../pi/taskTools";
import { piToolsOf } from "../pi/toolSpec";
import { type FirstmateTaskToolsHost, firstmateTaskTools } from "./firstmateTaskTools";
import type { HostMergeRules } from "./hostMerges";
import { forkChildProcess } from "../sql/forkChildProcess";
import { CLAUDE_SEAT_TOOL_PREFIX } from "../storage/sessionReader";
import { nameHostSpecialists } from "./specialists";
import { specialistFiling } from "./specialistStart";

vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);
fakeCrewTimersEachTest();
vi.setConfig({ testTimeout: 20_000 });
afterEach(() => nameHostSpecialists(undefined));

const gitIn = (dir: string, ...args: string[]): string =>
  execFileSync("git", ["-C", dir, "-c", "user.name=Test", "-c", "user.email=test@localhost", ...args], { encoding: "utf8" }).trim();

/** A project where the captain lets everything merge by itself, and a specialist at work in it. */
async function working(where: "worktree" | "folder", more: object = {}) {
  const sessions = [fakeCrewmate(), fakeCrewmate()];
  const [own] = sessions as [FakeCrewmate, ...FakeCrewmate[]];
  const h = setup(own, {
    crewmates: sessions.slice(1),
    realWorkspace: true,
    mergeRules: { alone: () => ({ words: "Set for this group." }) } as unknown as HostMergeRules,
    alsoServes: ["claude"],
    bind: async (accountId: string | undefined) => ({ backend: "claude" as const, accountId: accountId ?? "acct" }),
    ...more,
  } as Parameters<typeof setup>[1]);
  const project = gitRepo("quizlab");
  mkdirSync(join(project.dir, "taxes"));
  const { repo } = await h.repos.setup({ kind: "adopt", path: project.dir, name: "quizlab" });
  h.repos.configure(repo.id, { delivery: "local-only", rigor: "quick" });
  const filing = specialistFiling({ specialist: "tax-advisor", title: "Write the tax letter", goal: "A letter to the office.", where }, { id: repo.id, path: repo.path, kind: repo.kind });
  if ("refused" in filing) throw new Error(filing.refused);
  const { taskId, started } = await h.supervisor.intake.commission(filing);
  await started;
  await tick();
  const [spec] = h.specs;
  const [session] = h.sessionSpecs;
  if (!spec || !session) throw new Error("no session");
  return {
    ...h,
    taskId,
    project,
    session,
    show: async () => {
      // The tool as its session has it.
      const { text = "" } = (await session.tools.find(({ name }) => name === "show_result")?.run({ title: "The tax letter", body: "<p>It is written.</p>", note: "The office is in Alicante." })) ?? {};
      // Its turn goes on when nothing was shown.
      if (text.startsWith("Nothing")) return text;
      own.emit({ type: "assistant_delta", taskId, text: "It is on its card." });
      own.emit({ type: "turn_end", taskId });
      own.finishPrompt();
      await tick();
      return text;
    },
    card: () => h.supervisor.cards.snapshot().find((each) => each.taskId === taskId),
  };
}

it("a paper in a working copy goes into the project when the captain accepts, and by nobody else", async () => {
  const { kept, folders } = hostWith();
  const h = await working("worktree");
  const copy = h.tasks.get(h.taskId)?.worktreeDir ?? "";
  expect(h.session.cwd).toBe(copy);
  expect(folders).toEqual([copy]);
  writeFileSync(join(copy, "letter.md"), "Dear office\n");
  expect(await h.show()).toContain("not committed");
  gitIn(copy, "add", "letter.md");
  gitIn(copy, "commit", "--quiet", "-m", "The letter");
  expect(await h.show()).toContain("on its card");
  const card = h.card();
  expect(card?.actions.map(({ label }) => label)).toContain("Accept");
  expect(h.tasks.get(h.taskId)?.status).toBe("active");
  const record = h.tasks.get(h.taskId);
  for (const actor of ["app", "firstmate"] as const)
    expect(record && h.supervisor.settling.settle.mergeRefusal(record, "land", actor)?.text).toContain("when the captain accepts");
  expect(existsSync(join(h.project.dir, "letter.md"))).toBe(false);
  // Nor does the first mate send it another way than it was started for.
  const mate = firstmateTaskTools({
    options: { supervisor: h.supervisor, tasks: h.tasks, repos: h.repos },
    turn: { replyFacts: {}, origin: "captain-turn" },
    asks: { attach: () => {} },
    noteDelivery: () => {},
  } as unknown as FirstmateTaskToolsHost);
  const update = piToolsOf(createTaskTools(mate)).find(({ name }) => name === "update_task") as unknown as {
    execute(id: string, params: unknown): Promise<{ content: { text: string }[] }>;
  };
  expect((await update.execute("move", { task: h.taskId, delivery: "direct-pr" })).content[0]?.text).toContain("fixed as it starts");
  const accept = card?.actions.find(({ label }) => label === "Accept");
  h.supervisor.cardActions.act(card?.id ?? "", accept?.id ?? "");
  vi.useRealTimers();
  await vi.waitFor(() => expect(h.tasks.get(h.taskId)?.status).toBe("done"), 10_000);
  expect(existsSync(join(h.project.dir, "letter.md"))).toBe(true);
  expect(kept).toMatchObject([{ name: "tax-advisor", text: "The office is in Alicante." }]);
  await h.supervisor.disposeAll();
});

it("in the project's own folder it writes there, and its report does not close it", async () => {
  const { kept } = hostWith();
  const h = await working("folder");
  expect(h.session.cwd).toBe(h.project.dir);
  writeFileSync(join(h.project.dir, "letter.md"), "Dear office\n");
  await h.specs[0]?.onReport?.("The letter to the tax office is written.", undefined, { finished: true } as never);
  await h.show();
  expect(h.tasks.get(h.taskId)?.status).toBe("active");
  h.supervisor.cardActions.act(h.card()?.id ?? "", "accept");
  await tick();
  await tick();
  expect(h.tasks.get(h.taskId)).toMatchObject({ status: "done", closedReason: "answered" });
  expect(existsSync(join(h.project.dir, "letter.md"))).toBe(true);
  expect(kept).toHaveLength(1);
  await h.supervisor.disposeAll();
});

it("in a folder inside the project it is given the instructions of the project", async () => {
  const { folders } = hostWith({ folder: "taxes" });
  const h = await working("folder");
  expect(h.session.cwd).toBe(join(h.project.dir, "taxes"));
  expect(folders).toEqual([h.project.dir]);
  await h.supervisor.disposeAll();
});

it("a program it starts runs under the lock, and a part of it reaches no further than reading", async () => {
  const { places } = hostWith();
  const locks: (string | undefined)[] = [];
  const process = forkChildProcess(fileURLToPath(new URL("../program/programProcess.ts", import.meta.url)));
  const h = await working("worktree", {
    runbooks: bundledRunbooks(),
    programProcess: { spawn: (lock?: string) => (locks.push(lock), process.spawn()) },
  });
  vi.useRealTimers();
  const said = await h.specs[0]?.onStartProgram?.({
    script: 'return await task("Look up the rate of 2020.");',
    title: "Look up the rates",
    goal: "Say the rate of each year.",
    bound: 1,
  });
  await vi.waitFor(() => expect(h.sessionSpecs.length, String(said)).toBeGreaterThan(1), 10_000);
  expect(locks).toEqual(["/w/program.sb"]);
  const part = h.sessionSpecs[1];
  const holds = (tool: string, input: unknown) => part?.limits?.holds(tool, input);
  expect(part?.limits?.shellLock).toBe("/w/lock.sb");
  expect(holds("WebFetch", { url: "https://example.com" })).toBeUndefined();
  expect(holds("Write", { file_path: "/etc/hosts" })).toBeDefined();
  expect(holds(`${CLAUDE_SEAT_TOOL_PREFIX}run_outside`, { command: "true" })).toBeDefined();
  const tools = part?.tools.map(({ name }) => name) ?? [];
  expect(tools).toContain("report");
  for (const name of ["run_outside", "show_result", "start_crewmate", "start_program", "show_merge_card"]) expect(tools).not.toContain(name);
  // It answers, so no folder of a project is its to write in.
  expect(places.at(-1)).toMatchObject({ where: "none" });
  await h.supervisor.disposeAll();
});
