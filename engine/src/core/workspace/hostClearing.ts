/** A task's branch, as the host is given it to look through. */
export type HostClearing = {
  taskId: string;
  repoDir: string;
  /** Where the branch is checked out. */
  worktreeDir: string;
  branch: string;
  /** Whether its commits are to be sent where the project lives, each of them. */
  published: boolean;
  /** The branch of a team lead it goes into, for work of its crew; absent, it goes where the project's work goes. */
  into?: string;
  /** Open work of a crew stands on this branch, so its history has to stay as it is. */
  hasCrew?: true;
};

/**
 * The host's look at a task's branch before a version of it is fixed: before
 * a review reads it, its story names it and its merge card offers it
 * (`HostCapabilities.clearing`). The host may commit on the branch, so that
 * what is reviewed and shown is what lands. Answers with what the crewmate is
 * told of that, if anything; throws the reason when the branch cannot be
 * shown as it is.
 */
export type ClearVersion = (work: HostClearing) => Promise<string | undefined>;
