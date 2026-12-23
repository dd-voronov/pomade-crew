import type { LocalLanding } from "./localLand";

/** One task's approved work, as a host that lands it itself is given it. */
export type HostLand = {
  repoDir: string;
  branch: string;
  /** The branch it goes into, by name. */
  into: string;
  /** The approved version: the commit `branch` stands at. */
  head: string;
  /** The task's title. */
  title?: string;
  /** The commit's message as the checked story gives it; without a story the host writes one. */
  message?: string;
};

/** Work the host landed as a commit of its own: `head` with its history is in `sha`, and in no parent of it. */
export type HostLanded = LocalLanding & { head: string };

/**
 * Lands local work by the host's own hand (`HostCapabilities.landing`), as
 * one commit that does not have the branch's commits as parents. So git's
 * ancestry can't tell that the branch is in, and the host says it: each
 * reading of what merged (`WorkspaceService`) asks `landed` beside git.
 */
export type HostLanding = {
  /**
   * Lands it once, however often it is asked: work that is in already, by
   * an earlier try a crash cut off too, answers with the commit it is in as.
   * Throws the reason when it did not land; nothing in the repository
   * changed then.
   */
  land: (work: HostLand) => Promise<LocalLanding>;
  /** What the host landed that is on the main line now; each `head` is a commit the repository holds. */
  landed: (repoDir: string) => Promise<HostLanded[]>;
};
