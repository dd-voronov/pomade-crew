// A stand-in for GitHub's `gh`, for what Crew asks of it, over a bare repository as the remote. The shapes,
// and what is marked "real", are what gh 2.95.0 printed for real repositories, reads and writes, names and
// ids replaced. The rest follows gh's source and GitHub's API documentation.
//
// Its first argument is a folder: `state.json` in it says what GitHub holds and how it answers
// (`e2e/support/github.ts`), `calls.jsonl` gets each command line.

import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { changeState, readState } from "./ghState.ts";

const [folder, ...args] = process.argv.slice(2);
const state = readState(folder);
const asRead = Object.fromEntries(Object.entries(state).map(([name, value]) => [name, JSON.stringify(value)]));
const input = args.includes("-") ? readFileSync(0, "utf8") : "";
appendFileSync(join(folder, "calls.jsonl"), `${JSON.stringify(args)}\n`);

/** Writes what this command changed, and nothing the test has changed since. */
const save = () => changeState(folder, Object.fromEntries(Object.entries(state).filter(([name, value]) => JSON.stringify(value) !== asRead[name])));
const fail = (text, code = 1) => {
  process.stderr.write(`${text}\n`);
  process.exit(code);
};
const print = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);

const [group, verb] = args;
const flag = (name) => {
  const joined = args.find((arg) => arg.startsWith(`${name}=`));
  return joined ? joined.slice(name.length + 1) : args.includes(name) ? args[args.indexOf(name) + 1] : undefined;
};
const isMerge = group === "api";

if (state.hang === `${group} ${verb}`) await new Promise((done) => setTimeout(done, 60_000));
if (group === "auth") {
  // Real: exit code 0 for a host it does not know.
  const host = flag("--hostname");
  const known = state.hosts.includes(host);
  if (!known) process.stderr.write(`You are not logged into any accounts on ${host}\n`);
  print({ hosts: known ? { [host]: [{ state: "success", active: true, host, login: "nora", tokenSource: "keyring", scopes: "repo", gitProtocol: "https" }] } : {} });
  process.exit(0);
}
const OUTAGES = {
  // Real, all four.
  "signed-out": ["To get started with GitHub CLI, please run:  gh auth login\nAlternatively, populate the GH_TOKEN environment variable with a GitHub API authentication token.", 4],
  "bad-token": [isMerge ? "gh: Bad credentials (HTTP 401)" : "HTTP 401: Bad credentials (https://api.github.com/graphql)\nTry authenticating with:  gh auth login -h github.com"],
  offline: ["error connecting to api.github.com\ncheck your internet connection or https://githubstatus.com"],
  refused: ['Post "https://api.github.com/graphql": proxyconnect tcp: dial tcp 127.0.0.1:9: connect: connection refused'],
  // From GitHub's documentation.
  "rate-limit": ["GraphQL: API rate limit already exceeded for user ID 1."],
};
if (OUTAGES[state.outage]) fail(...OUTAGES[state.outage]);

const repositoryNamed = (name) => {
  const found = state.repositories[name];
  // Real.
  return found ?? fail(`GraphQL: Could not resolve to a Repository with the name '${name}'. (repository)`);
};
const GITHUB = { GIT_AUTHOR_NAME: "GitHub", GIT_AUTHOR_EMAIL: "noreply@example.com", GIT_COMMITTER_NAME: "GitHub", GIT_COMMITTER_EMAIL: "noreply@example.com" };
const git = (repository, ...rest) => execFileSync("git", ["-C", repository.bare, ...rest], { encoding: "utf8", env: { ...process.env, ...GITHUB }, stdio: ["ignore", "pipe", "pipe"] }).trim();
const attempt = (run) => {
  try {
    return run();
  } catch {
    return undefined;
  }
};
const only = (value, fields) => {
  const wanted = fields.split(",");
  const unknown = wanted.find((field) => !Object.hasOwn(value, field));
  if (unknown) fail(`Unknown JSON field: "${unknown}"`);
  return Object.fromEntries(wanted.toSorted().map((field) => [field, value[field]]));
};

if (group === "repo" && verb === "view") {
  const { bare: _, ...repository } = repositoryNamed(args[2]);
  print(only(repository, flag("--json")));
  process.exit(0);
}

const target = isMerge ? args.find((arg) => arg.startsWith("repos/")).split("/").slice(1, 3).join("/") : flag("-R");
const into = repositoryNamed(target);
const pulls = (state.pulls[target] ??= []);
const headIn = (pull) => state.repositories[pull.from];

/** What GitHub knows of a pull request now: its head follows the branch until it is merged or closed. `clean` is no field of gh's. */
const shown = (pull) => {
  const isLate = pull.state === "OPEN" && pull.headRefOid !== "" && state.lateReads > 0;
  if (pull.state === "OPEN" && !isLate) pull.headRefOid = attempt(() => git(headIn(pull), "rev-parse", "--verify", `refs/heads/${pull.headRefName}`)) ?? pull.headRefOid;
  const open = pull.state === "OPEN";
  let clean = true;
  if (pull.state !== "MERGED") {
    if (headIn(pull) !== into) git(into, "fetch", "-q", headIn(pull).bare, pull.headRefOid);
    clean = attempt(() => git(into, "merge-tree", "--write-tree", `refs/heads/${pull.baseRefName}`, pull.headRefOid)) !== undefined;
  }
  const [owner] = pull.from.split("/");
  const reviewDecision = state.review ?? "";
  const undecided = open && (state.undecidedReads ?? 0) > 0;
  const isSettled = (state.checks ?? []).every((check) => ["SUCCESS", "NEUTRAL", "SKIPPED"].includes(check.conclusion ?? check.state));
  const derived = !clean ? "DIRTY" : reviewDecision === "REVIEW_REQUIRED" || reviewDecision === "CHANGES_REQUESTED" ? "BLOCKED" : isSettled ? "CLEAN" : "UNSTABLE";
  return {
    ...pull,
    clean,
    // Real: a merged one reads UNKNOWN.
    mergeable: !open || undecided ? "UNKNOWN" : clean ? "MERGEABLE" : "CONFLICTING",
    mergeStateStatus: !open || undecided ? "UNKNOWN" : (state.mergeState ?? derived),
    reviewDecision,
    statusCheckRollup: state.checks,
    isCrossRepository: pull.from !== target,
    headRepositoryOwner: { id: "U_made_up", login: owner },
  };
};
const numbered = (number) =>
  // Real.
  pulls.find((pull) => pull.number === Number(number)) ?? fail(`GraphQL: Could not resolve to a PullRequest with the number of ${number}. (repository.pullRequest)`);

