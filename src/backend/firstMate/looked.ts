// When the Owner last had each group's screen in front, in the app's machine-local state: what finished later is news.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { whenThere, writeWhole } from "../taskFiles.ts";

const LOOKED_FILE = "first-mate-looked.json";

export type Looked = {
  /** A group never looked at counts from the first start with this file. */
  at: (groupId: string) => number;
  note: (groupId: string) => void;
};

type Saved = { since: number; groups: Record<string, number> };

export function lookedIn(state: string, say: (words: string) => void, now: () => number = Date.now): Looked {
  const file = join(state, LOOKED_FILE);
  let saved: Saved | undefined;
  try {
    const read = JSON.parse(whenThere(() => readFileSync(file, "utf8")) ?? "null") as Partial<Saved> | null;
    if (typeof read?.since === "number" && typeof read.groups === "object") saved = { since: read.since, groups: read.groups };
  } catch (error) {
    say(`${file} cannot be read, so what finished counts from now: ${String(error)}`);
  }
  const put = (next: Saved): Saved => {
    try {
      writeWhole(file, `${JSON.stringify(next)}\n`);
    } catch (error) {
      say(`${file} was not written: ${String(error)}`);
    }
    return next;
  };
  let known = saved ?? put({ since: now(), groups: {} });
  return {
    at: (groupId) => known.groups[groupId] ?? known.since,
    note(groupId) {
      known = put({ ...known, groups: { ...known.groups, [groupId]: now() } });
    },
  };
}
