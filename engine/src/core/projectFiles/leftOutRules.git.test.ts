/**
 * A host that leaves a project's own rules out: a repository that declares one
 * starts nothing, is told no fault of it and has no line on a merge card, while
 * its settings and its runbooks are read as ever.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { Scheduler } from "@core/orchestrator/scheduler";
import type { TypedWake } from "@core/orchestrator/wakes";
import { ScheduleStore } from "@core/storage/scheduleStore";
import { afterEach, describe, expect, it } from "vitest";
import { freshDatabase } from "../../../tests/helpers/database";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import { nameLeftOut } from "../leftOut";
import { ProjectFileRules } from "./projectFileRules";
import { projectFolderChanges, readProjectFolder } from "./readFolder";
import { listRunbookFolders } from "./runbookFolders";

const FILES = {
  ".crew/rules/quiz-check.json": JSON.stringify({
    name: "Quiz check",
    when: { kind: "every", minutes: 60 },
  }),
  ".crew/rules/quiz-check.md": "Look whether the quizzes still open.",
  ".crew/rules/broken.json": "{",
  ".crew/rules/Not A Key.md": "Never read.",
  ".crew/settings.json": JSON.stringify({ rigor: "reviewed" }),
  ".crew/runbooks/quiz/runbook.json": JSON.stringify({ name: "Quiz", description: "Quizzes." }),
};

function repository() {
  const dir = scratchDir("crew-left-out-rules-");
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      ["-C", dir, "-c", "user.name=Test", "-c", "user.email=test@localhost", ...args],
      { encoding: "utf8" },
    ).trim();
  git("init", "--initial-branch=main");
  git("commit", "--allow-empty", "-m", "init");
  const base = git("rev-parse", "HEAD");
  for (const [path, text] of Object.entries(FILES)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  git("add", "-A");
  git("commit", "-m", "files");
  return { dir, base, head: git("rev-parse", "HEAD") };
}

async function readOnce({ dir, head }: { dir: string; head: string }) {
  const db = freshDatabase();
  const wakes: TypedWake[] = [];
  const scheduler = new Scheduler({
    store: new ScheduleStore(db),
    notify: () => null,
    broadcastEvent: () => {},
  });
  const reader = new ProjectFileRules({
    scheduler,
    repositories: () => [{ id: "quizlab", name: "QuizLab", path: dir }],
    projectOf: () => undefined,
    head: async () => head,
    captainMerges: () => [],
    notify: (wake) => wakes.push(wake),
    now: () => Date.parse("2026-12-01T12:00:00Z"),
    zone: () => "Europe/Madrid",
  });
  await reader.read("quizlab", { fetch: false });
  const read = {
    rules: scheduler.fileRules().map((record) => record.source?.key),
    listed: scheduler.list().length,
    faults: reader.faults().flatMap(({ faults }) => faults.map(({ path }) => path)),
    wakes: wakes.length,
  };
  db.close();
  return read;
}

describe("a project's own rules", () => {
  afterEach(() => nameLeftOut(undefined));

  it("are read, faults too, while the host leaves nothing out", async () => {
    const read = await readOnce(repository());
    expect(read.rules).toEqual(["quiz-check"]);
    expect(read.faults).toContain(".crew/rules/broken.json");
    expect(read.wakes).toBe(1);
  });

  it("start nothing and show no fault once the host leaves them out", async () => {
    const repo = repository();
    nameLeftOut({ projectFiles: ["rules"] });
    expect(await readOnce(repo)).toEqual({ rules: [], listed: 0, faults: [], wakes: 0 });
    expect([...(await readProjectFolder(repo.dir, repo.head)).keys()]).toEqual([
      ".crew/settings.json",
    ]);
    const { projectFiles, projectSettings } = await projectFolderChanges(
      repo.dir,
      repo.base,
      repo.head,
    );
    expect(projectFiles?.map(({ path }) => path)).toEqual([
      ".crew/runbooks/quiz/runbook.json",
      ".crew/settings.json",
    ]);
    expect(projectSettings).toHaveLength(1);
    expect([...(await listRunbookFolders(repo.dir, repo.head)).trees.keys()]).toEqual(["quiz"]);
  });
});
