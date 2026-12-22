// What a group's first mate merged under standing directions and no result card has listed yet, in the app's machine-local
// state, `direction-merges.json`. The merge itself is on its task's history.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { MergedUnder } from "../cards/mergedWithoutAsking.ts";
import { whenThere, writeWhole } from "./taskFiles.ts";

type Kept = Record<string, MergedUnder[]>;

export type DirectionMergesShown = {
  add(groupId: string, merge: MergedUnder): void;
  /** Those that wait for a card. */
  of(groupId: string): readonly MergedUnder[];
  /** A card lists these. */
  shown(groupId: string, merges: readonly MergedUnder[]): void;
};

export function directionMergesShown({ state, say }: { state: string; say: (words: string) => void }): DirectionMergesShown {
  const file = join(state, "direction-merges.json");
  const read = (): Kept => {
    try {
      return JSON.parse(whenThere(() => readFileSync(file, "utf8")) ?? "{}") as Kept;
    } catch (error) {
      say(`the merges kept for the result cards cannot be read: ${String(error)}`);
      return {};
    }
  };
  const put = (groupId: string, merges: readonly MergedUnder[]): void => {
    const { [groupId]: _before, ...rest } = read();
    writeWhole(file, `${JSON.stringify(merges.length > 0 ? { ...rest, [groupId]: merges } : rest)}\n`);
  };
  const of = (groupId: string): readonly MergedUnder[] => read()[groupId] ?? [];
  return {
    of,
    add: (groupId, merge) => put(groupId, [...of(groupId).filter(({ taskId }) => taskId !== merge.taskId), merge]),
    shown: (groupId, merges) => put(groupId, of(groupId).filter(({ taskId }) => !merges.some((each) => each.taskId === taskId))),
  };
}
