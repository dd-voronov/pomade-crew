// The repo on disk as the frame's file source.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

import type { FileSource } from "./records.ts";

/** Finder's folder metadata, which a checkout on macOS can hold anywhere. */
const IGNORED = new Set([".DS_Store"]);

export function diskFiles(root: string): FileSource {
  return {
    read(path) {
      const full = join(root, path);
      return existsSync(full) ? readFileSync(full, "utf8") : undefined;
    },
    list(dir) {
      const full = join(root, dir);
      if (!existsSync(full)) return [];
      return readdirSync(full, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && !IGNORED.has(entry.name))
        .map((entry) => relative(root, join(entry.parentPath, entry.name)).split("\\").join("/"))
        .sort();
    },
  };
}
