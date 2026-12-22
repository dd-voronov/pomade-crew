// A stand-in for Pomade's `pomade-git`, for the two operations Crew has it do, on real git. Its arguments,
// output, exit codes and refusals follow Pomade's `docs/contracts/git-operations.md`; the world that runs
// it checks every output with the kit's `isGitBranchOutput`. It takes a repository's path, not its name.

import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

const [op, repo, branch, ...flags] = process.argv.slice(2);
const isNew = flags.includes("--new");
if (!["worktree", "remove"].includes(op) || !repo || !branch || !flags.includes("--json") || flags.some((flag) => !["--json", "--new"].includes(flag)) || (isNew && op !== "worktree")) {
  process.stderr.write("pomade-git: the stand-in does not take this command line\n");
  process.exit(2);
}

const git = (...args) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const tipOf = (name) => {
  try {
    return git("rev-parse", "--verify", "--quiet", `refs/heads/${name}`);
  } catch {
    return undefined;
  }
};
const main = ["main", "master"].find(tipOf);
const steps = [];
const done = (step, detail, ...args) => {
  git(...args);
  steps.push({ step, outcome: "done", detail });
};

function worktree() {
  if (!main) throw new Error("There is no main branch here to make a branch from.");
  if (tipOf(branch)) throw new Error(`A branch “${branch}” already exists.`);
  const exclude = git("rev-parse", "--path-format=absolute", "--git-path", "info/exclude");
  if (!existsSync(exclude) || !readFileSync(exclude, "utf8").includes("/.pomade/worktrees/")) appendFileSync(exclude, "/.pomade/worktrees/\n");
  const folder = join(repo, ".pomade/worktrees", basename(repo), branch.replaceAll("/", "-"));
  done("branch", `made “${branch}” from ${main}`, "branch", "--no-track", branch, main);
  try {
    done("worktree", `checked out “${branch}” in ${folder}`, "worktree", "add", folder, branch);
  } catch (error) {
    git("branch", "-D", branch);
    throw error;
  }
  return folder;
}

function remove() {
  const tip = tipOf(branch);
  if (!tip) throw new Error(`There is no local branch “${branch}” here any more.`);
  if (git("rev-list", "--count", `${main}..${branch}`) !== "0") throw new Error(`“${branch}” has not landed.`);
  const folder = /^worktree (.+)$/m.exec(
    git("worktree", "list", "--porcelain")
      .split("\n\n")
      .find((entry) => entry.includes(`branch refs/heads/${branch}`)) ?? "",
  )?.[1];
  if (folder) done("worktree", `removed ${folder}`, "worktree", "remove", folder);
  done("branch", `removed “${branch}”`, "update-ref", "-d", `refs/heads/${branch}`, tip);
  return folder ?? null;
}

const result = { repo: basename(repo), path: repo, op, status: "done", reason: null, steps, commit: null, branch, worktree: null, conflicts: [], list: null };
try {
  result.worktree = op === "worktree" ? worktree() : remove();
} catch (error) {
  const reason = (error.stderr || error.message).trim().split("\n").at(-1);
  steps.push({ step: op === "remove" ? "branch" : "worktree", outcome: "failed", detail: reason });
  Object.assign(result, { status: "failed", reason });
}
process.stdout.write(`${JSON.stringify({ op, job: null, at: new Date().toISOString(), results: [result] })}\n`);
process.exitCode = result.status === "failed" ? 1 : 0;
