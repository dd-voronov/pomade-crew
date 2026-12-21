import type { FolderRefreshCause as CrewFolderRefreshCause } from "../../local/shared/folderRefresh.ts";
export type FolderRefreshCause = CrewFolderRefreshCause;

import type { FolderNoticed as CrewFolderNoticed } from "../../local/shared/folderRefresh.ts";
export type FolderNoticed = CrewFolderNoticed;

import type { FetchFailure as CrewFetchFailure } from "../../local/shared/folderRefresh.ts";
export type FetchFailure = CrewFetchFailure;
import type { StatusFailure as CrewStatusFailure } from "../../local/shared/folderRefresh.ts";
export type StatusFailure = CrewStatusFailure;

/** Each cause in the words a person reads, after "could not be brought up to date: ". */
export function folderRefreshWords(cause: FolderRefreshCause): string {
  switch (cause) {
    case "missing":
      return "it is missing";
    case "no-origin":
      return "it does not know where the project lives";
    case "no-default-branch":
      return "where the project lives does not name its default branch";
    case "dirty":
      return "it has edits that are not committed";
    case "detached":
      return "it is not on a branch";
    case "other-branch":
      return "it is on another branch than the branch work goes into";
    case "fetch-failed":
      return "fetching from where the project lives failed or timed out";
    case "no-remote-branch":
      return "the branch work goes into could not be read from where the project lives";
    case "diverged":
      return "the branch work goes into has commits that are not where the project lives";
    case "changed":
      return "it changed while it was being brought up to date";
    case "fast-forward-refused":
      return "git refused to move the branch work goes into forward";
    case "unreadable":
      return "git could not read it";
  }
}
