
/**
 * The first mate's two reads of a project's folder (docs/axi-commands.md,
 * "The first mate's commands"): one file, and a search of names and text.
 * Both only read, and only inside the folder: every path is taken to its
 * real location, links included, before anything is opened, and a search
 * never follows a link. Each answer is bounded, so a large file or folder
 * costs a capped answer and says how to narrow it.
 */

/** Lines and characters one read prints at most. */
export const READ_MAX_LINES = 2_000;
export const SEARCH_MAX_RESULTS = 100;
/** Folders a search never enters: version control's own store and installed packages. */
export const SEARCH_SKIPPED_FOLDERS: readonly string[] = [".git", "node_modules"];

