// Crew's stand-in for the in-place work types the ported repair briefs read from upstream
// `src/shared/routingPolicy.ts`, which upstream derives from a zod schema of a task's shape.

import type { FetchFailure, FolderNoticed, FolderRefreshCause, StatusFailure } from "./folderRefresh.ts";

/** The facts of a folder a merge left behind. */
export type InPlaceFacts = {
  branch?: string;
  reach?: string;
  remote?: string;
  cause: FolderRefreshCause;
  fetch?: FetchFailure;
  status?: StatusFailure;
  after?: string;
  noticed?: FolderNoticed;
  started_in?: string;
};

/** The facts of a pull request an abandoned task could not close. */
export type InPlacePull = {
  pull: { number: number; label: string; url?: string; branch?: string; problem?: string };
  after?: string;
  after_id: string;
};
