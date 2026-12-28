import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bundledRunbooks,
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  reportTurn,
  setup,
  tick,
} from "../../../tests/helpers/crewHarness";
import { gitRepo } from "../../../tests/helpers/crewHarnessGit";
import { forkChildProcess } from "../sql/forkChildProcess";
import { nameHostDocuments } from "./briefDocuments";

// Whose documents stand in the brief of work that hangs on other work: a review, on real git, and a
// part of a program, with the program in a real child process. The host is a stand-in for Crew's.

// This file chains real git and is not about the utility-QoS clamp, so what
// the product spawns runs at this run's own priority (tests/helpers/unclampedQos.ts).
vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);

fakeCrewTimersEachTest();
vi.setConfig({ testTimeout: 40_000 });

beforeEach(() =>
  nameHostDocuments({
    check: (named) => ({ documents: [...named], notYet: [] }),
    brief: (documents, _, nameOnly) =>
      `HANDED OVER${nameOnly ? " BY NAME" : ""}: ${documents.join(", ") || "none"}`,
  }),
);
afterEach(() => nameHostDocuments(undefined));

const WAIT = { timeout: 20_000, interval: 25 };
const git = (dir: string, ...args: string[]) =>
  execFileSync(
    "git",
    ["-C", dir, "-c", "user.name=Test", "-c", "user.email=test@localhost", ...args],
    { encoding: "utf8" },
  ).trim();

async function builder(documents: string[], extras: Parameters<typeof setup>[1] = {}) {
  const repo = gitRepo();
  const sessions = [fakeCrewmate(), fakeCrewmate(), fakeCrewmate()];
  const first = sessions[0] as (typeof sessions)[0];
  const h = setup(first, { realWorkspace: true, crewmates: sessions.slice(1), ...extras });
  const { repo: view } = await h.repos.setup({ kind: "adopt", path: repo.dir, name: repo.name });
  const { taskId, started } = await h.supervisor.intake.commission({
    title: "Fix the meter",
    intent: intentOf("fix the meter; use start_program to do this"),
    repoId: view.id,
    shape: { rigor_ask: "reviewed", documents },
  });
  await started;
  await tick();
  return { ...h, repo, sessions, taskId, first };
}

describe("the documents of", () => {
  it.each([
    [undefined, "docs/a.md"],
    [["docs/b.md"], "docs/b.md"],
  ])("a review that names %j are %s", async (own, held) => {
    const h = await builder(["docs/a.md"]);
    try {
      const copy = h.tasks.get(h.taskId)?.worktreeDir;
      if (!copy) throw new Error("no working copy yet");
      writeFileSync(join(copy, "meter.ts"), "export const read = 1;\n");
      git(copy, "add", "meter.ts");
      git(copy, "commit", "-q", "-m", "fix: read the meter");
      await reportTurn(h.first, h.taskId, "Fixed.");
      await h.supervisor.intake.commission({
        title: "Review",
        intent: intentOf("fix the meter"),
        shape: { review_of: h.taskId, ...(own ? { documents: own } : {}) },
      });
      await vi.waitFor(() => expect(h.sessions[1]?.promptCalls).toHaveLength(1), WAIT);
      expect(h.sessions[1]?.promptCalls[0]).toContain(`HANDED OVER: ${held}`);
    } finally {
      h.repo.dispose();
    }
  });

  it("a program's part are those of the task that started the program, by name alone", async () => {
    const h = await builder(["docs/a.md"], {
      runbooks: bundledRunbooks(),
      programProcess: forkChildProcess(
        fileURLToPath(new URL("../program/programProcess.ts", import.meta.url)),
      ),
    });
    try {
      await h.specs[0]?.onStartProgram?.({
        title: "Look at each file",
        goal: "Each file is looked at.",
        script: `await task("Look at the meter."); return "looked";`,
        bound: 1,
      });
      await vi.waitFor(() => expect(h.sessions[1]?.promptCalls).toHaveLength(1), WAIT);
      expect(h.sessions[1]?.promptCalls[0]).toContain("HANDED OVER BY NAME: docs/a.md");
    } finally {
      h.repo.dispose();
    }
  });
});
