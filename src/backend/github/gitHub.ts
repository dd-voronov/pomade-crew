// GitHub for a project whose work lands as pull requests: `gh` for the pull request, git for the branch.
// Every function answers a value or a typed refusal with a sentence (`refusals.ts`); none throws for what
// GitHub, git or the network do.

import { branchOf, versionsOf } from "./branch.ts";
import { mainBranchOf } from "./mainBranch.ts";
import { type Clock, pullRequestsOf } from "./pullRequest.ts";
import type { Answer } from "./refusals.ts";
import { type Place, placeOf } from "./repository.ts";
import { type RunnerOptions, runnerOf } from "./run.ts";

export type GitHubProject = { place: Place; branch: ReturnType<typeof branchOf>; main: ReturnType<typeof mainBranchOf>; pullRequests: ReturnType<typeof pullRequestsOf> };

export type GitHub = {
  /** A project's GitHub, after the checks that come before anything is pushed. `repo` is its main folder. */
  project(repo: string): Promise<Answer<{ project: GitHubProject }>>;
  /** What the repository itself knows of the versions Crew made. */
  versions(repo: string): ReturnType<typeof versionsOf>;
};

export type GitHubOptions = RunnerOptions & Partial<Clock>;

export function gitHubOf({ now = Date.now, sleep = (ms) => new Promise((done) => setTimeout(done, ms)), ...options }: GitHubOptions = {}): GitHub {
  const runner = runnerOf(options);
  return {
    versions: (repo) => versionsOf(runner, repo),
    async project(repo) {
      const found = await placeOf(runner, repo);
      if (!found.ok) return found;
      const { place } = found;
      return { ok: true, project: { place, branch: branchOf(runner, repo, place), main: mainBranchOf(runner, repo, place), pullRequests: pullRequestsOf(runner, repo, place, { now, sleep }) } };
    },
  };
}
