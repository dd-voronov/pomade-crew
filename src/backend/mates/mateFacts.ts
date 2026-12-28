// The facts of a Group Leader's turn: its group's projects and what the crew may do there, the tasks that are not closed,
// the cards that wait for the Owner, every standing direction, the group's document, and what the Owner did in the group
// past the Group Leader since its last turn. The words around them are Infinitary's (upstream `firstmateContext.ts`).

import { join } from "node:path";

import type { AgentTabInfo } from "pomade-kit/protocol";

import type { CardRow } from "../../cards/api.ts";
import type { HeldDirection } from "../../directions/ended.ts";
import type { Group, GroupProject, ProjectAccess } from "../../groups/api.ts";
import { PORTED_WORDS as CONTEXT } from "../../process/ported/core/orchestrator/firstmateContext.ts";
import { formatServedLocalTime, timeZoneFact } from "../../process/ported/core/prompts/timeZone.ts";
import { inMateWords } from "../../mates/texts.ts";
import type { TaskRow } from "../../tasks/api.ts";
import type { TaskRecord } from "../../tasks/record.ts";
import { bodyText } from "../cardIndex.ts";
import { type CardStore, placeOfCard } from "../emitCard.ts";
import type { GroupDocuments } from "../groupDocuments.ts";
import type { TaskFiles } from "../taskFiles.ts";
import { folderOfPath, type TaskIndex } from "../taskIndex.ts";
import { taskOfId } from "../taskWaits.ts";
import type { MateFacts } from "./mates.ts";

/** How far back a conversation that begins looks on the tasks still open, and how many of the Owner's acts one turn names; upstream's. */
const WINDOW_MS = 6 * 60 * 60 * 1000;
const ACTS_MAX = 32;
const DIGEST_CHARS = 200;
const WORDS_CHARS = 1000;

export type MateFactsOptions = {
  workspace: string;
  files: TaskFiles;
  index: TaskIndex;
  store: Pick<CardStore, "files" | "index">;
  /** The top-level groups. */
  groups: () => Promise<readonly Group[]>;
  accessOf: (project: GroupProject) => Promise<ProjectAccess>;
  tabs: () => Promise<readonly AgentTabInfo[]>;
  /** The top-level group whose work a task is, and whose card a card is. */
  groupOfTask: (row: TaskRow) => string | null;
  groupOfCard: (row: CardRow) => string | null;
  /** What the crewmate of the task does now, in a word. */
  crewmateNow: (folder: string, task: TaskRecord, tabs: readonly AgentTabInfo[]) => string;
  directions: (groupId: string) => Promise<{ text: string; lines: HeldDirection[] }>;
  documents: Pick<GroupDocuments, "make">;
  now: () => number;
};

type OkCard = Extract<CardRow, { status: "ok" }>;
type Act = { at: number; line: string };

const oneLine = (text: string, most: number): string => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > most ? `${line.slice(0, most - 1)}…` : line;
};

