import { describe, expect, it } from "vitest";

import { checksIn, pullRequestIn } from "./pullRequest.ts";
import { repositoryAt } from "./repository.ts";
import { outageOf, type Ran, saidIn } from "./run.ts";

describe("a remote's address", () => {
  it.each([
    ["https://github.com/nora/quizlab.git", "github.com"],
    ["https://nora:secret@github.com/nora/quizlab", "github.com"],
    ["https://www.github.com/nora/quizlab/", "github.com"],
    ["git@github.com:nora/quizlab.git", "github.com"],
    ["ssh://git@github.com/nora/quizlab.git", "github.com"],
    ["ssh://git@ssh.github.com:443/nora/quizlab.git", "github.com"],
    ["work:nora/quizlab.git", "work"],
    ["https://git.example.com/nora/quizlab", "git.example.com"],
  ])("%s names the repository", (address, host) => {
    expect(repositoryAt(address)).toEqual({ host, owner: "nora", name: "quizlab" });
  });

  it.each(["", "/srv/quizlab.git", "../quizlab", "file:///srv/nora/quizlab.git", "https://github.com/quizlab", "https://git.example.com/team/nora/quizlab", "git@github.com:no ra/quizlab", "git@github.com:$(id)/quizlab"])("%s names none", (address) => {
    expect(repositoryAt(address)).toBeUndefined();
  });
});

describe("checks", () => {
  const check = (more: object) => ({ __typename: "CheckRun", name: "test", workflowName: "CI", status: "COMPLETED", conclusion: "SUCCESS", startedAt: "2026-01-05T10:00:00Z", detailsUrl: "https://example.com", ...more });
  const states = (...entries: object[]) => checksIn(entries)?.map(({ state }) => state);

  it("reads every state GitHub has, and takes one it does not know for unread", () => {
    for (const conclusion of ["SUCCESS", "NEUTRAL", "SKIPPED"]) expect(states(check({ conclusion }))).toEqual(["passed"]);
    for (const conclusion of ["FAILURE", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE", "CANCELLED", "STALE"]) expect(states(check({ conclusion }))).toEqual(["failed"]);
    for (const running of ["QUEUED", "IN_PROGRESS", "WAITING", "PENDING", "REQUESTED"]) expect(states(check({ status: running, conclusion: "" }))).toEqual(["running"]);
    expect(states({ __typename: "StatusContext", context: "deploy", state: "EXPECTED" })).toEqual(["running"]);
    expect(states(check({ conclusion: "" }))).toBeUndefined();
    expect(states(check({ status: "DREAMING" }))).toBeUndefined();
    expect(states({ __typename: "Oracle", name: "x" })).toBeUndefined();
    expect(checksIn(undefined)).toBeUndefined();
    expect(checksIn([])).toEqual([]);
  });

  it("leaves out a run cancelled for a newer one, and never one that failed", () => {
    const later = { startedAt: "2026-01-05T10:05:00Z" };
    expect(states(check({ conclusion: "CANCELLED" }), check(later))).toEqual(["passed"]);
    // gh prints a run that waits its turn with no start.
    expect(states(check({ conclusion: "CANCELLED" }), check({ status: "QUEUED", conclusion: "", startedAt: "0001-01-01T00:00:00Z" }))).toEqual(["running"]);
    expect(states(check({ conclusion: "CANCELLED", ...later }), check({}))).toEqual(["failed", "passed"]);
    expect(states(check({ conclusion: "CANCELLED" }), check({ ...later, name: "lint" }))).toEqual(["failed", "passed"]);
    expect(states(check({ conclusion: "FAILURE" }), check(later))).toEqual(["failed", "passed"]);
  });
});

it("a pull request with a word Crew does not know is not read", () => {
  const answer = { number: 7, url: "https://github.com/nora/quizlab/pull/7", title: "Add a timer", state: "OPEN", isDraft: false, headRefOid: "a".repeat(40), baseRefName: "main", mergeStateStatus: "CLEAN", mergeable: "MERGEABLE", reviewDecision: "", statusCheckRollup: [], mergeCommit: null, updatedAt: "2026-01-05T10:00:00Z" };
  expect(pullRequestIn(answer)).toMatchObject({ number: 7, state: "open", review: "none", mergeState: "CLEAN", checks: [] });
  expect(pullRequestIn({ ...answer, mergeable: "CONFLICTING", mergeStateStatus: "UNKNOWN" })).toMatchObject({ mergeState: "DIRTY" });
  for (const change of [{ state: "ASLEEP" }, { reviewDecision: "MAYBE" }, { mergeable: "PERHAPS" }, { statusCheckRollup: undefined }, { headRefOid: undefined }, { updatedAt: "soon" }]) {
    expect(pullRequestIn({ ...answer, ...change })).toBeUndefined();
  }
  expect(pullRequestIn(undefined)).toBeUndefined();
});

describe("a command that failed", () => {
  const ran = (stderr: string, code = 1): Ran => ({ command: "git", code, stdout: "", stderr, missing: false, timedOut: false });

  it.each([
    ["fatal: unable to access 'https://github.com/nora/quizlab.git/': Could not resolve host: github.com", "network"],
    ["ssh: Could not resolve hostname github.com: nodename nor servname provided, or not known\nfatal: Could not read from remote repository.", "network"],
    ["ssh: connect to host github.com port 22: Operation timed out", "network"],
    ["gh: Server Error (HTTP 502)", "network"],
    ["GraphQL: API rate limit already exceeded for user ID 1.", "rate-limit"],
    ["gh: Bad credentials (HTTP 401)", "signed-out"],
  ])("%s", (stderr, reason) => {
    expect(outageOf(ran(stderr), "github.com")?.reason).toBe(reason);
  });

  it("is the host's answer otherwise, in its words", () => {
    expect(outageOf(ran("gh: Pull Request is not mergeable (HTTP 405)"), "github.com")).toBeUndefined();
    expect(saidIn(ran("gh: Pull Request is not mergeable (HTTP 405)\n"))).toBe("Pull Request is not mergeable");
    expect(saidIn(ran("pull request create failed: GraphQL: No commits between main and x (createPullRequest)"))).toBe("No commits between main and x");
  });
});
