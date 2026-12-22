// A made-up GitHub for tests: bare repositories on disk, a stand-in `gh` in front of them (`gh.mjs`), and a
// repository whose remotes read as GitHub's addresses while git reaches the disk. Nothing leaves the computer.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const GH = fileURLToPath(new URL("gh.mjs", import.meta.url));

export type StandInRepository = {
  bare: string;
  isFork: boolean;
  isArchived: boolean;
  squashMergeAllowed: boolean;
  viewerPermission: string;
  defaultBranchRef: { name: string };
  parent: { id: string; name: string; owner: { id: string; login: string } } | null;
};

export type StandInPull = { number: number; title: string; body: string; state: string; isDraft: boolean; headRefOid: string; from: string; mergeCommit: { oid: string } | null; updatedAt: string };

export type StandInState = {
  /** The hosts other than github.com it is signed in to. */
  hosts: string[];
  repositories: Record<string, StandInRepository>;
  pulls: Record<string, StandInPull[]>;
  /** Every pull request's `statusCheckRollup`, as gh prints one. */
  checks: unknown;
  updatedAt: string;
  outage?: "signed-out" | "bad-token" | "offline" | "refused" | "rate-limit";
  /** The two words of a command that never answers. */
  hang?: string;
  review?: "" | "APPROVED" | "REVIEW_REQUIRED" | "CHANGES_REQUESTED";
  mergeState?: string;
  /** How many reads answer that GitHub is still working the merge out. */
  undecidedReads?: number;
  /** How many reads of a pull request still show its version before the last push. */
  lateReads?: number;
  refuseCreate?: string;
  /** GitHub does it, and its answer is lost. */
  loseCreate?: boolean;
  loseMerge?: boolean;
  /** How long the answer to a merge takes once GitHub has done it. */
  slowMergeMs?: number;
  refuseMerge?: string;
  baseMovedTimes?: number;
  /** A commit somebody else pushes just before the merge arrives. */
  beforeMerge?: string;
};

export type StandInGitHub = {
  /** Holds `gh` alone: first on the `PATH` of what is tested. */
  bin: string;
  read(): StandInState;
  set(change: { [Key in keyof StandInState]?: StandInState[Key] | undefined }): void;
  /** Every command line `gh` was given. */
  calls(): string[][];
  /** Adds a repository, empty or a copy of another's, or changes one, and lets `repo` reach it by its GitHub address. */
  addRepository(name: string, repository?: Partial<StandInRepository> & { copyOf?: string }): string;
};

export const gitHubAddress = (name: string): string => `https://github.com/${name}.git`;

/** `folder` is an empty one; `repo` is the repository whose git config is told where the addresses lead. */
export function createStandInGitHub(folder: string, repo: string): StandInGitHub {
  const bin = join(folder, "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "gh"), `#!/bin/sh\nexec "${process.execPath}" "${GH}" "${folder}" "$@"\n`, { mode: 0o755 });
  const file = join(folder, "state.json");
  const read = (): StandInState => JSON.parse(readFileSync(file, "utf8")) as StandInState;
  const set: StandInGitHub["set"] = (change) => writeFileSync(file, JSON.stringify({ ...read(), ...change }, null, 2));
  writeFileSync(file, JSON.stringify({ hosts: [], repositories: {}, pulls: {}, checks: [], updatedAt: "2026-01-05T10:00:00Z" } satisfies StandInState));
  writeFileSync(join(folder, "calls.jsonl"), "");
  return {
    bin,
    read,
    set,
    calls: () =>
      readFileSync(join(folder, "calls.jsonl"), "utf8")
        .split("\n")
        .filter((line) => line !== "")
        .map((line) => JSON.parse(line) as string[]),
    addRepository(name, { copyOf, ...given } = {}) {
      const { repositories } = read();
      const bare = join(folder, "remotes", `${name}.git`);
      if (!existsSync(bare)) execFileSync("git", copyOf === undefined ? ["init", "-q", "--bare", "-b", "main", bare] : ["clone", "-q", "--bare", repositories[copyOf]?.bare ?? copyOf, bare]);
      execFileSync("git", ["-C", repo, "config", `url.${bare}.insteadOf`, gitHubAddress(name)]);
      repositories[name] = { bare, isFork: false, isArchived: false, squashMergeAllowed: true, viewerPermission: "ADMIN", defaultBranchRef: { name: "main" }, parent: null, ...given };
      set({ repositories });
      return bare;
    },
  };
}
