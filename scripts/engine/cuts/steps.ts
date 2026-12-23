// The end of a task's working copy, and the push of its branch, each killed after every single run of git and done again.

import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { cutter, type How } from "./cutter.ts";

const home = process.env.CREW_TRIP_HOME ?? "";
const cut = cutter(join(home, "cut-steps"));
const STEP = join(dirname(fileURLToPath(import.meta.url)), "step.mjs");
const failures: string[] = [];
const expect = (what: string, held: boolean): void => {
  if (held) return;
  failures.push(what);
  console.log(`FAILED  ${what}`);
};
const git = (dir: string, ...args: string[]): string => execFileSync("git", ["-C", dir, "-c", "user.name=Nora", "-c", "user.email=user@example.com", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const there = (dir: string, ref: string): string | undefined => {
  try {
    return git(dir, "rev-parse", "--verify", "--quiet", ref);
  } catch {
    return undefined;
  }
};

let worlds = 0;
/** A project with its remote, and a task's working copy with a commit, an edit and an untracked file. */
function world() {
  const root = join(home, "steps", String(++worlds));
  const [repoDir, bare, copies] = [join(root, "QuizLab"), join(root, "remote.git"), join(root, "copies")];
  const cwd = join(copies, "tasks/ab12cd34");
  mkdirSync(repoDir, { recursive: true });
  git(repoDir, "init", "--quiet", "-b", "main");
  writeFileSync(join(repoDir, "README.md"), "# QuizLab\n");
  git(repoDir, "add", "-A");
  git(repoDir, "commit", "--quiet", "-m", "Start");
  execFileSync("git", ["init", "--quiet", "--bare", "-b", "main", bare]);
  git(repoDir, "remote", "add", "origin", bare);
  git(repoDir, "push", "--quiet", "origin", "main");
  const branch = "fm/task-ab12cd34";
  git(repoDir, "worktree", "add", "--quiet", "-b", branch, cwd);
  writeFileSync(join(cwd, "timer.md"), "Tick\n");
  git(cwd, "add", "-A");
  git(cwd, "commit", "--quiet", "-m", "feat: a timer");
  const head = git(cwd, "rev-parse", "HEAD");
  writeFileSync(join(cwd, "README.md"), "# QuizLab, edited\n");
  writeFileSync(join(cwd, "sound.md"), "Tock\n");
  return { repoDir, bare, copies, cwd, branch, head, taskId: "ab12cd34" };
}

/** Runs the operation in a process of its own, ended after so many runs of git; without `after` to its end. */
function run(operation: string, work: object, after?: number, how: How = "all"): Promise<{ ended: boolean; said: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [STEP, operation, JSON.stringify(work)], { detached: true, stdio: ["ignore", "pipe", "pipe", "ipc"], env: { ...process.env, PATH: `${cut.folder}:${process.env.PATH}` } });
    let said = "";
    for (const stream of [child.stdout, child.stderr]) stream?.on("data", (text: Buffer) => (said += text.toString()));
    child.once("message", () => {
      if (after !== undefined) cut.arm(after, how, child.pid ?? 0);
      child.send("go");
    });
    child.once("close", (code) => {
      cut.disarm();
      resolve({ ended: code === 0, said });
    });
  });
}

async function everyStep(operation: string, check: (at: ReturnType<typeof world>, when: string, done: boolean) => void): Promise<void> {
  for (const how of ["all", "alone"] as const) {
    let after = 0;
    for (;;) {
      after++;
      const at = world();
      const { ended, said } = await run(operation, at, after, how);
      if (ended) break;
      const step = cut.ran().at(-1);
      const when = `${operation}, killed ${how} after run ${after} (${step})`;
      if (step === undefined) throw new Error(`${operation} never ran git: ${said}`);
      check(at, when, false);
      // The way the engine begins again: the push looks where the branch is, the close asks for the same copy.
      const again = await run(operation, { ...at, there: there(at.bare, `refs/heads/${at.branch}`) });
      expect(`${when}: the next try ends (${again.said.slice(0, 300)})`, again.ended && !again.said.includes('"sent":false') && !again.said.includes('"outcome":"kept"'));
      check(at, when, true);
    }
    console.log(`ok      ${operation}, killed ${how} after each of ${after - 1} runs of git, and done again`);
  }
}

const KEPT = "refs/infinitary/kept/ab12cd34";
await everyStep("discard", ({ repoDir, cwd, branch, head }, when, done) => {
  const whole = there(repoDir, KEPT) !== undefined && git(repoDir, "show", `${KEPT}:README.md`) === "# QuizLab, edited" && git(repoDir, "show", `${KEPT}:sound.md`) === "Tock" && git(repoDir, "show", `${KEPT}:timer.md`) === "Tick" && git(repoDir, "merge-base", head, KEPT) === head;
  const inCopy = existsSync(join(cwd, "sound.md")) && existsSync(join(cwd, "timer.md")) && there(repoDir, `refs/heads/${branch}`) === head;
  expect(`${when}: all of the work is ${done ? "kept" : "in its copy or kept"}`, done ? whole : whole || inCopy);
  if (done) expect(`${when}: the copy and its branch are gone`, !existsSync(cwd) && there(repoDir, `refs/heads/${branch}`) === undefined);
  expect(`${when}: main is as it was`, git(repoDir, "rev-list", "--count", "main") === "1");
});
await everyStep("push", ({ repoDir, bare, cwd, branch, head }, when, done) => {
  const sent = there(bare, `refs/heads/${branch}`);
  expect(`${when}: the branch is there ${done ? "at the version" : "at the version or not at all"}`, done ? sent === head : sent === undefined || sent === head);
  if (done) expect(`${when}: the app knows that it sent it`, there(repoDir, `refs/infinitary/sent/${branch}`) === head);
  expect(`${when}: nothing else was sent, and the work is as it was`, git(bare, "for-each-ref", "--format=%(refname)").split("\n").every((ref) => ref === "refs/heads/main" || ref === `refs/heads/${branch}`) && existsSync(join(cwd, "sound.md")));
});
process.exit(failures.length === 0 ? 0 : 1);
