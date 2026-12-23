import { basename, isAbsolute, resolve } from "node:path";
import { OwnCoreValue } from "../ownCore";

/**
 * Folders the host lets the crew read and nobody of it change: the projects
 * a person added for reading. Without a host's word there are none.
 */
export type ReadOnlyFolders = {
  /** The locked folder that holds an absolute path, links followed, or undefined. */
  lockOf: (path: string) => string | undefined;
  /**
   * The file with the macOS sandbox profile that the shell commands of a
   * session working in `cwd` run under; an empty file is no lock. It is read
   * at each command, so a changed choice holds from the next one on.
   * Undefined where commands run without one.
   */
  shellLock: (cwd: string) => string | undefined;
  /** The folder with the crew shell program, which runs the commands under it. */
  shellPrograms: string;
};

const readOnly = new OwnCoreValue<ReadOnlyFolders>();

export const nameReadOnlyFolders = (folders: ReadOnlyFolders | undefined): void =>
  readOnly.set(folders);

export const readOnlyFolders = (): ReadOnlyFolders | undefined => readOnly.get();

export const lockedFolderOf = (path: string): string | undefined => readOnly.get()?.lockOf(path);

/** Why a session in `cwd` may not write the file `path`, or undefined when it may. */
export function readOnlyRefusal(cwd: string, path: string): string | undefined {
  const folder = lockedFolderOf(isAbsolute(path) ? path : resolve(cwd, path));
  return folder === undefined
    ? undefined
    : // i18n-exempt: a refusal served to an agent's own tool
      `Refused: ${basename(folder)} (${folder}) is read-only for the crew. Read there what you need and change nothing; what should change there, say in your report.`;
}
