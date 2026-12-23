import { realpathSync } from "node:fs";
import { resolve, sep } from "node:path";

/**
 * The Claude Code folder the host names for its accounts, in place of one the
 * core makes beside the terminal's: Crew's own agent folder, which holds a
 * person's instructions, skills and settings beside the login. The core signs
 * in and out there and reads its sessions, and never deletes it. One for the
 * process: every core in it runs on the same login.
 */
let hostFolder: string | undefined;

/** Named once before the first core starts; nothing named leaves the core's own folders. */
export function nameHostClaudeFolder(folder: string | undefined): void {
  hostFolder = folder;
}

export function hostClaudeFolder(): string | undefined {
  return hostFolder;
}

/** The folder itself, wherever a link to it stands. */
function real(folder: string): string {
  try {
    return realpathSync(folder);
  } catch {
    return resolve(folder);
  }
}

export function isHostClaudeFolder(folder: string): boolean {
  return hostFolder !== undefined && real(folder) === real(hostFolder);
}

/** Whether deleting `folder` would take the host's folder with it. */
export function holdsHostClaudeFolder(folder: string): boolean {
  return (
    hostFolder !== undefined &&
    (isHostClaudeFolder(folder) || real(hostFolder).startsWith(`${real(folder)}${sep}`))
  );
}
