// What Crew tells the Agents app: who its agent is, and what each session of its first mates and crewmates is. Made anew
// from the task records, the first mates' state and `memberSessions.ts` at every look, and never read back.

import type { AppPage, ProviderAgent, ProviderSession, SessionRole } from "pomade-kit/protocol";

import icon from "../../../app/icon.svg?raw";
import { APP_NAME } from "../../app.ts";
import type { Mates } from "../mates/mates.ts";
import { fitting } from "../tabNames.ts";
import type { TaskIndex } from "../taskIndex.ts";
import { crewmateOf, firstMateOf, type MemberSessions } from "./memberSessions.ts";

export const CREW_AGENT: ProviderAgent = {
  id: "crew",
  name: APP_NAME,
  role: "Runs work hands-off: a first mate for each group, a crewmate for each task",
  icon,
};

export const FIRST_MATE: SessionRole = { id: "first-mate", label: "First mate", labelMany: "First mates" };
export const CREWMATE: SessionRole = { id: "crewmate", label: "Crewmate", labelMany: "Crewmates" };
/** The manifest's screen of a group's first mate; its key is the group's id. */
const SCREEN = "first-mate";
/** The page of a first mate, whichever of its conversations a session is. */
export const mateScreen = (groupId: string): AppPage => ({ screen: { screen: SCREEN, key: groupId } });

export type SessionFactsOptions = {
  index: Pick<TaskIndex, "list">;
  sessions: Pick<MemberSessions, "of">;
  mates: Pick<Mates, "groups" | "sessionsOf" | "writtenDown">;
};

/** Every session Crew knows of, each once; with `past` also those of the first mates' conversations that are written down. */
export type SessionFacts = (past: boolean) => ProviderSession[];

export const sessionFacts =
  ({ index, sessions, mates }: SessionFactsOptions): SessionFacts =>
  (past) => {
    const facts = new Map<string, ProviderSession>();
    const add = (session: ProviderSession): void => void (facts.has(session.id) || facts.set(session.id, session));
    for (const group of mates.groups()) {
      const member = firstMateOf(group);
      for (const id of [...mates.sessionsOf(group), ...(sessions.of(member).earlier ?? []), ...(past ? mates.writtenDown(group) : [])]) {
        add({ id, member, role: FIRST_MATE, place: { group }, page: mateScreen(group) });
      }
    }
    for (const row of index.list({}).tasks) {
      if (row.status !== "ok" || row.projectId === null) continue;
      const member = crewmateOf(row.id);
      const { earlier = [], startedBy = row.starterSessionId } = sessions.of(member);
      const title = fitting(row.title);
      for (const id of [...(row.sessionId === null ? [] : [row.sessionId]), ...earlier]) {
        add({
          id,
          member,
          role: CREWMATE,
          task: { id: row.id, label: row.key, ...(title === "" ? {} : { title }), closed: row.state === "done" || row.state === "dropped" },
          place: { project: row.projectId },
          ...(startedBy === null ? {} : { startedBy }),
        });
      }
    }
    return [...facts.values()];
  };
