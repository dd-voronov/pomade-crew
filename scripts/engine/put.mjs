// Puts a made tree into `engine/`: only the files that differ are written, so a build or a test run keeps its caches.

import { chmodSync, copyFileSync, mkdirSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

import { differences, ENGINE } from "./tree.mjs";

export function putTree(made) {
  const changes = differences(made, ENGINE);
  for (const { path, how } of changes) {
    const to = join(ENGINE, path);
    if (how === "not from the script") {
      rmSync(to);
      continue;
    }
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(join(made, path), to);
    chmodSync(to, statSync(join(made, path)).mode & 0o111 ? 0o755 : 0o644);
  }
  return changes.length;
}
