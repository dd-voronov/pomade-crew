// A group's crew and its cards, read again as they change: the group's tasks that are at work or will start by
// themselves, each with its history, and the cards those tasks put up.

import type { HostClient } from "pomade-kit/sdk";
import { useCallback, useEffect } from "react";

import { type CardOfCrew, groupScope, isOfCrew, isWaiting } from "../../cards/ofCrew";
import type { Sessions } from "../../engine/api";
import { type DocumentAnswer, GROUPS_CHANGED, type GroupProject, type ProjectAccess } from "../../groups/api";
import { type MateAnswer, MATES_CHANGED } from "../../mates/api";
import { type CrewMember, SCREEN_EVENT, type SessionFacts, type ScreenTask, type ScreenTaskRead } from "../../tasks/onScreen";
import type { TaskTimes } from "../../tasks/times";
import { listCards, type Loaded, useLoaded } from "../core/backend";
import { listGroupCards, listGroups, listTasks, readAccess, readDocument, readMate, readTask } from "./crewCalls";
import { type AskingCard, crewState, type CrewState, nowWords, stepsOf, type WaitedTask, waitWords } from "./crewState";

export type CrewProject = Pick<GroupProject, "id" | "name">;
/** With `project` as a call names whose card it is: the group stands there for the Group Leader's own. */
export type MateCard = CardOfCrew & { project: CrewProject };

/** The team lead over a crewmate. */
export type LeadOf = Pick<ScreenTask, "id" | "key" | "title" | "projectId">;

/** One of the crew: a crewmate, a specialist (`task.specialist`) or a team lead (`task.role`). */
export type Crewmate = {
  project: CrewProject;
  task: ScreenTask;
  times: TaskTimes | null;
  steps: ReturnType<typeof stepsOf>;
  state: CrewState;
  now: string;
  /** Its open card that waits for the Owner's decision. */
  card: MateCard | undefined;
  /** Whether its session is open in a tab. */
  isOpen: boolean;
  /** Whether Stop has something to end: an open session or, of Crew's own, one that would go on by itself or be sent on. */
  canStop: boolean;
  /** Whether Pause has something to hold: its work or, of Crew's own, what goes on by itself after a restart. */
  canPause: boolean;
  /** Whether it has a tab, also one whose agent does not run, as after a restart of Pomade: going to that tab, or its terminal in a popup, brings it back. */
  hasTab: boolean;
  /** Whether it was ever given a crewmate. */
  started: boolean;
  /** It works in a session of Crew's own, which has no tab. */
  own: boolean;
  /** What the backend tells of that one. */
  session: SessionFacts | undefined;
  /** Undefined for one that belongs straight to the group. */
  lead: LeadOf | undefined;
  /** Everybody a team lead ever gave work to, in the order they started; nobody for another. */
  gaveTo: readonly CrewMember[];
};

export type Crew = {
  name: string;
  /** The group's projects now, with what the crew may do in each. */
  projects: readonly (GroupProject & ProjectAccess)[];
  /** Every project of the workspace: work of the group's may be in one that has left it. */
  everywhere: readonly CrewProject[];
  /** Everybody: single crewmates, team leads and the crews of these (`unitsOf`, `crewOf`). What only helps another's work, such as a review or a part of a program, is nobody of the crew. */
  crewmates: readonly Crewmate[];
  /** Open ones: the newest first, or in the order the crew's own sessions give them. */
  waiting: readonly MateCard[];
  /** The last answered or withdrawn first. */
  answered: readonly MateCard[];
  document: GroupDocument;
  mate: MateAnswer;
};
/** GROUP.md as it was read; `text` and `version` are null while there is none. */
export type GroupDocument = Pick<Extract<DocumentAnswer, { status: "ok" }>, "text" | "version">;

type ReadTask = Extract<ScreenTaskRead, { status: "ok" }>;

const always = () => true;
const never = () => false;
/** What tells that the crew changed, beside its cards. */
const EVENTS = [SCREEN_EVENT, GROUPS_CHANGED, MATES_CHANGED] as const;

