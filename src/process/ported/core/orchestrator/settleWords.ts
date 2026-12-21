import {
  type FolderNoticed,
  type FolderRefreshCause,
  folderRefreshWords,
} from "@shared/folderRefresh";
import { forgePlace } from "@shared/forge";
import type { TaskRecord } from "../../../local/core/storage/taskRecords.ts";
import type { RepoRegistry } from "../../../local/core/workspace/repoRegistry.ts";
import { FOLDER_REPAIR_TITLE, PULL_REPAIR_TITLE } from "./intentBrief";


/** A discard that closed the task, then what became of its pull request, when it had one. */
export function discardedText(pullRequest = ""): string {
  return `Discarded.${pullRequest ? ` ${pullRequest}` : ""}`;
}

export function decisionDropRefusal(key: string): string {
  return `Task ${key} is a decision, not crew work, so there is nothing to drop.`;
}


/**
 * A discard's refusal over work that never merged, served to the first mate
 * alone: the captain's own discard passes it. `keepMode` names the merge
 * that keeps the work instead; a review has none, since its working copy
 * delivers nothing.
 */
export function unlandedWorkText(
  task: { key: string; title: string },
  work: { dirty: boolean; unlandedCommits: number },
  keepMode: "merge-pr" | "land" | undefined,
): string {
  const parts = [
    work.unlandedCommits > 0
      ? `${work.unlandedCommits} ${work.unlandedCommits === 1 ? "commit" : "commits"}`
      : "",
    work.dirty ? "uncommitted edits" : "",
  ].filter(Boolean);
  const merge =
    keepMode === undefined
      ? ""
      : // i18n-exempt: the discard's refusal served to the first mate, not shown to a person
        `, or ${keepMode === "merge-pr" ? "merge the pull request" : "merge the branch"} instead`;
  return `Cannot discard ${task.key} "${task.title}" without confirm: ${parts.join(" and ")} that were never merged. Discard with confirm to abandon ${parts.length === 1 ? "it" : "them"}${merge}.`;
}

/**
 * A merge whose project folder the host could not bring up to date
 * (INF-549): why, in plain words, and the task that does it - filed now, or
 * already standing for the project.
 */
export function folderNotUpdatedText(
  cause: FolderRefreshCause,
  repair: { key: string; filed: boolean } | undefined,
): string {
  const why = `Merged, but your project's folder was not brought up to date: ${folderRefreshWords(cause)}.`;
  if (!repair) return why;
  return repair.filed
    ? `${why} Crew started ${repair.key} "${FOLDER_REPAIR_TITLE}" to do it.`
    : `${why} ${repair.key} "${FOLDER_REPAIR_TITLE}" is already doing it.`;
}

/**
 * Work refused because the project's folder is missing (INF-572): the
 * folder, what could not happen, and the task that brings it back - filed
 * now, or already standing for the project.
 */
export function folderMissingText(
  folder: string,
  noticed: FolderNoticed,
  repair: { key: string; filed: boolean } | undefined,
): string {
  const what =
    noticed === "land"
      ? "nothing can be merged into it"
      : noticed === "branch-home"
        ? "the task's branch cannot come to it from the computer it runs on"
        : "this task cannot start on this computer";
  const why = `Your project's folder ${folder} is missing, so ${what}.`;
  if (!repair) return why;
  return repair.filed
    ? `${why} Crew started ${repair.key} "${FOLDER_REPAIR_TITLE}" to bring it back.`
    : `${why} ${repair.key} "${FOLDER_REPAIR_TITLE}" is already bringing it back.`;
}

/**
 * The task the host files for a pull request an abandoned task could not
 * close (INF-549's sibling): filed now, or already standing for it. Said
 * after what the host answered.
 */
export function pullLeftOpenText(repair: { key: string; filed: boolean }): string {
  return repair.filed
    ? `Crew started ${repair.key} "${PULL_REPAIR_TITLE}" to close it.`
    : `${repair.key} "${PULL_REPAIR_TITLE}" is already closing it.`;
}

/**
 * What became of started work the first mate closed without the captain's
 * click (INF-547), from the close's own reason: the word the first mate's
 * note leads with and the one Activity's line for a drop opens with.
 */
export type ClosedWithoutClick = "merged" | "released" | "finished" | "dropped";

/** The close reasons a first mate's closing sentence rides, by what they mean. */
export function closedWithoutClick(reason: string): ClosedWithoutClick | undefined {
  if (reason === "merged" || reason === "landed") return "merged";
  if (reason === "released") return "released";
  if (reason === "finished") return "finished";
  if (reason === "discarded" || reason === "cancelled") return "dropped";
  return undefined;
}


/**
 * Where the task's project lives, in the person's words ("GitHub", "GitLab",
 * a host's address); `unnamed` when its repository names no host.
 */
export function placeOf(
  repos: RepoRegistry,
  record: TaskRecord | undefined,
  unnamed = "the project's host",
): string {
  const repo = record?.repoId ? repos.get(record.repoId) : undefined;
  return (
    (repo?.host ? forgePlace({ kind: repo.host.kind, host: repo.host.name }) : null) ?? unnamed
  );
}

/**
 * The task's pull request by its number, in the host's own words: the
 * label the forge recorded for it (`#N`, `!N`), else `#N`.
 */
export function changeName(record: TaskRecord | undefined, number: number | undefined): string {
  // A pushed branch with no pull request of its own (docs/forge.md, "Batches of your own").
  if (number === undefined) return "its pushed branch";
  const delivery = record?.delivery;
  return delivery?.prNumber === number && delivery.changeLabel
    ? delivery.changeLabel
    : `#${number}`;
}

