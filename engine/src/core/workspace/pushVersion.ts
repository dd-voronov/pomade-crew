import { git } from "./git";

/** Longer than a fetch has: a first push takes all the branch's pictures. */
const PUSH_TIMEOUT_MS = 5 * 60_000;

/** The version of a branch the app sent last, kept in the project: what a rebuilt branch may replace there. */
const SENT_REF_PREFIX = "refs/infinitary/sent/";

/** What came of sending a version. `reason` is for the crewmate whose branch it is. */
export type SentVersion = { sent: true } | { sent: false; reason: string };

/**
 * Sends one version of a task's branch where the project lives, for a host
 * whose crewmates push nothing themselves (`HostCapabilities.pushes`).
 * `there` is where the branch stands on the host, undefined for one that is
 * not there. Only exactly that is replaced, and only by a version that has
 * it in its history or in place of one the app sent itself, as a rebase
 * leaves it; commits anybody else added are never overwritten. A push git
 * cut off is asked again by the next call, which finds the version there or
 * sends it.
 */
export async function pushVersion(input: {
  dir: string;
  branch: string;
  head: string;
  there: string | undefined;
}): Promise<SentVersion> {
  const { dir, branch, head, there } = input;
  const sentRef = `${SENT_REF_PREFIX}${branch}`;
  const known = there !== undefined && there !== "";
  if (known && there !== head) {
    const sent = await git(dir, ["rev-parse", "--verify", "--quiet", sentRef]).catch(() => "");
    const builtOn = await git(dir, ["merge-base", "--is-ancestor", there, head]).then(
      () => true,
      () => false,
    );
    if (!builtOn && sent !== there)
      return {
        sent: false,
        // i18n-exempt: a tool refusal served to the crewmate
        reason: `${branch} has commits where the project lives (${there.slice(0, 7)}) that yours does not have, and the app did not send them. Bring them in: git fetch, then merge that version into your branch, and call this again.`,
      };
  }
  if (there !== head) {
    const remote = await remoteOf(dir, branch);
    await git(
      dir,
      [
        "push",
        "--quiet",
        "--no-follow-tags",
        `--force-with-lease=refs/heads/${branch}:${there ?? ""}`,
        remote,
        `${head}:refs/heads/${branch}`,
      ],
      { env: { GIT_TERMINAL_PROMPT: "0" }, timeoutMs: PUSH_TIMEOUT_MS },
    );
  }
  await git(dir, ["update-ref", sentRef, head]);
  return { sent: true };
}

/** The remote the branch is bound to: a task's own, else the project's. */
async function remoteOf(dir: string, branch: string): Promise<string> {
  for (const key of ["pushRemote", "remote"]) {
    const name = await git(dir, ["config", "--get", `branch.${branch}.${key}`]).catch(() => "");
    if (name) return name;
  }
  return "origin";
}