const decides = (card: MateCard | undefined): AskingCard | undefined => (card && card.kind !== "note" ? { kind: card.kind, title: card.title } : undefined);

/** Why an open task will start by itself, and has not; undefined when it waits for somebody to start it. */
async function queuedWords(host: HostClient, { task, queued }: ReadTask): Promise<string | undefined> {
  if (task.status !== "open") return undefined;
  if (queued !== undefined) return queued;
  if (task.startPolicy === undefined) return undefined;
  const waited = await Promise.all((task.waitsOn ?? []).map((id) => readTask(host, { task: id })));
  return waitWords(waited.flatMap((read): WaitedTask[] => (read.status === "ok" ? [read.task] : [])));
}

/** Those that belong straight to the group; one whose lead is not among them too. */
export const unitsOf = (crewmates: readonly Crewmate[]): Crewmate[] => crewmates.filter(({ lead }) => !lead || !crewmates.some(({ task }) => task.id === lead.id));
/** The open crew of a team lead. */
export const crewOf = (crewmates: readonly Crewmate[], leadId: string): Crewmate[] => crewmates.filter(({ lead }) => lead?.id === leadId);

/** `lead`: the read of the team lead over it, which tells how it stands in that crew. */
async function crewmateOf(host: HostClient, read: ReadTask, project: CrewProject, cards: readonly MateCard[], lead?: ReadTask): Promise<Crewmate> {
  const { task, times, history, held, crewmate, session } = read;
  const card = cards.find(({ taskId, state, kind }) => taskId === task.id && state === "open" && kind !== "note");
  const facts = { task: task.status, held, queued: await queuedWords(host, read), now: crewmate, card: decides(card), history, inCrew: { ...task, unit: lead?.crew?.find(({ id }) => id === task.id)?.state } };
  const state = crewState(facts);
  const own = task.crewmate !== undefined && task.crewmate.tabId === undefined;
  const isEnded = own && (held?.state === "stopped" || held?.state === "cut-off" || held?.state === "broken");
  const isOpen = !isEnded && (crewmate === "working" || crewmate === "needs-you" || crewmate === "idle");
  const canStop = isOpen || (own && task.status === "active" && state !== "stopped" && state !== "ended" && state !== "broken");
  const canPause = state === "working" || (own && (state === "closed" || state === "crew" || state === "program"));
  return { project, task, times, steps: stepsOf(history), state, now: nowWords(state, facts), card, isOpen, canStop, canPause, hasTab: own || isOpen || crewmate === "exited", started: task.crewmate !== undefined, own, session, lead: lead && { id: lead.task.id, key: lead.task.key, title: lead.task.title, projectId: lead.task.projectId }, gaveTo: read.crew ?? [] };
}

async function crewmatesOf(host: HostClient, reads: readonly ScreenTaskRead[], projectOf: (id: string) => CrewProject, cards: readonly MateCard[]): Promise<Crewmate[]> {
  const known = new Map(reads.flatMap((read) => (read.status === "ok" && !read.task.helps ? [[read.task.id, read]] : [])));
  return Promise.all([...known.values()].map((read) => crewmateOf(host, read, projectOf(read.task.projectId), cards, known.get(read.task.lead ?? ""))));
}

/** The project of a task. A crewmate of Crew's own sessions may work in none: its project's id is empty. */
export const projectIn = (projects: readonly CrewProject[], id: string): CrewProject => projects.find((project) => project.id === id) ?? { id, name: id === "" ? "No project" : "A project that is gone" };