export function mateFacts(options: MateFactsOptions): (groupId: string, since: number | undefined) => Promise<MateFacts> {
  const { workspace, files, index, store, groups, accessOf, tabs: tabsNow, groupOfTask, groupOfCard, crewmateNow, directions, documents, now } = options;

  const tasksOf = (groupId: string, state?: "active" | "open"): { folder: string; task: TaskRecord }[] =>
    index.list(state ? { state } : {}).tasks.flatMap((row) => {
      if (groupOfTask(row) !== groupId) return [];
      const folder = folderOfPath(row.path);
      const read = files.read(folder);
      return read.status === "ok" ? [{ folder, task: read.task }] : [];
    });

  const cardsOf = (groupId: string, state: "open" | "answered"): OkCard[] => store.index.list({ state }).cards.flatMap((row) => (row.status === "ok" && groupOfCard(row) === groupId ? [row] : []));
  const byOf = ({ taskId }: OkCard): string => {
    const task = taskId === null ? undefined : taskOfId(files, index, taskId);
    return task ? `the crewmate of ${task.key}` : "you";
  };

  const openCard = (row: OkCard): { id: string; value: string } => {
    const place = placeOfCard(store, row.cardId, row.owner ?? undefined);
    const read = place && store.files.read(place);
    const card = read?.status === "ok" ? read.saved.card : undefined;
    return {
      id: row.path,
      value: CONTEXT.openCardLine({
        card: { id: row.cardId, title: row.title, actions: card?.actions ?? [] },
        by: byOf(row),
        mark: (words) => words,
        digest: oneLine(bodyText(card?.body ?? ""), DIGEST_CHARS),
        choices: (card?.actions ?? []).map(({ label }) => label),
      }),
    };
  };

  /**
   * What the Owner did past the Group Leader, the oldest first. An answer on one of its own cards went to it. A
   * conversation that begins, with no `readAt`, is told of the tasks still open alone: what is over is not of it.
   */
  const actsSince = (groupId: string, readAt: number | undefined, at: number): string[] => {
    const since = readAt ?? at - WINDOW_MS;
    const isOpen = (taskId: string): boolean => ["open", "active"].includes(taskOfId(files, index, taskId)?.status ?? "");
    const tasks = readAt === undefined ? [...tasksOf(groupId, "active"), ...tasksOf(groupId, "open")] : tasksOf(groupId);
    const said: Act[] = tasks.flatMap(({ folder, task: { key } }) =>
      files.history(folder).flatMap((event): Act[] => {
        if (event.at <= since) return [];
        if (event.kind === "message" && event.from === undefined) return [{ at: event.at, line: `told the crewmate of ${key}: "${oneLine(event.text, WORDS_CHARS)}"` }];
        if ((event.kind === "paused" || event.kind === "stopped" || event.kind === "continued") && event.by === "captain") return [{ at: event.at, line: `${{ paused: "paused", stopped: "stopped", continued: "sent on" }[event.kind]} the crewmate of ${key}` }];
        return [];
      }),
    );
    const chosen: Act[] = cardsOf(groupId, "answered").flatMap((row) => {
      if (row.taskId === null || row.closedAt === null || row.closedAt <= since || (readAt === undefined && !isOpen(row.taskId))) return [];
      const words = row.answerWords?.trim();
      return [{ at: row.closedAt, line: `card ${row.cardId} "${row.title}" of ${byOf(row)}: chose "${row.answerLabel ?? row.answerButton ?? ""}"${words ? `, and said: "${oneLine(words, WORDS_CHARS)}"` : ""}` }];
    });
    return [...said, ...chosen].sort((a, b) => a.at - b.at).map(({ at, line }) => `- ${formatServedLocalTime(at)}: ${line}`);
  };

  return async (groupId, since) => {
    const all = await groups();
    const there = all.find(({ id }) => id === groupId);
    if (!there) throw new Error("Pomade has no such group.");
    const at = now();
    const tabs = await tabsNow();
    const scopes = await Promise.all(
      there.projects.map(async (project) => {
        const { access, worksIn } = await accessOf(project);
        return { project_id: project.id, name: project.name, path: project.root, access, crewmates_work_in: worksIn === "worktree" ? "a worktree each" : "the folder itself, one at a time" };
      }),
    );
    const open = [...tasksOf(groupId, "active"), ...tasksOf(groupId, "open")];
    const crewTabs = new Set(open.map(({ task }) => task.crewmate?.tabId));
    const tasks = open.map(({ folder, task }) => ({
      id: task.id,
      value: {
        task: task.key,
        project_id: task.projectId,
        title: task.title,
        state: task.status,
        crewmate: task.status === "active" ? crewmateNow(folder, task, tabs) : "",
        starts: task.status === "open" ? (task.startPolicy === undefined ? "when you start it" : "by itself") : "",
        waits_on: (task.waitsOn ?? []).flatMap((id) => {
          const waited = taskOfId(files, index, id);
          return waited && (waited.status === "open" || waited.status === "active") ? [waited.key] : [];
        }).join(" "),
      },
    }));
    const others = tabs
      .filter(({ tabId, projectId, groupId: own, state }) => own === undefined && state !== "exited" && !crewTabs.has(tabId) && there.projects.some(({ id }) => id === projectId))
      .map(({ tabId, projectId, agentId }) => ({ id: tabId, value: { tab: tabId, project_id: projectId, agent: agentId } }));
    const elsewhere = all.filter(({ id }) => id !== groupId).map(({ name, projects }) => ({ name, projects: projects.map((project) => project.name) }));
    const { path, text } = documents.make(there);
    const standing = await directions(groupId);
    const acts = actsSince(groupId, since, at);
    return inMateWords(() => ({
      directions: standing.lines,
      saved: {
        project_scopes: { whole: { note: CONTEXT.projectScopesNote(), projects: scopes } },
        ...(elsewhere.length > 0 ? { other_groups: { whole: { note: "Each has a first mate of its own, which does the work in its projects.", groups: elsewhere } } } : {}),
        tasks: { rows: tasks },
        open_cards: { rows: cardsOf(groupId, "open").map(openCard) },
        captains_own_agents: { rows: others },
        standing_directions: { whole: standing.text },
        group_document: { whole: { file: join(workspace, path), text } },
        captain_time_zone: { whole: timeZoneFact(at) },
      },
      turn: {
        as_of: formatServedLocalTime(at),
        ...(acts.length > 0 ? { captain_resolutions: [CONTEXT.captainDid(), ...acts.slice(-ACTS_MAX), ...(acts.length > ACTS_MAX ? [CONTEXT.captainDidMore({ rest: acts.length - ACTS_MAX })] : [])] } : {}),
      },
    }));
  };
}
