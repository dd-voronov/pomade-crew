// Every answer of the GitHub layer that is not the one asked for: a reason for code, a sentence for people
// that says what to do.

import type { Check } from "./pullRequest.ts";

export type Refusal = { ok: false; text: string } & (
  | {
      reason:
        | "gh-missing"
        | "signed-out"
        | "git-signed-out"
        | "no-remote"
        | "not-github"
        | "no-repository"
        | "empty-repository"
        | "archived"
        | "no-squash"
        | "no-push"
        | "no-merge"
        | "base-not-pushed"
        | "no-changes"
        | "branch-moved"
        | "git-failed"
        | "closed"
        | "head-moved"
        | "draft"
        | "conflict"
        | "review-required"
        | "checks-not-started"
        | "behind"
        | "blocked"
        | "undecided"
        | "not-shown"
        | "host-refused"
        | "network"
        | "rate-limit"
        | "unreadable"
        | "unconfirmed";
    }
  | { reason: "checks-failed" | "checks-running"; checks: Check[] }
  /** `shown`: what is merged is the version that was asked for. */
  | { reason: "already-merged"; mergeCommit: string | null; shown: boolean }
);

export type Answer<T> = ({ ok: true } & T) | Refusal;

const sentence = (said: string): string => (/[.!?]$/.test(said.trim()) ? said.trim() : `${said.trim()}.`);
const names = (checks: Check[]): string => {
  const shown = checks.slice(0, 5).map(({ name }) => name);
  return checks.length > shown.length ? `${shown.join(", ")} and ${checks.length - shown.length} more` : shown.join(", ");
};
const plain = (reason: Exclude<Refusal["reason"], "checks-failed" | "checks-running" | "already-merged">, text: string): Refusal => ({ ok: false, reason, text });