async function readCrew(host: HostClient, groupId: string): Promise<Crew | "missing"> {
  const [{ groups, ungrouped }, access, document, cardList, mate, ...lists] = await Promise.all([
    listGroups(host),
    readAccess(host, groupId),
    readDocument(host, groupId),
    listGroupCards(host, groupId),
    readMate(host, groupId),
    listTasks(host, { groupId, state: "active" }),
    listTasks(host, { groupId, state: "open" }),
  ]);
  const group = groups.find(({ id }) => id === groupId);
  if (!group || access.status === "missing" || document.status === "missing") return "missing";
  const everywhere = [...groups.flatMap(({ projects }) => projects), ...ungrouped];
  const projectOf = (id: string): CrewProject => projectIn(everywhere, id);
  const cards = cardList.cards.flatMap((row): MateCard[] => (isOfCrew(row) ? [{ ...row, project: row.owner.kind === "group" ? { id: groupScope(groupId), name: group.name } : projectOf(row.owner.id) }] : []));
  const rows = lists.flatMap(({ tasks }) => tasks).filter(({ status }) => status === "ok");
  const reads = await Promise.all(rows.map(({ id }) => readTask(host, { task: id })));
  const crewmates = await crewmatesOf(host, reads, projectOf, cards);
  return {
    name: group.name,
    projects: access.projects,
    everywhere,
    // In the order they were filed, so nobody moves when another changes. What waits for somebody to start it is not of the crew.
    crewmates: crewmates.filter(({ state }) => state !== "open").sort((a, b) => a.task.createdAt - b.task.createdAt || a.task.id.localeCompare(b.task.id)),
    waiting: cards.filter(isWaiting).sort((a, b) => (a.own?.order ?? 0) - (b.own?.order ?? 0) || b.revisedAt - a.revisedAt),
    answered: cards.filter((card) => !isWaiting(card)).sort((a, b) => (b.closedAt ?? b.revisedAt) - (a.closedAt ?? a.revisedAt)),
    document,
    mate,
  };
}

/** The crewmates at work in one project, for its side panel. */
export function useCrewmatesOf(host: HostClient, projectId: string): { loaded: Loaded<readonly Crewmate[]>; reload: () => void } {
  const load = useCallback(async (): Promise<Crewmate[]> => {
    const [{ groups, ungrouped }, { tasks }] = await Promise.all([listGroups(host), listTasks(host, { projectId, state: "active" })]);
    const { id, name } = [...groups.flatMap(({ projects }) => projects), ...ungrouped].find((project) => project.id === projectId) ?? { id: projectId, name: "" };
    const reads = await Promise.all(tasks.map((task) => readTask(host, { task: task.id })));
    const crewmates = await crewmatesOf(host, reads, () => ({ id, name }), []);
    return crewmates.sort((a, b) => a.task.createdAt - b.task.createdAt || a.task.id.localeCompare(b.task.id));
  }, [host, projectId]);
  return useLoaded(host, load, never, undefined, EVENTS);
}

export function useCrew(host: HostClient, groupId: string): { loaded: Loaded<Crew | "missing">; reload: () => void } {
  const load = useCallback(() => readCrew(host, groupId), [host, groupId]);
  return useLoaded(host, load, always, undefined, EVENTS);
}

/** A task that is not there, or not to be read; `off` as in `ScreenTaskRead`. */
export type NoTask = { gone: true; off: Sessions | undefined };

/** One task, also one that is closed and has left the crew. It is read again as `now` moves on: its times grow. */
export function useTask(host: HostClient, project: CrewProject, taskId: string, now: number): { loaded: Loaded<Crewmate | NoTask>; reload: () => void } {
  const { id, name } = project;
  const load = useCallback(async (): Promise<Crewmate | NoTask> => {
    const [read, { cards }] = await Promise.all([readTask(host, { projectId: id, task: taskId }), listCards(host, id)]);
    const lead = read.status === "ok" && read.task.lead !== undefined ? await readTask(host, { task: read.task.lead }) : undefined;
    return read.status === "ok" ? crewmateOf(host, read, { id, name }, cards.flatMap((row): MateCard[] => (isOfCrew(row) && row.taskId === taskId ? [{ ...row, project: { id, name } }] : [])), lead?.status === "ok" ? lead : undefined) : { gone: true, off: read.off };
  }, [host, id, name, taskId]);
  const { loaded, reload } = useLoaded(host, load, always, undefined, EVENTS);
  useEffect(reload, [reload, now]);
  return { loaded, reload };
}
