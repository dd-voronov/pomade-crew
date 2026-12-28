// Which conversation the leader of each group has in Crew's own sessions, in the app's machine-local state,
// `own-first-mates.json`. The engine that has it runs on this way of working alone, so with the terminals on this file is
// all that says what is to be put away. While its engine runs, a Group Leader whose conversation is another one, or none, has
// ended the one before, whatever ended it, and that goes on the shelf (`mates/shelf.ts`).
//
// A switch to the terminals marks each as ended. The engine still has it, and begins a new one at its next start, before
// anything else is asked of it.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { EngineSessions } from "../../engine/contract.ts";
import type { Shelf } from "../mates/shelf.ts";
import { whenThere, writeWhole } from "../taskFiles.ts";

/** The Group Leaders' conversations by their groups. */
const FILE = "own-first-mates.json";

type Mate = { session?: string; ended?: true; endedAt?: number };
type Mates = Record<string, Mate>;
type OwnMatesOptions = { state: string; shelf: Pick<Shelf, "put" | "go">; say: (words: string) => void; now?: () => number };
type Sessions = { mate: Pick<EngineSessions["mate"], "present" | "fresh"> };

export type OwnMates = {
  /** The engine of the group started, and nobody was told of it yet. */
  started: (groupId: string, sessions: Sessions) => Promise<void>;
  /** The leader of the group may be on another conversation. */
  look: (groupId: string, sessions: Sessions) => void;
  /** The Owner started it fresh then: what was said before is of the old conversation, also when no session of that one was known. */
  fresh: (groupId: string, sessions: Sessions, at: number) => void;
  /** When its last conversation ended, 0 while there was none. */
  endedAt: (groupId: string) => number;
};

function kept(state: string, say: (words: string) => void): { read: () => Mates; put: (groupId: string, mate: Mate) => void } {
  const file = join(state, FILE);
  let all: Mates = {};
  try {
    all = (JSON.parse(whenThere(() => readFileSync(file, "utf8")) ?? "{}") as Mates | null) ?? {};
  } catch (error) {
    say(`the Group Leaders of Crew's own sessions cannot be read: ${String(error)}`);
  }
  return {
    read: () => all,
    put(groupId, mate) {
      all = { ...all, [groupId]: mate };
      writeWhole(file, `${JSON.stringify(all)}\n`);
    },
  };
}

export function ownMates({ state, shelf, say, now = Date.now }: OwnMatesOptions): OwnMates {
  const mates = kept(state, say);
  const look: OwnMates["look"] = (groupId, { mate }) => {
    const { session, ended, endedAt } = mates.read()[groupId] ?? {};
    const present = mate.present();
    if (present === session) return;
    const isOver = session !== undefined && !ended;
    const at = now();
    if (isOver) shelf.put([{ groupId, sessionId: session, at }]);
    const last = isOver ? at : endedAt;
    mates.put(groupId, { ...(present === undefined ? {} : { session: present }), ...(last === undefined ? {} : { endedAt: last }) });
    if (isOver) shelf.go();
  };
  return {
    async started(groupId, sessions) {
      const { session, ended, endedAt } = mates.read()[groupId] ?? {};
      if (ended && session !== undefined && sessions.mate.present() === session && !(await sessions.mate.fresh())) say(`the Group Leader of ${groupId} goes on with a conversation that had ended: it was on a turn already`);
      if (ended) mates.put(groupId, endedAt === undefined ? {} : { endedAt });
      look(groupId, sessions);
    },
    look,
    fresh(groupId, sessions, at) {
      look(groupId, sessions);
      mates.put(groupId, { ...mates.read()[groupId], endedAt: at });
    },
    endedAt: (groupId) => mates.read()[groupId]?.endedAt ?? 0,
  };
}

/** The crew of the workspace with these groups went to Pomade's terminals: puts away what its own sessions' Group Leaders left. */
export function endOwnMates({ state, groups, shelf, say, now = Date.now }: OwnMatesOptions & { groups: readonly string[] }): void {
  const mates = kept(state, say);
  for (const [groupId, { session, ended }] of Object.entries(mates.read())) {
    // The state has those of every workspace opened on this Mac.
    if (session === undefined || ended || !groups.includes(groupId)) continue;
    const at = now();
    shelf.put([{ groupId, sessionId: session, at }]);
    mates.put(groupId, { session, ended: true, endedAt: at });
  }
}
