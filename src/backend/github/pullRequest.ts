// A pull request on GitHub: opened or brought up to date, read, and merged as one commit at one version.

import { type Answer, type Refusal, refuse } from "./refusals.ts";
import { nameOf, parsed, type Place } from "./repository.ts";
import { outageOf, type Ran, type Runner, saidIn } from "./run.ts";

export type Check = { name: string; state: "passed" | "running" | "failed"; url: string };

export type PullRequest = {
  number: number;
  url: string;
  title: string;
  state: "open" | "merged" | "closed";
  /** The commit it shows now. */
  head: string;
  base: string;
  draft: boolean;
  /** GitHub's own word on the merge, as `gh` gives it: `CLEAN`, `BLOCKED`, `DIRTY`, `BEHIND`, `UNKNOWN`, … */
  mergeState: string;
  review: "none" | "required" | "changes-asked" | "approved";
  checks: Check[];
  mergeCommit: string | null;
  /** Milliseconds. */
  updatedAt: number;
};

export type PullRequestText = { title: string; body: string };

/** GitHub starts the checks of a new version some seconds after the push; until then it lists none. */
export const CHECKS_START_MS = 120_000;
/** How long GitHub is given to show a push on the pull request, and to work out whether it can merge, which it does when it is asked. */
const REREAD_MS = [1_000, 2_000, 3_000, 5_000];

type Entry = { __typename?: string; name?: string; workflowName?: string; status?: string; conclusion?: string; startedAt?: string; detailsUrl?: string; context?: string; state?: string; targetUrl?: string };

