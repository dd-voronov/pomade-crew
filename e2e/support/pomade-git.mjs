// A stand-in for Pomade's `pomade-git`, for the three operations Crew has it do, on real git. Its arguments,
// output, exit codes and refusals follow Pomade's `docs/contracts/git-operations.md`; the world that runs
// it checks every output with the kit's `isGitBranchOutput`. It takes a repository's path, not its name. It sees
// no agents: one that works in the project's own folder is a file `agent-at-work` in `POMADE_HOME`.

import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const [op, repo, branch, ...rest] = process.argv.slice(2);
const at = rest.indexOf("--message");
const [message] = at < 0 ? [undefined] : rest.splice(at, 2).slice(1);
const isNew = rest.includes("--new");
const known = ["worktree", "merge", "remove"].includes(op) && repo && branch && rest.includes("--json") && rest.every((flag) => ["--json", "--new"].includes(flag));
if (!known || (isNew && op !== "worktree") || (at >= 0 && (op !== "merge" || !message))) {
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

const folderOf = (name) =>
  /^worktree (.+)$/m.exec(
    git("worktree", "list", "--porcelain")
      .split("\n\n")
      .find((entry) => entry.split("\n").includes(`branch refs/heads/${name}`)) ?? "",
  )?.[1];
const changesIn = (folder) => execFileSync("git", ["-C", folder, "status", "--porcelain"], { encoding: "utf8" }).split("\n").filter(Boolean).length;
const changes = (n) => `${n} uncommitted ${n === 1 ? "change" : "changes"}`;

const landingsFile = () => join(git("rev-parse", "--path-format=absolute", "--git-common-dir"), "pomade-landings.json");
const landings = () => (existsSync(landingsFile()) ? JSON.parse(readFileSync(landingsFile(), "utf8")) : []);
const keep = (list) => (list.length > 0 ? writeFileSync(landingsFile(), JSON.stringify(list)) : rmSync(landingsFile(), { force: true }));
const isOn = (commit, name) => {
  try {
    git("merge-base", "--is-ancestor", commit, name);
    return true;
  } catch {
    return false;
  }
};
/** How the branch at `tip` is on main; undefined when it is not. */
const landedAs = (tip) => {
  if (isOn(tip, main)) return { by: "reachable" };
  const landing = landings().find((each) => each.branch === branch && each.tip === tip);
  return landing && isOn(landing.commit, main) ? { by: "squash", commit: landing.commit.slice(0, 7) } : undefined;
};

/** An agent in the way: the operation did nothing and waits for it. */
class Waits extends Error {}
const waitForAgents = () => {
  const file = join(process.env.POMADE_HOME ?? "", "agent-at-work");
  if (existsSync(file)) throw new Waits(`An agent is working here (${readFileSync(file, "utf8")} in ${repo}) — this waits until it ends, so nothing changes under its feet.`);
};

function merge() {
  const tip = tipOf(branch);
  if (!tip) throw new Error(`There is no branch “${branch}” here any more.`);
  const folder = folderOf(branch) ?? null;
  result.worktree = folder;
  const landed = landedAs(tip);
  if (landed) {
    steps.push({ step: "merge", outcome: "skipped", detail: landed.by === "squash" ? `“${branch}” is on ${main} already, as ${landed.commit}` : `“${branch}” has nothing ${main} doesn’t have` });
    return;
  }
  const own = git("branch", "--show-current");
  if (own !== main) throw new Error(`This checkout is on “${own || "a detached commit"}” — a merge lands on ${main} here, so switch it to ${main} first.`);
  const loose = folder ? changesIn(folder) : 0;
  if (loose > 0) throw new Error(`“${branch}” has ${changes(loose)} in its worktree (${folder}) — they would not land. Commit or discard them there first.`);
  if (changesIn(repo) > 0) {
    throw new Error(`There are uncommitted changes on ${main} here. Commit or discard them first — Pomade merges only into a checkout with nothing uncommitted, so Abort can always put everything back exactly.`);
  }
  waitForAgents();
  steps.push({ step: "agents", outcome: "done", detail: "no agent working here" });
  try {
    git("merge", "--no-ff", "--no-commit", branch);
  } catch {
    result.conflicts = git("diff", "--name-only", "--diff-filter=U").split("\n").filter(Boolean);
    git("merge", "--abort");
    const solve = folder ? `in its worktree (${folder})` : "in a worktree of it";
    throw new Error(`“${branch}” conflicts with ${main} in ${result.conflicts.join(", ")}. Nothing was changed — the repository is exactly as before. Solve it ${solve}: git rebase ${main}, then pomade-git merge again.`);
  }
  git("merge", "--quit");
  git("-c", "user.name=Nora", "-c", "user.email=nora@example.com", "commit", "-q", "--cleanup=whitespace", "-m", message ?? `Land ${branch}`);
  result.commit = git("rev-parse", "HEAD");
  keep([...landings().filter((each) => each.branch !== branch), { branch, tip, commit: result.commit }]);
  steps.push({ step: "merge", outcome: "done", detail: `landed “${branch}” on ${main} as 1 commit (${result.commit.slice(0, 7)})` });
}

function remove() {
  const tip = tipOf(branch);
  if (!tip) throw new Error(`There is no local branch “${branch}” here any more.`);
  if (!landedAs(tip)) throw new Error(`“${branch}” has not landed on ${main} — Pomade removes a branch only when its work is in main.`);
  const folder = folderOf(branch);
  const loose = folder ? changesIn(folder) : 0;
  if (loose > 0) throw new Error(`Its worktree (${folder}) has ${changes(loose)} — commit or discard ${loose === 1 ? "it" : "them"} there first. Pomade removes only a clean worktree.`);
  if (folder) done("worktree", `removed ${folder}`, "worktree", "remove", folder);
  done("branch", `removed “${branch}”`, "update-ref", "-d", `refs/heads/${branch}`, tip);
  keep(landings().filter((each) => each.branch !== branch));
  result.worktree = folder ?? null;
}

const result = { repo: basename(repo), path: repo, op, status: "done", reason: null, steps, commit: null, branch, worktree: null, conflicts: [], list: null };
try {
  if (op === "worktree") result.worktree = worktree();
  else if (op === "merge") merge();
  else remove();
} catch (error) {
  if (error instanceof Waits) {
    steps.push({ step: "agents", outcome: "skipped", detail: error.message });
    Object.assign(result, { status: "skipped", reason: "agent working" });
  } else fail(error);
}
function fail(error) {
  const reason = (error.stderr || error.message).trim().split("\n").at(-1);
  steps.push({ step: op === "remove" ? "branch" : op, outcome: "failed", detail: result.conflicts.length > 0 ? `conflict in ${result.conflicts.join(", ")}` : reason });
  Object.assign(result, { status: "failed", reason });
}
process.stdout.write(`${JSON.stringify({ op, job: null, at: new Date().toISOString(), results: [result] })}\n`);
process.exitCode = result.status === "failed" ? 1 : 0;
