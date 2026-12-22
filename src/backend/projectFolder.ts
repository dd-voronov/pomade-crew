// What stands in the way of a folder that is to be a project's, by the rules `project.create` of Pomade has for it. It is
// looked at when the card goes up; Pomade looks again at the press.

import { lstatSync, realpathSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";

import { isPomadeFolderPath } from "pomade-kit/protocol";

import type { FolderKind } from "../projects/api.ts";
import { PROBLEMS } from "../projects/texts.ts";
import { whenThere } from "./taskFiles.ts";

/** `workspace` has no symlink in it, and `path` is relative to it. */
export function projectFolderProblem(workspace: string, kind: FolderKind, path: string): string | undefined {
  const folder = join(workspace, path);
  // Where a symlink on the way leads counts, not only the path's own words.
  const away = (there: string): string | undefined => {
    const real = relative(workspace, realpathSync(there));
    if (real === ".." || real.startsWith("../")) return PROBLEMS.outside(path);
    return isPomadeFolderPath(real) ? PROBLEMS.pomades(path) : undefined;
  };
  if (kind === "existing") {
    const there = whenThere(() => statSync(folder));
    if (!there) return PROBLEMS.missing(path);
    return there.isDirectory() ? away(folder) : PROBLEMS.noFolderThere(path);
  }
  if (whenThere(() => lstatSync(folder))) return PROBLEMS.thereAlready(path);
  let above = dirname(folder);
  while (!whenThere(() => statSync(above))) above = dirname(above);
  return statSync(above).isDirectory() ? away(above) : PROBLEMS.underFile(path, relative(workspace, above));
}
