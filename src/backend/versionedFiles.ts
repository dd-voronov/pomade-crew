// Texts of the Owner's in the workspace that several hands write: each is read with its version, and written only over
// the version its writer has read.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { whenThere, writeWhole } from "./taskFiles.ts";

/** `path` is relative to the workspace; `text` and `version` are null while there is no file. */
export type VersionedText = { path: string; text: string | null; version: string | null };

export type VersionedFiles = {
  read: (path: string) => VersionedText;
  /** Writes whatever is there. */
  put: (path: string, text: string) => VersionedText;
  /** Writes over the version named; undefined when the file is at another one. */
  write: (path: string, text: string, version: string | null) => VersionedText | undefined;
};

export function versionedFiles(workspace: string): VersionedFiles {
  const read = (path: string): VersionedText => {
    const text = whenThere(() => readFileSync(join(workspace, path), "utf8")) ?? null;
    return { path, text, version: text === null ? null : createHash("sha256").update(text).digest("hex").slice(0, 16) };
  };
  const put = (path: string, text: string): VersionedText => {
    const file = join(workspace, path);
    mkdirSync(dirname(file), { recursive: true });
    writeWhole(file, text);
    return read(path);
  };
  return { read, put, write: (path, text, version) => (read(path).version === version ? put(path, text) : undefined) };
}
