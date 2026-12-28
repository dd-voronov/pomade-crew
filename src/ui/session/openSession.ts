// A session's popup over a Group Leader's screen: its key, its texts, and the page that opens it in its project.

import { type PopupItem, type PopupMain, type PopupsState, type PopupView, WORKSPACE_PROJECT_ID } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";

import { withoutCodeMarks } from "../../cards/codeMarks";
import { MATE_LANE, SESSION_ROUTE_START, type SessionFound, type SessionKey } from "../../engine/sessionApi";
import type { ScreenPopups } from "../mate/usePopups";
import { readSession } from "./sessionCalls";

/** The manifest's tab kind of a session. */
export const SESSION_TAB = "session";

/** Whose session it is. `title` is that of a crewmate's task and `project` its project; without them they are asked for. */
export type SessionMember = SessionKey & { title?: string; project?: { id: string; name: string } };

const START = "session:";
/** No name of a group, a lane or a conversation has one. */
const BETWEEN = ":";
export const sessionPopupKey = ({ groupId, lane, past }: SessionKey): string => START + [groupId, lane, ...(past === undefined ? [] : [past])].join(BETWEEN);

/** The session of a view; undefined for another view. */
export function sessionOf(popupKey: string): SessionKey | undefined {
  if (!popupKey.startsWith(START)) return undefined;
  const [groupId, lane, past] = popupKey.slice(START.length).split(BETWEEN);
  return groupId && lane ? { groupId, lane, ...(past === undefined ? {} : { past }) } : undefined;
}

/** The one tab of a session, wherever it is opened from: in its project, or in the workspace's own tabs when it has none. */
export const sessionTab = ({ groupId, lane, past }: SessionKey, title: string, projectId: string = WORKSPACE_PROJECT_ID) => {
  const key = { groupId, lane, ...(past === undefined ? {} : { past }) };
  return { key: sessionPopupKey(key), kind: SESSION_TAB, title: withoutCodeMarks(title), route: `${SESSION_ROUTE_START}${encodeURIComponent(Object.values(key).join("/"))}`, projectId };
};

/** The tab of the session that was found by its Claude id. */
export const foundTab = ({ key, title, project }: Extract<SessionFound, { status: "ok" }>) => sessionTab(key, key.lane === MATE_LANE ? `${title} · Group Leader` : title || "Crewmate", project?.id);

/** `group` is the name of the group. */
export function sessionPopup({ title, project, ...key }: SessionMember, group: string): PopupView {
  const { groupId, lane, past } = key;
  const view = { kind: "view", key: sessionPopupKey({ groupId, lane, ...(past === undefined ? {} : { past }) }), label: "Session" } as const;
  if (lane === MATE_LANE) return { ...view, title: `${group} · ${title ?? "Group Leader"}` };
  const words = withoutCodeMarks(title || "Crewmate");
  return project ? { ...view, title: `${project.name} · ${words}`, page: { tab: sessionTab(key, words, project.id) } } : { ...view, title: `${group} · ${words}` };
}

/** What shows a session: beside the popup that is open, else by itself. One that is open already comes in front where it is. */
export function sessionPlace({ main }: Pick<PopupsState, "main">, view: PopupView): { main: PopupMain } | { beside: PopupItem } {
  const alone = main === null || (main.kind === "view" && main.key === view.key);
  return alone ? { main: view } : { beside: view };
}

export type OpenSession = (member: SessionMember) => Promise<void>;
export type SessionOpenerOptions = Pick<ScreenPopups, "now" | "ask"> & {
  host: HostClient;
  /** The name of the screen's group. */
  group: string;
  /** Opens what it is given beside the main popup. Answers why Pomade refused, as `ask` does. */
  openBeside: (item: PopupItem) => Promise<string | undefined>;
  tell: (words: string) => void;
};

/** `openSession(member)` for one screen. */
export const sessionOpener =
  ({ host, group, now, ask, openBeside, tell }: SessionOpenerOptions): OpenSession =>
  async (member) => {
    const place = sessionPlace(now(), sessionPopup(await named(host, member), group));
    const refused = "main" in place ? await ask((popups) => popups.open(place)) : await openBeside(place.beside);
    if (refused !== undefined) tell("Pomade could not open its session.");
  };

/** The session's own tab, from a page that has no popups of its own or on the Owner's "Open in project". */
export async function openSessionTab(host: HostClient, member: SessionMember): Promise<void> {
  const { title, project, ...key } = await named(host, member);
  await host.tabs.openApp(sessionTab(key, key.lane === MATE_LANE ? (title ?? "Group Leader") : title || "Crewmate", project?.id));
}

async function named(host: HostClient, member: SessionMember): Promise<SessionMember> {
  if (member.lane === MATE_LANE || (member.title !== undefined && member.project)) return member;
  const { groupId, lane } = member;
  try {
    const answer = await readSession(host, { groupId, lane }, undefined);
    return answer.status === "ok" ? { groupId, lane, title: answer.title, ...(answer.project ? { project: answer.project } : {}) } : member;
  } catch (error) {
    // Its view says what is wrong with it.
    console.error("Crew: the name of a session was not read", error);
    return member;
  }
}
