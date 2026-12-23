// Which folders hold the private files a task's branch is compared with.

import { join, sep } from "node:path";

import type { TaskRecord } from "../../tasks/record.ts";
import { OWN_SESSIONS } from "../engine/ownFolders.ts";
import type { ComparedFolder } from "./originals.ts";

/** Everything Crew keeps in the workspace: the cards and the tasks. */
const CREW_FILES = "Apps/pomade-crew";
/** In it: the engines' data, and the working copies the branches themselves are checked out in. */
const ENGINE_FILES = "engine";

/**
 * The project's `private/`, the workspace's `Knowledge/`, and Crew's own files. A project or a workspace may have
 * none of the first two. Two kinds of Crew's files are no originals: the pictures of this task's own cards, which
 * its crewmate took from its branch to show them, and the instructions every crewmate is given, which are Crew's
 * public text.
 */
export function privateFoldersOf(workspace: string, { id, repoDir }: Pick<TaskRecord, "id" | "repoDir">): ComparedFolder[] {
  const isOwnPicture = ([top, , card, file]: string[]): boolean => top === "cards" && file !== undefined && card?.startsWith(`card-${id}-`) === true;
  const isInstructions = ([top, , , file]: string[]): boolean => top === "tasks" && file === "crewmate.md";
  return [
    ...(repoDir !== undefined ? [{ path: join(workspace, repoDir, "private"), mayBeMissing: true }] : []),
    { path: join(workspace, "Knowledge"), mayBeMissing: true },
    {
      path: join(workspace, CREW_FILES),
      leaves: (path) => {
        // Both ways the crew works have the same folders below their own.
        const parts = path.split(sep).filter((part, index) => index > 0 || part !== OWN_SESSIONS);
        return isOwnPicture(parts) || isInstructions(parts);
      },
      without: [ENGINE_FILES],
    },
  ];
}
