// What holds a run of the First Mate's that may read files. Two things, each for what the other cannot do:
//   - The macOS sandbox around Claude Code itself keeps the closed folders shut, whatever tool or link leads there, and
//     has nothing in the workspace written. The kernel holds it, so no word in a file or a message opens it.
//   - Claude Code's own permissions refuse every path outside the workspace, and the login's folder in it. The sandbox can't:
//     Claude Code reads its program and its login there itself.
// It has three tools, all of which only read: no shell, no web, no program of the Owner's.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { Group } from "../../groups/api.ts";
import type { Claude } from "../claudeOnce.ts";
import { isInside, realOf } from "../engine/readOnlyFolders.ts";
import { whenThere } from "../taskFiles.ts";

const TOOLS = "Read,Glob,Grep";
const SANDBOX = "/usr/bin/sandbox-exec";

/** The folder it is in, those in it that stay shut, and single files in those that are open all the same; all by where they lie. */
export type Reading = { workspace: string; closed: readonly string[]; open?: readonly string[] };

/** The names in a folder; none when it is not there or cannot be looked at. */
function namesIn(folder: string): string[] {
  try {
    return readdirSync(folder);
  } catch {
    return [];
  }
}

/** The working copies that git made of a project, wherever they lie: its insides once more. */
const copiesOf = (project: string): string[] => {
  const folder = join(project, ".git/worktrees");
  return namesIn(folder).flatMap((name) => {
    const file = whenThere(() => readFileSync(join(folder, name, "gitdir"), "utf8"))?.trim();
    return file ? [dirname(file)] : [];
  });
};

/** Where the groups' projects lie, with the working copies of each. */
export function projectFolders(workspace: string, groups: readonly Group[]): string[] {
  const projects = groups.flatMap(({ projects }) => projects.map(({ root }) => realOf(join(workspace, root))));
  return [...projects, ...projects.flatMap(copiesOf).map(realOf)];
}

/**
 * What a run in this workspace may read. Shut are the projects of the groups with their working copies, Crew's own data, in which
 * the crew's conversations and copies lie, and each agent's folder with its conversations. Undefined where nothing can hold it.
 */
export function readingOf(workspace: string, groups: readonly Group[], platform: NodeJS.Platform = process.platform): Reading | undefined {
  if (platform !== "darwin") return undefined;
  const agents = namesIn(join(workspace, "Agents")).map((name) => join(workspace, "Agents", name));
  return { workspace: realOf(workspace), closed: [...new Set([...projectFolders(workspace, groups), ...[join(workspace, "Apps/pomade-crew"), ...agents].map(realOf)])] };
}

/** The folders between a file and the workspace. */
const foldersOver = (path: string, workspace: string): string[] => {
  const folder = dirname(path);
  return isInside(workspace, folder) && folder !== workspace ? [folder, ...foldersOver(folder, workspace)] : [];
};

const quoted = (path: string): string => `"${path.replace(/[\\"]/g, "\\$&")}"`;

/** The last rule that fits wins. All paths are real ones: the sandbox judges a file by where it lies, whatever link led to it. */
export function readingProfile({ workspace, closed, open = [], login }: Reading & { login: string }): string {
  return [
    "(version 1)",
    "(allow default)",
    `(deny file-write* (subpath ${quoted(workspace)}))`,
    ...closed.map((path) => `(deny file-read* (subpath ${quoted(path)}))`),
    // The way to an open file can be looked up, not listed.
    ...[...new Set(open.flatMap((path) => foldersOver(path, workspace)))].map((path) => `(allow file-read-metadata (literal ${quoted(path)}))`),
    ...open.map((path) => `(allow file-read* (literal ${quoted(path)}))`),
    // Claude Code needs its login, not the conversations beside it.
    `(allow file-read* file-write* (subpath ${quoted(login)}))`,
    `(deny file-read* (subpath ${quoted(join(login, "projects"))}) (literal ${quoted(join(login, "history.jsonl"))}))`,
    // Where keys are kept.
    '(deny file-read-data (regex #"/\\.env[^/]*$"))',
    "",
  ].join("\n");
}

/** A path as a rule of Claude Code's names it: from the root of the disk, with nothing in it read as a pattern. */
const ruled = (path: string): string => `Read(/${path.replace(/[\\*?[\]{}!()]/g, "\\$&")}/**)`;

/** Claude Code with its arguments as it runs under the lock. */
export function locked({ program, env }: Claude, args: readonly string[], { workspace, closed, open = [], login: named }: Reading & { login: string }): { claude: Claude; args: string[]; cwd: string } {
  const login = realOf(named);
  // A refusal of Claude Code's beats every yes, so a folder with an open file in it is the sandbox's alone to shut.
  const refused = closed.filter((path) => [workspace, ...open].every((inside) => !isInside(path, inside)));
  const settings = { autoMemoryEnabled: false, permissions: { defaultMode: "dontAsk", deny: [ruled(login), ...refused.map(ruled)] } };
  return { claude: { program: SANDBOX, env }, args: ["-p", readingProfile({ workspace, closed, open, login }), program, ...args, "--tools", TOOLS, "--settings", JSON.stringify(settings)], cwd: workspace };
}
