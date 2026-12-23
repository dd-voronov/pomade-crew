/**
 * With a host that looks through branches and has the app push them
 * (`HostCapabilities.clearing`, `pushes`): what the crewmate committed goes
 * where the project lives by the app's hand, after that look, and nothing
 * else does. The remote is a bare repository here, and the forge reads it.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { FakeForge, insertTask } from "../../../tests/helpers/prCiHarness";
import { freshDatabase } from "../../../tests/helpers/database";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import { ForgeError } from "../forge";
import { TaskService } from "../tasks/taskService";
import type { HostClearing } from "../workspace/hostClearing";
import { RepoRegistry } from "../workspace/repoRegistry";
import { WorkspaceService } from "../workspace/workspaceService";
import { createChangeDelivery } from "./changeDelivery";

vi.setConfig({ testTimeout: 30_000 });
vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);

const TASK = "ab12cd34";
const BRANCH = `fm/task-${TASK}`;

const run = (dir: string, ...args: string[]) =>
  execFileSync(
    "git",
    ["-C", dir, "-c", "user.name=Nora", "-c", "user.email=nora@example.com", ...args],
    { encoding: "utf8" },
  ).trim();

async function world(
  options: { rigor?: "reviewed"; clearing?: (work: HostClearing) => string } = {},
) {
  const { rigor, clearing } = options;
  const db = freshDatabase();
  const tasks = new TaskService({ db, strict: true });
  const root = scratchDir("crew-app-pushes-");
  const repos = new RepoRegistry(db, join(root, "fleet"));
  const { repo } = await repos.setup({ kind: "init", name: "quizlab" });
  repos.configure(repo.id, { delivery: "direct-pr", ...(rigor ? { rigor } : {}) });
  const bare = join(root, "remote.git");
  execFileSync("git", ["init", "--quiet", "--bare", bare]);
  run(repo.path, "remote", "add", "origin", bare);
  const main = run(repo.path, "branch", "--show-current");
  run(repo.path, "push", "--quiet", "origin", main);
  const worktree = join(root, "work");
  run(repo.path, "worktree", "add", "--quiet", "-b", BRANCH, worktree);
  insertTask(tasks, { repoId: repo.id, repoDir: repo.path, worktreeDir: worktree });
  const there = (branch = BRANCH) => {
    try {
      return run(bare, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`);
    } catch {
      return undefined;
    }
  };
  const forge = new FakeForge();
  forge.change = null;
  Object.assign(forge, {
    defaultBranch: async () => main,
    branchHead: async (branch: string) => {
      const head = there(branch);
      if (!head) throw new ForgeError("refused", "Branch not found");
      return head;
    },
  });
  const looked: HostClearing[] = [];
  const workspace = new WorkspaceService({ worktreesDir: join(root, "copies") } as never, {
    pool: false,
    pushes: true,
    clearing: async (work) => {
      looked.push(work);
      return clearing?.(work);
    },
  });
  const service = createChangeDelivery({
    tasks,
    repos,
    workspace,
    forgeFor: () => forge,
    validateRange: async () => {},
  });
  const commit = (file: string, text = file) => {
    writeFileSync(join(worktree, file), text);
    run(worktree, "add", "-A");
    run(worktree, "commit", "--quiet", "-m", `feat: ${file}`);
    return run(worktree, "rev-parse", "HEAD");
  };
  const send = async () => {
    const head = await service.publication.presentationHead(TASK);
    return service.publication.sendVersion(TASK, BRANCH, head, forge, there());
  };
  return { bare, commit, forge, looked, main, repo, root, run, send, service, there, worktree };
}

it("sends the committed version after the host's look, and again after a rebase of its own", async () => {
  const at = await world();
  const first = at.commit("timer.txt");
  expect(await at.send()).toEqual({ sent: true });
  expect(at.there()).toBe(first);
  expect(at.looked[0]).toEqual({
    taskId: TASK,
    repoDir: at.repo.path,
    worktreeDir: at.worktree,
    branch: BRANCH,
    published: true,
  });
  run(at.worktree, "commit", "--quiet", "--amend", "-m", "feat: a timer");
  expect(await at.send()).toEqual({ sent: true });
  expect(at.there()).toBe(run(at.worktree, "rev-parse", "HEAD"));
});

it("sends what the host left of the branch, never what was there before", async () => {
  const at = await world({
    clearing: ({ worktreeDir }) => {
      if (run(worktreeDir, "ls-files", "secret.txt")) {
        run(worktreeDir, "rm", "--quiet", "secret.txt");
        run(worktreeDir, "commit", "--quiet", "--amend", "-m", "feat: work");
      }
      return "Left out: secret.txt";
    },
  });
  writeFileSync(join(at.worktree, "timer.txt"), "Tick");
  at.commit("secret.txt");
  expect(await at.send()).toEqual({ sent: true });
  expect(run(at.bare, "log", "--format=%H", BRANCH, "--", "secret.txt")).toBe("");
  expect(run(at.bare, "ls-tree", "--name-only", BRANCH)).toContain("timer.txt");
  expect(at.service.publication.clearedWords(TASK)).toBe("Left out: secret.txt");
});

it("sends nothing when the host's look stops it", async () => {
  const at = await world({
    clearing: () => {
      throw new Error("could not look");
    },
  });
  at.commit("timer.txt");
  await expect(at.send()).rejects.toThrow("could not look");
  expect(at.there()).toBeUndefined();
});

it("never writes over commits somebody else sent", async () => {
  const at = await world();
  at.commit("timer.txt");
  await at.send();
  const other = join(at.root, "other");
  execFileSync("git", ["clone", "--quiet", "--branch", BRANCH, at.bare, other]);
  writeFileSync(join(other, "theirs.txt"), "theirs");
  run(other, "add", "-A");
  run(other, "commit", "--quiet", "-m", "feat: theirs");
  run(other, "push", "--quiet", "origin", BRANCH);
  const theirs = at.there();
  at.commit("sound.txt");
  expect(await at.send()).toMatchObject({
    sent: false,
    reason: expect.stringContaining("Bring them in"),
  });
  expect(at.there()).toBe(theirs);
});

it("goes on after a push whose end the app did not see", async () => {
  const at = await world();
  const head = at.commit("timer.txt");
  run(at.worktree, "push", "--quiet", "origin", `${head}:refs/heads/${BRANCH}`);
  expect(await at.send()).toEqual({ sent: true });
  run(at.worktree, "commit", "--quiet", "--amend", "-m", "feat: a timer");
  expect(await at.send()).toEqual({ sent: true });
});

it("moves no branch work goes into", async () => {
  const at = await world();
  run(at.repo.path, "checkout", "--quiet", "--detach");
  run(at.worktree, "checkout", "--quiet", at.main);
  const before = at.there(at.main);
  const head = at.commit("timer.txt");
  expect(
    await at.service.publication.sendVersion(TASK, at.main, head, at.forge, before),
  ).toMatchObject({ sent: false, reason: expect.stringContaining("only a merge moves") });
  expect(at.there(at.main)).toBe(before);
});

it("check_change sends a repair; a Careful one waits for its review unless it is declared", async () => {
  const quick = await world();
  quick.commit("timer.txt");
  // The first version goes with its story, not with a reading.
  expect(await quick.service.publication.sendRepair(TASK, false)).toBeUndefined();
  expect(quick.there()).toBeUndefined();
  await quick.send();
  const fix = quick.commit("fix.txt");
  expect(await quick.service.publication.sendRepair(TASK, false)).toBeUndefined();
  expect(quick.there()).toBe(fix);

  const careful = await world({ rigor: "reviewed" });
  const reviewed = careful.commit("timer.txt");
  await careful.send();
  const repair = careful.commit("fix.txt");
  await careful.service.publication.sendRepair(TASK, false);
  expect(careful.there()).toBe(reviewed);
  await careful.service.publication.sendRepair(TASK, true);
  expect(careful.there()).toBe(repair);
});

it("without such a host pushes nothing", async () => {
  const at = await world();
  const plain = createChangeDelivery({
    tasks: new TaskService({ db: freshDatabase(), strict: true }),
    repos: new RepoRegistry(freshDatabase(), join(at.root, "none")),
    forgeFor: () => at.forge,
  });
  const head = at.commit("timer.txt");
  expect(await plain.publication.sendVersion(TASK, BRANCH, head, at.forge, undefined)).toBeUndefined();
  expect(at.there()).toBeUndefined();
});
