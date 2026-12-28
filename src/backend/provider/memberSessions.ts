// The sessions a member of the crew had before the one it has now, and the session that started a crewmate. A task's
// record follows its crewmate and the agent that started it from one session to the next, so what it named before is
// kept here, in the app's machine-local state, `member-sessions.json`: the sessions are this Mac's. Of a Group Leader only
// those are here that neither its state nor a written-down conversation names.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { whenThere, writeWhole } from "../taskFiles.ts";

/** Who is at work, whatever its session: ids that stay, and fit the Agents app's (128 characters, no slash). A Group Leader's says `first-mate`. */
export const groupLeaderOf = (groupId: string): string => `first-mate:${groupId}`;
export const crewmateOf = (taskId: string): string => `crewmate:${taskId}`;

export type KeptSessions = {
  /** Its sessions before the one it has now, the first one first. */
  earlier?: string[];
  /** The session that started it, once its task's record names a later one; null when it is not known. */
  startedBy?: string | null;
};

export type MemberSessions = {
  of(member: string): KeptSessions;
  /** The member goes on in another session than this one. */
  left(member: string, sessionId: string): void;
  /** The record is about to name another session as the starter's; null when it named none. */
  starterLeft(member: string, sessionId: string | null): void;
  /** An agent had the task started again: the record names the session that did. */
  startedAnew(member: string): void;
};

export function memberSessions({ state, say }: { state: string; say: (words: string) => void }): MemberSessions {
  const file = join(state, "member-sessions.json");
  const read = (): Map<string, KeptSessions> => {
    try {
      return new Map(Object.entries(JSON.parse(whenThere(() => readFileSync(file, "utf8")) ?? "{}") as Record<string, KeptSessions>));
    } catch (error) {
      say(`the earlier sessions of the crew cannot be read: ${String(error)}`);
      return new Map();
    }
  };
  const kept = read();
  const put = (member: string, sessions: KeptSessions): void => {
    kept.set(member, sessions);
    try {
      writeWhole(file, `${JSON.stringify(Object.fromEntries(kept))}\n`);
    } catch (error) {
      // The member is followed all the same.
      say(`the earlier sessions of the crew were not kept: ${String(error)}`);
    }
  };
  const of = (member: string): KeptSessions => kept.get(member) ?? {};
  return {
    of,
    left(member, sessionId) {
      const { earlier = [], ...rest } = of(member);
      if (!earlier.includes(sessionId)) put(member, { ...rest, earlier: [...earlier, sessionId] });
    },
    starterLeft(member, sessionId) {
      if (of(member).startedBy === undefined) put(member, { ...of(member), startedBy: sessionId });
    },
    startedAnew(member) {
      const { startedBy, ...rest } = of(member);
      if (startedBy !== undefined) put(member, rest);
    },
  };
}
