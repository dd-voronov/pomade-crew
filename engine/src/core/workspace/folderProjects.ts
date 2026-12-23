import { realpathSync } from "node:fs";
import { basename, resolve } from "node:path";
import { OwnCoreValue } from "../ownCore";

/**
 * What the host says of a project's folder that has no git repository of its
 * own. With it, such a folder is added as a project of the kind `folder`:
 * nothing is written there, no git runs there, and its tasks work in the
 * folder itself, one at a time, once the person opened it. Without it, a
 * plain folder gets a repository (`RepoRegistry.adopt`).
 */
export type FolderRules = {
  /** Why the folder has no repository of its own, a sentence; undefined when it has one. */
  withoutGit: (path: string) => Promise<string | undefined>;
  /** Why the crew may not work there now, a sentence that says whom to ask; undefined once the person opened it. */
  closed: (path: string) => Promise<string | undefined>;
  /** Who works there beside the crew, a sentence; undefined when nobody does. */
  takenBy: (path: string) => Promise<string | undefined>;
};

/** The folders of this core's projects without git, as its registry reads them. */
const folders = new OwnCoreValue<() => readonly string[]>();

export const nameFolderProjects = (read: () => readonly string[]): void => folders.set(read);

const realPath = (path: string): string => {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
};

/**
 * Stops every git command of the app's in such a folder: git would look
 * upwards and act on whatever repository holds it.
 */
export function refuseGitInFolderProject(dir: string): void {
  const all = folders.get()?.() ?? [];
  if (all.length === 0) return;
  const real = realPath(dir);
  if (all.some((folder) => realPath(folder) === real))
    throw new Error(`${basename(real)} is a project without git; no git command runs there.`);
}