export const refuse = {
  ghMissing: () => plain("gh-missing", "GitHub's command `gh` is not on this computer. Install it (`brew install gh`), sign in with `gh auth login`, then try again."),
  signedOut: (host: string) =>
    plain(
      "signed-out",
      `\`gh\` is not signed in to ${host}, or its sign-in has ended. Run \`gh auth login --hostname ${host}\` in a terminal, then try again.${host === "github.com" ? "" : " If that is no GitHub server, set the project's delivery to local-only."}`,
    ),
  gitSignedOut: (host: string) =>
    plain("git-signed-out", `git could not sign in to ${host} to push. Check that \`git ls-remote\` works in the project's folder without asking for anything, then try again.`),
  noRemote: (remotes: string[]) =>
    plain(
      "no-remote",
      remotes.length === 0
        ? "The project has no remote, so a pull request has nowhere to go. Add its GitHub repository with `git remote add origin <address>`, or set the project's delivery to local-only."
        : `The project has the remotes ${remotes.join(", ")} and none is called origin, so Crew cannot tell which one takes the work. Rename that one to origin with \`git remote rename\`.`,
    ),
  notGitHub: (remote: string) => plain("not-github", `The address of the project's remote ${remote} is not one of a GitHub repository. Set the project's delivery to local-only, or point the remote at GitHub.`),
  noRepository: (repository: string) =>
    plain("no-repository", `GitHub shows this account no repository ${repository}. Check the remote's address, and with \`gh auth status\` which account is signed in.`),
  emptyRepository: (repository: string) =>
    plain("empty-repository", `${repository} has no branch on GitHub yet, so there is nothing to open a pull request against. Push the project's main there first, then try again.`),
  archived: (repository: string) => plain("archived", `${repository} is archived on GitHub, so nothing can be pushed there. Its owner can unarchive it in the repository's settings.`),
  noSquash: (repository: string) =>
    plain("no-squash", `${repository} does not allow squash merging, and Crew merges a pull request as one commit. Turn it on in the repository's settings on GitHub, under Pull Requests.`),
  noPush: (repository: string) =>
    plain("no-push", `The account \`gh\` is signed in with may not push to ${repository}. Ask its owner for write access, or make a fork the project's origin with \`gh repo fork --remote\`.`),
  noMerge: (repository: string) => plain("no-merge", `The account \`gh\` is signed in with may not merge in ${repository}. The pull request stays open and its maintainer decides.`),
  baseNotPushed: (commits: number, main: string, base: string) =>
    plain(
      "base-not-pushed",
      `The branch stands on ${commits} ${commits === 1 ? "commit" : "commits"} of the local ${main} that GitHub's ${base} does not have, and a pull request would show them too. Push ${main} first, then try again.`,
    ),
  noChanges: (base: string) => plain("no-changes", `The branch changes nothing against ${base} on GitHub, so there is nothing to open a pull request for.`),
  branchMoved: (branch: string) =>
    plain(
      "branch-moved",
      `The branch ${branch} on GitHub has commits Crew did not push, and Crew does not push over them. Take them into the work or remove them on GitHub, then try again.`,
    ),
  gitFailed: (doing: string, said: string) => plain("git-failed", `git could not ${doing}: ${sentence(said || "it gave no reason")}`),
  alreadyMerged: (mergeCommit: string | null, shown: boolean): Refusal => ({
    ok: false,
    reason: "already-merged",
    mergeCommit,
    shown,
    text: shown ? "The pull request is merged already." : "The pull request is merged already, at another version than this one. Look at it on GitHub before going on.",
  }),
  closed: () => plain("closed", "The pull request was closed on GitHub without merging. Reopen it there to go on with it, or discard the work."),
  headMoved: () => plain("head-moved", "The pull request has moved on to another version than this one. Nothing was merged; look at the new version first."),
  draft: () => plain("draft", "The pull request is a draft on GitHub. Mark it as ready for review there, then try again."),
  conflict: (base: string) => plain("conflict", `The pull request conflicts with ${base}. A new version has to solve that, with GitHub's ${base} in it.`),
  checksFailed: (checks: Check[]): Refusal => ({
    ok: false,
    reason: "checks-failed",
    checks,
    text: `${checks.length === 1 ? "A check" : `${checks.length} checks`} on the pull request did not pass: ${names(checks)}. Fix the cause in a new version, or run the check again on GitHub.`,
  }),
  checksRunning: (checks: Check[]): Refusal => ({
    ok: false,
    reason: "checks-running",
    checks,
    text: `${checks.length === 1 ? "A check" : `${checks.length} checks`} on the pull request ${checks.length === 1 ? "is" : "are"} still running: ${names(checks)}. It can merge when ${checks.length === 1 ? "it passes" : "they pass"}.`,
  }),
  checksNotStarted: () =>
    plain("checks-not-started", "The pull request changed a moment ago and no check has reported on it yet. If none does within two minutes, Crew takes it that the repository has none."),
  reviewRequired: (asked: boolean) =>
    plain(
      "review-required",
      asked ? "A reviewer asked for changes on the pull request. Answer them on GitHub and have it approved, then try again." : "GitHub wants an approving review before this merges. Ask for one on the pull request, then try again.",
    ),
  behind: (base: string) => plain("behind", `GitHub merges only a branch that is up to date with ${base}, and this one is behind it. A new version needs GitHub's ${base} in it.`),
  blocked: () =>
    plain("blocked", "A rule of the repository holds this merge back, and GitHub does not say which to `gh`. The pull request's page on GitHub names it, by the merge button."),
  undecided: () => plain("undecided", "GitHub is still working out whether the pull request can merge. Try again in a minute."),
  notShown: () => plain("not-shown", "The branch is pushed, and GitHub's page of the pull request does not show the new version yet. Try again in a minute."),
  hostRefused: (doing: string, said: string) => plain("host-refused", `GitHub refused to ${doing}: ${sentence(said || "it gave no reason")}`),
  network: (host: string) => plain("network", `${host} could not be reached. Check the internet connection, then try again.`),
  rateLimit: () => plain("rate-limit", "GitHub takes no more requests from this account for now. Try again within the hour."),
  unreadable: (what: string, said: string) => plain("unreadable", `Crew could not read ${what} from GitHub: ${sentence(said || "it gave no reason")} Nothing is taken as passed; try again.`),
  unconfirmed: () => plain("unconfirmed", "GitHub did not confirm the merge, and it may have gone through. Look at the pull request on GitHub, or try again: it is not merged twice."),
};