const PASSED = ["SUCCESS", "NEUTRAL", "SKIPPED"];
const FAILED = ["FAILURE", "ERROR", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE", "CANCELLED", "STALE"];
const RUNNING = ["PENDING", "EXPECTED", "QUEUED", "IN_PROGRESS", "WAITING", "REQUESTED"];

/** What a check or a commit status came to, by GitHub's word; nothing for a word Crew does not know. */
const settled = (word: string | undefined): Check["state"] | undefined => {
  if (word === undefined) return undefined;
  return PASSED.includes(word) ? "passed" : FAILED.includes(word) ? "failed" : RUNNING.includes(word) ? "running" : undefined;
};

/** The checks of a pull request's head from `gh`'s `statusCheckRollup`; nothing when one of them cannot be told. */
export function checksIn(rollup: unknown): Check[] | undefined {
  if (!Array.isArray(rollup)) return undefined;
  const entries = rollup as Entry[];
  /** A run that was cancelled for a newer one of the same check says nothing. One that failed counts, whatever came after it. */
  const isReplaced = (entry: Entry): boolean =>
    ["CANCELLED", "STALE"].includes(entry.conclusion ?? "") &&
    entries.some(
      (other) =>
        other !== entry &&
        other.name === entry.name &&
        other.workflowName === entry.workflowName &&
        (other.status !== "COMPLETED" || Date.parse(other.startedAt ?? "") > Date.parse(entry.startedAt ?? "")),
    );
  const checks: Check[] = [];
  for (const entry of entries) {
    const isRun = entry.__typename === "CheckRun";
    const name = isRun ? entry.name : entry.context;
    const state = settled(isRun ? (entry.status === "COMPLETED" ? entry.conclusion : entry.status) : entry.state);
    if (name === undefined || state === undefined) return undefined;
    if (!isReplaced(entry)) checks.push({ name: isRun && entry.workflowName ? `${entry.workflowName} / ${name}` : name, state, url: (isRun ? entry.detailsUrl : entry.targetUrl) ?? "" });
  }
  return checks;
}

const FIELDS = "number,url,title,state,isDraft,headRefOid,baseRefName,mergeStateStatus,mergeable,reviewDecision,statusCheckRollup,mergeCommit,updatedAt";

type Shown = {
  number: number;
  url: string;
  title: string;
  state: "OPEN" | "MERGED" | "CLOSED";
  isDraft: boolean;
  headRefOid: string;
  baseRefName: string;
  mergeStateStatus: string;
  mergeable: "MERGEABLE" | "CONFLICTING" | "UNKNOWN";
  reviewDecision: "" | "APPROVED" | "REVIEW_REQUIRED" | "CHANGES_REQUESTED";
  mergeCommit: { oid: string } | null;
  updatedAt: string;
};

const REVIEWS = { "": "none", APPROVED: "approved", REVIEW_REQUIRED: "required", CHANGES_REQUESTED: "changes-asked" } as const;
const STATES = { OPEN: "open", MERGED: "merged", CLOSED: "closed" } as const;

function isShown(value: unknown): value is Shown {
  const shown = value as Partial<Shown> | null;
  return (
    typeof shown?.number === "number" &&
    [shown.url, shown.title, shown.headRefOid, shown.baseRefName, shown.mergeStateStatus].every((text) => typeof text === "string") &&
    typeof shown.isDraft === "boolean" &&
    Object.hasOwn(STATES, shown.state ?? "?") &&
    Object.hasOwn(REVIEWS, shown.reviewDecision ?? "?") &&
    ["MERGEABLE", "CONFLICTING", "UNKNOWN"].includes(shown.mergeable ?? "") &&
    (shown.mergeCommit === null || typeof shown.mergeCommit?.oid === "string") &&
    !Number.isNaN(Date.parse(shown.updatedAt ?? ""))
  );
}

export function pullRequestIn(answer: unknown): PullRequest | undefined {
  const checks = checksIn((answer as { statusCheckRollup?: unknown } | null | undefined)?.statusCheckRollup);
  if (!isShown(answer) || !checks) return undefined;
  return {
    number: answer.number,
    url: answer.url,
    title: answer.title,
    state: STATES[answer.state],
    head: answer.headRefOid,
    base: answer.baseRefName,
    draft: answer.isDraft,
    mergeState: answer.mergeable === "CONFLICTING" ? "DIRTY" : answer.mergeStateStatus,
    review: REVIEWS[answer.reviewDecision],
    checks,
    mergeCommit: answer.mergeCommit?.oid ?? null,
    updatedAt: Date.parse(answer.updatedAt),
  };
}

/**
 * Why a pull request cannot merge now at the commit that was approved; nothing when it can. What a person has
 * to act on comes before what only takes time.
 */
export function mergeProblem(pullRequest: PullRequest, commit: string, now: number): Refusal | undefined {
  const { state, head, base, draft, mergeState, review, checks, mergeCommit, updatedAt } = pullRequest;
  if (state === "merged") return refuse.alreadyMerged(mergeCommit, head === commit);
  if (state === "closed") return refuse.closed();
  if (head !== commit) return refuse.headMoved();
  if (draft) return refuse.draft();
  if (mergeState === "DIRTY") return refuse.conflict(base);
  const failed = checks.filter((check) => check.state === "failed");
  if (failed.length > 0) return refuse.checksFailed(failed);
  if (review === "required" || review === "changes-asked") return refuse.reviewRequired(review === "changes-asked");
  const running = checks.filter((check) => check.state === "running");
  if (running.length > 0) return refuse.checksRunning(running);
  // First, since a conflict is not known yet either.
  if (mergeState === "UNKNOWN") return refuse.undecided();
  if (checks.length === 0 && now - updatedAt < CHECKS_START_MS) return refuse.checksNotStarted();
  if (mergeState === "BEHIND") return refuse.behind(base);
  if (mergeState === "BLOCKED") return refuse.blocked();
  return ["CLEAN", "UNSTABLE", "HAS_HOOKS"].includes(mergeState) ? undefined : refuse.undecided();
}

export type Clock = { now(): number; sleep(ms: number): Promise<void> };

export function pullRequestsOf({ gh, git }: Runner, repo: string, { from, into, base, mayMerge }: Place, { now, sleep }: Clock) {
  const target = ["-R", nameOf(into)];
  const isFork = nameOf(from) !== nameOf(into);
  const refusalOf = (ran: Ran, otherwise: (said: string) => Refusal): Refusal => outageOf(ran, into.host) ?? otherwise(saidIn(ran));

  const read = async (number: number): Promise<Answer<{ pullRequest: PullRequest }>> => {
    const ran = await gh(repo, ["pr", "view", String(number), ...target, "--json", FIELDS]);
    if (ran.code !== 0) return refusalOf(ran, (said) => refuse.unreadable("the pull request", said));
    const pullRequest = pullRequestIn(parsed(ran.stdout));
    return pullRequest ? { ok: true, pullRequest } : refuse.unreadable("the pull request", "the answer has something Crew does not know");
  };

  type Listed = { number: number; url: string; title: string; body: string; state: keyof typeof STATES; mergeCommit: { oid: string } | null; headRefOid: string; isCrossRepository: boolean; headRepositoryOwner: { login: string } | null };
  /** The pull requests ever opened for the branch, newest first. */
  const listed = async (branch: string): Promise<Answer<{ found: Listed[] }>> => {
    const fields = "number,url,title,body,state,mergeCommit,headRefOid,isCrossRepository,headRepositoryOwner";
    const ran = await gh(repo, ["pr", "list", ...target, `--head=${branch}`, "--state", "all", "--limit", "100", "--json", fields]);
    if (ran.code !== 0) return refusalOf(ran, (said) => refuse.unreadable("the pull requests", said));
    const all = parsed(ran.stdout);
    if (!Array.isArray(all)) return refuse.unreadable("the pull requests", "the answer is not a list");
    // `--head` takes a branch's name alone, and another person's fork may have one of that name.
    return { ok: true, found: (all as Listed[]).filter((each) => each.isCrossRepository === isFork && (!isFork || each.headRepositoryOwner?.login.toLowerCase() === from.owner.toLowerCase())) };
  };

  /** A pull request goes on showing the version before for some seconds after a push. */
  const showing = async (number: number, commit: string): Promise<Refusal | undefined> => {
    for (let attempt = 0; ; attempt++) {
      const current = await read(number);
      if (!current.ok) return current;
      if (current.pullRequest.head === commit) return undefined;
      const wait = REREAD_MS[attempt];
      if (wait === undefined) return refuse.notShown();
      await sleep(wait);
    }
  };

  /**
   * The pull request that is for a version of the branch: the open one, else the newest. A merged one whose head the
   * version does not stand on was for the work before it.
   */
  const ofVersion = async (branch: string, commit: string): Promise<Answer<{ found: Listed | undefined }>> => {
    const all = await listed(branch);
    if (!all.ok) return all;
    const found = all.found.find(({ state }) => state === "OPEN") ?? all.found[0];
    const isOver = found?.state === "MERGED" && (await git(repo, ["merge-base", "--is-ancestor", found.headRefOid, commit])).code !== 0;
    return { ok: true, found: isOver ? undefined : found };
  };

  return {
    read,

    /** Opens the pull request of a branch pushed at `commit`, or gives the open one it has the new title and body. Done when it shows that commit. */
    async open(branch: string, commit: string, { title, body }: PullRequestText): Promise<Answer<{ number: number; url: string; created: boolean }>> {
      const before = await ofVersion(branch, commit);
      if (!before.ok) return before;
      const { found } = before;
      if (found?.state === "MERGED") return refuse.alreadyMerged(found.mergeCommit?.oid ?? null, found.headRefOid === commit);
      if (found?.state === "CLOSED") return refuse.closed();
      if (found) {
        if (found.title !== title || found.body !== body) {
          const ran = await gh(repo, ["pr", "edit", String(found.number), ...target, `--title=${title}`, "--body-file", "-"], body);
          if (ran.code !== 0) return refusalOf(ran, (said) => refuse.hostRefused("change the pull request", said));
        }
        return (await showing(found.number, commit)) ?? { ok: true, number: found.number, url: found.url, created: false };
      }
      const head = isFork ? `${from.owner}:${branch}` : branch;
      const ran = await gh(repo, ["pr", "create", ...target, `--base=${base}`, `--head=${head}`, `--title=${title}`, "--body-file", "-"], body);
      // The answer may be lost after GitHub opened it.
      const after = await ofVersion(branch, commit);
      if (after.ok && after.found?.state === "OPEN") return (await showing(after.found.number, commit)) ?? { ok: true, number: after.found.number, url: after.found.url, created: true };
      if (ran.code !== 0) return refusalOf(ran, (said) => refuse.hostRefused("open the pull request", said));
      return after.ok ? refuse.unreadable("the new pull request", "it is not in the list yet") : after;
    },

    /** Closes the open pull request of a branch at `commit` without merging. There is none, or it is closed: done. */
    async close(branch: string, commit: string): Promise<Answer<object>> {
      const before = await ofVersion(branch, commit);
      if (!before.ok) return before;
      const { found } = before;
      if (found?.state === "MERGED") return refuse.alreadyMerged(found.mergeCommit?.oid ?? null, true);
      if (found?.state !== "OPEN") return { ok: true };
      const ran = await gh(repo, ["pr", "close", String(found.number), ...target]);
      return ran.code === 0 ? { ok: true } : refusalOf(ran, (said) => refuse.hostRefused("close the pull request", said));
    },

    /**
     * Merges as one commit, and only the version given: GitHub itself refuses when the head is another. Not
     * with `gh pr merge`, which on a branch with a merge queue leaves the merge to GitHub for later.
     * The state is read before each try, since GitHub merges a closed pull request like an open one.
     */
    async merge(number: number, commit: string, { title, body }: PullRequestText): Promise<Answer<{ mergeCommit: string }>> {
      if (!mayMerge) return refuse.noMerge(nameOf(into));
      const request = JSON.stringify({ sha: commit, merge_method: "squash", commit_title: title, commit_message: body });
      const path = `repos/${into.owner}/${into.name}/pulls/${number}/merge`;
      for (let attempt = 0; ; attempt++) {
        const current = await read(number);
        if (!current.ok) return current;
        let again = mergeProblem(current.pullRequest, commit, now());
        if (again && again.reason !== "undecided") return again;
        if (!again) {
          const ran = await gh(repo, ["api", "--hostname", into.host, "--method", "PUT", path, "--input", "-"], request);
          const answer = parsed(ran.stdout) as { merged?: unknown; sha?: unknown } | undefined;
          if (ran.code === 0 && answer?.merged === true && typeof answer.sha === "string") return { ok: true, mergeCommit: answer.sha };
          if (/Head branch was modified/.test(ran.stderr)) return refuse.headMoved();
          const outage = outageOf(ran, into.host);
          if (outage && !["network", "rate-limit"].includes(outage.reason)) return outage;
          const after = await read(number);
          if (after.ok && after.pullRequest.state === "merged" && after.pullRequest.head === commit && after.pullRequest.mergeCommit !== null) return { ok: true, mergeCommit: after.pullRequest.mergeCommit };
          if (outage || ran.code === 0 || !after.ok) return refuse.unconfirmed();
          again = mergeProblem(after.pullRequest, commit, now()) ?? refuse.hostRefused("merge the pull request", saidIn(ran));
          // Another merge went in between GitHub's read of the base branch and its write; the next try meets the new one.
          if (!/Base branch was modified/.test(ran.stderr)) return again;
        }
        const wait = REREAD_MS[attempt];
        if (wait === undefined) return again;
        await sleep(wait);
      }
    },
  };
}
