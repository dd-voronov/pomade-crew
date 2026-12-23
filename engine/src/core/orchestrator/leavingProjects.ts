import type { RepoView } from "@shared/repos";
import type { TaskRecord } from "../storage/taskRecords";
import type { RepoRegistry } from "../workspace/repoRegistry";
import type { CrewCore } from "./crewCore";
import { waitFor } from "./folderProjectWork";

/**
 * A project the host's list no longer gives this crew (`HostProjects.closed`),
 * which stays here while tasks are planned or at work in it: those at work end
 * with the first mate they have, their reviews and parts included, and nothing
 * new starts.
 */

/** Why no new work starts there, a sentence with the project's name. */
export function leavingWords(
  repos: Pick<RepoRegistry, "hostProjects">,
  repo: RepoView | undefined,
): string | undefined {
  if (!repo || repo.kind === "personal") return undefined;
  const why = repos.hostProjects?.closed(repo.path);
  return why === undefined ? undefined : `${repo.name} takes no new work. ${why}`;
}

/** Whether a start waits there. One somebody asked for is refused with the reason. */
export function heldForLeaving(
  core: CrewCore,
  before: TaskRecord,
  asked: boolean,
  ignoreAsk: boolean,
): boolean {
  const repo = before.repoId ? core.options.repos.get(before.repoId) : undefined;
  const words = leavingWords(core.options.repos, repo);
  if (words === undefined) return false;
  const parent = before.parentId ? core.options.tasks.get(before.parentId) : undefined;
  if (parent?.status === "active") return false;
  if (asked) throw new Error(words);
  return waitFor(core, before, ignoreAsk, words);
}