if (group === "pr" && verb === "view") {
  const answer = only(shown(numbered(args[2])), flag("--json"));
  if (state.undecidedReads > 0) state.undecidedReads--;
  if (state.lateReads > 0) state.lateReads--;
  save();
  print(answer);
} else if (group === "pr" && verb === "list") {
  const found = pulls.filter((pull) => pull.headRefName === flag("--head") && (flag("--state") === "all" || pull.state === "OPEN"));
  print(found.toReversed().map((pull) => only(shown(pull), flag("--json"))));
  save();
} else if (group === "pr" && verb === "create") {
  if (state.refuseCreate) fail(`pull request create failed: GraphQL: ${state.refuseCreate} (createPullRequest)`);
  const [owner, branch] = flag("--head").includes(":") ? flag("--head").split(":") : [target.split("/")[0], flag("--head")];
  const from = Object.keys(state.repositories).find((name) => name.startsWith(`${owner}/`));
  if (pulls.some((pull) => pull.state === "OPEN" && pull.headRefName === branch && pull.from === from)) fail(`a pull request for branch "${flag("--head")}" into branch "${flag("--base")}" already exists:\nhttps://github.com/${target}/pull/1`);
  if (attempt(() => git(state.repositories[from], "rev-parse", "--verify", `refs/heads/${branch}`)) === undefined) fail(`pull request create failed: GraphQL: Head sha can't be blank, Base sha can't be blank, No commits between ${flag("--base")} and ${branch}, Head ref must be a branch (createPullRequest)`);
  const number = pulls.length + 1;
  pulls.push({ number, url: `https://github.com/${target}/pull/${number}`, title: flag("--title"), body: input, state: "OPEN", isDraft: false, headRefOid: "", headRefName: branch, baseRefName: flag("--base"), mergeCommit: null, updatedAt: state.updatedAt, from });
  save();
  if (state.loseCreate) fail(OUTAGES.offline[0]);
  process.stdout.write(`https://github.com/${target}/pull/${number}\n`);
} else if (group === "pr" && verb === "edit") {
  Object.assign(numbered(args[2]), { title: flag("--title"), body: input });
  save();
  process.stdout.write(`${numbered(args[2]).url}\n`);
} else if (group === "pr" && verb === "close") {
  const pull = numbered(args[2]);
  if (pull.state === "MERGED") fail(`X Pull request ${target}#${pull.number} (${pull.title}) can't be closed because it was already merged`);
  shown(pull);
  if (pull.state === "OPEN") pull.state = "CLOSED";
  save();
} else if (isMerge) {
  const pull = numbered(/pulls\/(\d+)\/merge$/.exec(args.find((arg) => arg.startsWith("repos/")))?.[1]);
  const request = JSON.parse(input);
  const now = shown(pull);
  // The form is real, and so are a modified head and a conflict; the other messages are from Infinitary's tests.
  const refuse = (status, message) => {
    print({ message, documentation_url: "https://docs.github.com/rest/pulls/pulls#merge-a-pull-request", status: String(status) });
    fail(`gh: ${message} (HTTP ${status})`);
  };
  if (state.beforeMerge) {
    // Somebody pushes between Crew's read and its merge.
    git(headIn(pull), "update-ref", `refs/heads/${pull.headRefName}`, state.beforeMerge);
    now.headRefOid = state.beforeMerge;
  }
  if (pull.state === "MERGED") {
    // Real: merging again answers the merge there was.
    print({ sha: pull.mergeCommit.oid, merged: true, message: "Pull Request successfully merged" });
    process.exit(0);
  }
  if (request.sha !== now.headRefOid) refuse(409, "Head branch was modified. Review and try the merge again.");
  if (state.baseMovedTimes > 0) {
    state.baseMovedTimes--;
    save();
    refuse(405, "Base branch was modified. Review and try the merge again.");
  }
  if (state.refuseMerge) refuse(405, state.refuseMerge);
  if (!now.clean) refuse(405, "Pull Request has merge conflicts");
  if (request.merge_method !== "squash") refuse(405, "Merge method is not the one the stand-in knows");
  // Real: one that is closed merges like an open one.
  const base = `refs/heads/${pull.baseRefName}`;
  const tree = git(into, "merge-tree", "--write-tree", base, now.headRefOid);
  const sha = git(into, "commit-tree", tree, "-p", base, "-m", request.commit_title, "-m", request.commit_message);
  git(into, "update-ref", base, sha);
  Object.assign(pull, { state: "MERGED", headRefOid: now.headRefOid, mergeCommit: { oid: sha } });
  save();
  if (state.slowMergeMs) await new Promise((done) => setTimeout(done, state.slowMergeMs));
  if (state.loseMerge) fail(OUTAGES.offline[0]);
  print({ sha, merged: true, message: "Pull Request successfully merged" });
} else {
  fail(`unknown command "${args.join(" ")}" for "gh"`);
}
