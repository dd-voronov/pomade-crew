// The crew of Pomade's terminals while the crew works in its own sessions: what it left is read here, and never written.
// Its tasks, its cards and the answers that wait for it stay as they are until the way back; its Group Leaders' conversations
// were ended by the switch. A crewmate whose tab is still open ends its turn by itself: Crew sends it nothing, refuses its commands, and counts a project's folder it works
// in as taken.

import { cardPlaceOf, type CardPlace, type SavedCard } from "pomade-kit/cards";
import type { AgentTabInfo } from "pomade-kit/protocol";

import type { Caller } from "../../cards/api.ts";
import type { TaskAgent, TaskRecord } from "../../tasks/record.ts";
import { writerOf } from "../caller.ts";
import { tabOfAgent } from "../cardAgents.ts";
import { CARD_FILE_END, type CardFiles } from "../cardFiles.ts";
import type { MateStates } from "../mates/mateState.ts";
import { isOpen } from "../taskWaits.ts";
import { taskFiles, tasksFolderOf } from "../taskFiles.ts";

/**
 * Whether a card is of that crew: a Group Leader's or Crew's own for a group, or a crewmate's, which names its task. The
 * card of any other agent names none, or in its place the agent itself.
 */
export const isOfTerminalsCrew = ({ owner, session, card: { taskId } }: SavedCard): boolean =>
  owner.kind === "group" || (taskId !== undefined && taskId !== writerOf({ tabId: "", sessionId: session }, undefined).scope);

/** Whether the card in this place is of that crew. */
export const isTerminalsCard = (files: Pick<CardFiles, "read">, place: CardPlace): boolean => {
  const found = files.read(place);
  return found.status === "ok" && isOfTerminalsCrew(found.saved);
};

/** The card files without that crew's: whoever reads them here finds the cards of other agents alone. */
export function withoutTerminalsCrew(files: CardFiles): CardFiles {
  return {
    ...files,
    read: (place) => (isTerminalsCard(files, place) ? { status: "missing" } : files.read(place)),
    text(path) {
      const place = cardPlaceOf(path);
      return place && isTerminalsCard(files, place) ? undefined : files.text(path);
    },
  };
}

/** Whether that crew has a card with this id. */
export const hasTerminalsCard = (files: CardFiles, cardId: string): boolean =>
  files
    .paths()
    .filter((path) => path.endsWith(`/${cardId}${CARD_FILE_END}`))
    .flatMap((path) => cardPlaceOf(path) ?? [])
    .some((place) => isTerminalsCard(files, place));

/** An agent of that crew whose tab is open. */
export type LeftAgent = { tab: AgentTabInfo } & ({ is: "crewmate"; task: TaskRecord } | { is: "mate"; groupId: string });

export type TerminalsCrew = {
  /** Those of its agents whose task is open, or whose group's leader they are, and whose tab is open. */
  left(tabs: readonly AgentTabInfo[]): LeftAgent[];
  /** Who of it makes a call, on a closed task too; undefined for any other agent, and for the Owner. */
  caller(caller: Pick<Caller, "tabId">, tabs: readonly AgentTabInfo[]): LeftAgent | undefined;
  /** The task with this id, or this key. */
  task(named: string): TaskRecord | undefined;
  /** Whether the task with this id closed, or is gone. */
  hasClosed(id: string): boolean;
  /** Who of it has a project's folder, where one agent works at a time, a sentence. */
  holds(projectId: string, tabs: readonly AgentTabInfo[]): string | undefined;
};

/** `ended`: the group whose Group Leader the tab's agent was until the switch, while its tab is still there. */
export function terminalsCrew({ workspace, mates, ended = () => undefined }: { workspace: string; mates: Pick<MateStates, "groups" | "read">; ended?: (tab: AgentTabInfo) => string | undefined }): TerminalsCrew {
  const tabOf = ({ tabId, sessionId }: TaskAgent, tabs: readonly AgentTabInfo[]): AgentTabInfo | undefined => tabOfAgent({ tabId, sessionId: sessionId ?? null }, tabs);
  const files = taskFiles(tasksFolderOf(workspace));
  const tasks = (): TaskRecord[] =>
    files.folders().flatMap((folder) => {
      const read = files.read(folder);
      return read.status === "ok" ? [read.task] : [];
    });
  const withTabs = (tabs: readonly AgentTabInfo[]): LeftAgent[] => [
    ...tasks().flatMap((task): LeftAgent[] => {
      const tab = task.crewmate && tabOf(task.crewmate, tabs);
      return tab ? [{ is: "crewmate", task, tab }] : [];
    }),
    ...mates.groups().flatMap((groupId): LeftAgent[] => {
      const { session } = mates.read(groupId);
      const tab = session && tabOf(session, tabs);
      return tab ? [{ is: "mate", groupId, tab }] : [];
    }),
  ];
  const left = (tabs: readonly AgentTabInfo[]): LeftAgent[] => withTabs(tabs).filter((each) => each.is === "mate" || each.task.status === "active");
  return {
    left,
    task(named) {
      const all = tasks();
      return all.find(({ id }) => id === named) ?? all.find(({ key }) => key.toLowerCase() === named.toLowerCase());
    },
    caller({ tabId }, tabs) {
      const known = withTabs(tabs).find(({ tab }) => tab.tabId === tabId);
      const tab = tabs.find((each) => each.tabId === tabId);
      const groupId = tab && ended(tab);
      return known ?? (tab && groupId !== undefined ? { is: "mate", groupId, tab } : undefined);
    },
    hasClosed(id) {
      const folder = files.folders().find((each) => each.endsWith(`-${id}`));
      const read = folder === undefined ? undefined : files.read(folder);
      // A file that cannot be read says nothing.
      return read === undefined || read.status === "missing" || (read.status === "ok" && !isOpen(read.task));
    },
    holds: (projectId, tabs) =>
      left(tabs).flatMap((each) =>
        each.is === "crewmate" && each.task.inFolder === true && each.task.projectId === projectId ? [`${each.task.key} "${each.task.title}", a task of the crew in Pomade's terminals, has the project's folder while its tab is open.`] : [],
      )[0],
  };
}

/** What Crew's log says of those agents, a sentence each. */
export const leftWords = (left: readonly LeftAgent[]): string[] =>
  left.map((each) => {
    const who = each.is === "mate" ? `the Group Leader of ${each.groupId}` : `the crewmate of ${each.task.key} "${each.task.title}"`;
    const folder = each.is === "crewmate" && each.task.inFolder === true ? "; the project's folder counts as taken while the tab is open" : "";
    return `${who} still has its tab ${each.tab.tabId} in Pomade: it ends its turn by itself, Crew sends it nothing and refuses its commands${folder}`;
  });
