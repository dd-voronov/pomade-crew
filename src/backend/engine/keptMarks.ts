// What the Owner did with a piece of kept work: deleted it for good, or had it brought back. A file for each, by the
// commit it is kept as, which no other work has: `Apps/pomade-crew/kept-work/<commit>.json`. It lies beside the engines'
// data, whose record names the same commits and makes a hidden name that is gone anew at a start.

import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

import { whenThere, writeWhole } from "../taskFiles.ts";

export type KeptMark = { did: "deleted" } | { did: "back"; branch: string };

export type KeptMarks = {
  of: (commit: string) => KeptMark | undefined;
  put: (commit: string, mark: KeptMark) => void;
  /** Puts back what was marked before. */
  undo: (commit: string, before: KeptMark | undefined) => void;
};

export function keptMarks(workspace: string): KeptMarks {
  const folder = join(workspace, "Apps/pomade-crew/kept-work");
  const fileOf = (commit: string): string => join(folder, `${commit}.json`);
  const put = (commit: string, mark: KeptMark): void => {
    mkdirSync(folder, { recursive: true });
    writeWhole(fileOf(commit), `${JSON.stringify({ format: 1, ...mark }, null, 2)}\n`);
  };
  return {
    of(commit) {
      const text = whenThere(() => readFileSync(fileOf(commit), "utf8"));
      if (text === undefined) return undefined;
      try {
        const { did, branch } = JSON.parse(text) as { did?: unknown; branch?: unknown };
        if (did === "deleted") return { did };
        return did === "back" && typeof branch === "string" ? { did, branch } : undefined;
      } catch {
        // What can't be understood hides no work.
        return undefined;
      }
    },
    put,
    undo: (commit, before) => (before ? put(commit, before) : rmSync(fileOf(commit), { force: true })),
  };
}
