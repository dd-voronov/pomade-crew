// Where a project's work goes on GitHub, and what the account `gh` is signed in with may do there.

import { type Answer, refuse } from "./refusals.ts";
import { outageOf, type Runner, saidIn } from "./run.ts";

export type Repository = { host: string; owner: string; name: string };

export type Place = {
  /** Where the branch is pushed: the project's own remote. */
  from: Repository & { address: string };
  /** Where the pull request is opened: the same repository, or the one `from` is a fork of. */
  into: Repository & { address: string };
  /** The branch it merges into: the default one of `into`. */
  base: string;
  /** Whether the account may merge there. A fork's usually may not: the maintainer decides. */
  mayMerge: boolean;
};

/** `owner/name`, with the host when it is not github.com: as people read it, and as `gh -R` takes it. */
export const nameOf = ({ host, owner, name }: Repository): string => `${host === "github.com" ? "" : `${host}/`}${owner}/${name}`;

const PART = /^[\w.-]+$/;

/** The repository a remote's address names; nothing for a folder, a file or an address of another form. */
export function repositoryAt(address: string): Repository | undefined {
  let host: string;
  let path: string;
  const scp = /^(?:[\w.-]+@)?([\w.-]+):(?!\/\/)(.+)$/.exec(address);
  if (scp) {
    [, host = "", path = ""] = scp;
  } else {
    let url: URL;
    try {
      url = new URL(address);
    } catch {
      return undefined;
    }
    if (!["https:", "ssh:", "git+ssh:"].includes(url.protocol)) return undefined;
    host = url.protocol === "https:" ? url.host : url.hostname;
    path = url.pathname;
  }
  const [owner = "", name = "", ...rest] = path.replace(/^\//, "").replace(/\/$/, "").replace(/\.git$/, "").split("/");
  if (rest.length > 0 || host.startsWith("-") || !PART.test(owner) || !PART.test(name)) return undefined;
  host = host.toLowerCase();
  // GitHub's own hosts for a network that closes port 22, and for the web.
  return { host: ["ssh.github.com", "www.github.com"].includes(host) ? "github.com" : host, owner, name };
}

/** The address of another repository of the same host, reached the way `address` is. */
const siblingAddress = (address: string, from: Repository, { owner, name }: Repository): string => {
  const at = address.lastIndexOf(`${from.owner}/${from.name}`);
  return `${address.slice(0, at)}${owner}/${name}.git`;
};

type Seen = {
  isFork: boolean;
  isArchived: boolean;
  squashMergeAllowed: boolean;
  viewerPermission: string;
  /** Its name is empty while the repository has no branch. */
  defaultBranchRef: { name: string };
  parent: { name: string; owner: { login: string } } | null;
};

function isSeen(value: unknown): value is Seen {
  const seen = value as Partial<Seen> | null;
  return (
    typeof seen?.isFork === "boolean" &&
    typeof seen.isArchived === "boolean" &&
    typeof seen.squashMergeAllowed === "boolean" &&
    typeof seen.viewerPermission === "string" &&
    typeof seen.defaultBranchRef?.name === "string" &&
    (seen.parent === null || (typeof seen.parent?.name === "string" && typeof seen.parent.owner.login === "string"))
  );
}

/** `ADMIN`, `MAINTAIN` and `WRITE` push and merge; `TRIAGE`, `READ` and none do neither. */
const mayWrite = ({ viewerPermission }: Seen): boolean => ["ADMIN", "MAINTAIN", "WRITE"].includes(viewerPermission);

export function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function seen({ gh }: Runner, repo: string, repository: Repository): Promise<Answer<{ seen: Seen }>> {
  const ran = await gh(repo, ["repo", "view", nameOf(repository), "--json", "isFork,isArchived,squashMergeAllowed,viewerPermission,defaultBranchRef,parent"]);
  const outage = outageOf(ran, repository.host);
  if (outage) return outage;
  if (ran.code !== 0) return /Could not resolve to a Repository|HTTP 404/.test(ran.stderr) ? refuse.noRepository(nameOf(repository)) : refuse.unreadable("the repository", saidIn(ran));
  const answer = parsed(ran.stdout);
  return isSeen(answer) ? { ok: true, seen: answer } : refuse.unreadable("the repository", "the answer lacks what Crew asked for");
}

/** The address a remote is written with, before git's own rewrites; the rewritten one when that names no repository. */
async function addressOf({ git }: Runner, repo: string, remote: string): Promise<string> {
  const written = (await git(repo, ["config", "--get", `remote.${remote}.url`])).stdout.trim();
  return repositoryAt(written) ? written : (await git(repo, ["remote", "get-url", remote])).stdout.trim();
}

/** Asks before anything is pushed: is `gh` there and signed in, where does the work go, and may this account send it. */
export async function placeOf(runner: Runner, repo: string): Promise<Answer<{ place: Place }>> {
  const listed = await runner.git(repo, ["remote"]);
  if (listed.code !== 0) return refuse.gitFailed("list the project's remotes", saidIn(listed));
  const remotes = listed.stdout.split("\n").filter((name) => name !== "");
  const remote = remotes.includes("origin") ? "origin" : remotes.length === 1 ? remotes[0] : undefined;
  if (remote === undefined) return refuse.noRemote(remotes);
  const address = await addressOf(runner, repo, remote);
  const own = repositoryAt(address);
  if (!own) return refuse.notGitHub(remote);
  // An address of ssh may name an entry of the person's own ssh settings.
  if (own.host !== "github.com" && !address.startsWith("https:")) own.host = await runner.sshHost(repo, own.host);
  if (own.host !== "github.com") {
    // Asked about a host it does not know, `gh` fails as it does with the network down.
    const ran = await runner.gh(repo, ["auth", "status", "--hostname", own.host, "--json", "hosts"]);
    const outage = outageOf(ran, own.host);
    if (outage) return outage;
    const { hosts } = (parsed(ran.stdout) ?? {}) as { hosts?: Record<string, unknown> };
    if (!hosts?.[own.host]) return refuse.signedOut(own.host);
  }
  const mine = await seen(runner, repo, own);
  if (!mine.ok) return mine;
  if (mine.seen.isArchived) return refuse.archived(nameOf(own));
  if (!mayWrite(mine.seen)) return refuse.noPush(nameOf(own));
  const from = { ...own, address };
  let into = from;
  let target = mine.seen;
  const { parent } = mine.seen;
  if (parent) {
    // What `gh repo set-default` leaves when the person works in the fork itself.
    const chosen = await runner.git(repo, ["config", "--get", `remote.${remote}.gh-resolved`]);
    if (chosen.stdout.trim() !== "base") {
      const upstream: Repository = { host: own.host, owner: parent.owner.login, name: parent.name };
      const theirs = await seen(runner, repo, upstream);
      if (!theirs.ok) return theirs;
      if (theirs.seen.isArchived) return refuse.archived(nameOf(upstream));
      into = { ...upstream, address: siblingAddress(address, own, upstream) };
      target = theirs.seen;
    }
  }
  if (target.defaultBranchRef.name === "") return refuse.emptyRepository(nameOf(into));
  const mayMerge = mayWrite(target);
  if (mayMerge && !target.squashMergeAllowed) return refuse.noSquash(nameOf(into));
  return { ok: true, place: { from, into, base: target.defaultBranchRef.name, mayMerge } };
}
