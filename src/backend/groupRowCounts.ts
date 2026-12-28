// The number on the Group Leader's row of each top-level group: its cards that wait on the Owner, those its screen lists
// under "Waiting on you". Pomade keeps the numbers only while it runs with Crew's frames as they are, and may still show
// those of the crew's other way of working, so each connection sets them all.

import { type HostClient, HostError } from "pomade-kit/sdk";

import type { CardRow } from "../cards/api.ts";
import { groupList } from "../groups/tree.ts";
import { isOfCrew, isWaiting } from "../cards/ofCrew.ts";

export type GroupRowCounts = {
  /** The cards changed: sets the numbers that are not what they were. */
  follow(): Promise<void>;
  /** What Pomade shows is not known, after a connection or a change of the groups: sets every group's again, those with nothing to count too. */
  setAll(): Promise<void>;
};

export type GroupRowCountsOptions = {
  /** Pomade; undefined while it is away. */
  host: () => { groupRow: Pick<HostClient["groupRow"], "setCount">; project: Pick<HostClient["project"], "list"> } | undefined;
  openCards: () => readonly CardRow[];
  /** The top-level group whose card it is; null for none. */
  groupOf: (card: CardRow) => string | null;
  say: (words: string) => void;
};

/** An older Pomade has no such row, and neither has a group that is gone or is inside another. */
const NO_ROW: readonly string[] = ["unknown-method", "not-found", "invalid-params"];

export function groupRowCounts({ host, openCards, groupOf, say }: GroupRowCountsOptions): GroupRowCounts {
  /** What each group's row shows; undefined when that is not known. */
  const shown = new Map<string, number | undefined>();
  const countsNow = (): Map<string, number> => {
    const counts = new Map<string, number>();
    for (const card of openCards()) {
      const group = isOfCrew(card) && isWaiting(card) ? groupOf(card) : null;
      if (group !== null) counts.set(group, (counts.get(group) ?? 0) + 1);
    }
    return counts;
  };
  const setOne = async (groupId: string, count: number): Promise<void> => {
    try {
      await host()?.groupRow.setCount({ groupId, count });
    } catch (error) {
      if (error instanceof HostError && NO_ROW.includes(error.code)) return;
      shown.set(groupId, undefined);
      say(`the number of the Group Leader of ${groupId} was not set: ${String(error)}`);
    }
  };

  let running: Promise<void> | undefined;
  /** How often a look was asked for; what changed while numbers were on their way is not in them. */
  let asked = 0;
  const run = async (): Promise<void> => {
    let seen: number;
    do {
      seen = asked;
      const counts = countsNow();
      for (const groupId of new Set([...shown.keys(), ...counts.keys()])) {
        const count = counts.get(groupId) ?? 0;
        if (shown.get(groupId) === count) continue;
        shown.set(groupId, count);
        await setOne(groupId, count);
      }
    } while (seen !== asked);
  };
  const follow = (): Promise<void> => {
    asked += 1;
    return (running ??= run().finally(() => (running = undefined)));
  };
  return {
    follow,
    async setAll() {
      const listed = await host()?.project.list().catch((error: unknown) => void say(`the groups were not read for their numbers: ${String(error)}`));
      for (const groupId of [...shown.keys(), ...(listed ? groupList(listed).groups.map(({ id }) => id) : [])]) shown.set(groupId, undefined);
      return follow();
    },
  };
}
