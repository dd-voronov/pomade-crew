// Gives each crewmate the standing directions that hold for it, by code and whole: with its brief, and again at its next
// turn after they changed or its session was opened again. Nothing is sent for a change alone, since a text to an agent
// begins a turn of its own. The list goes with the next text there is for the crewmate - a message, the Owner's answer on
// a card, a Continue - so several changes in between are one delivery, an idle crewmate is not woken, and a paused one
// has it once it goes on. Above the list stand the lines it was told that hold no more, once, by their words, since its
// conversation still has them. A turn the Owner begins in the crewmate's terminal has no text of Crew's: the answer to its
// next call on its task carries the list then.
//
// What each crewmate was given last is in the app's machine-local state, `directions-told.json`.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { AGENT_PROMPT_MAX, type AgentTabInfo } from "pomade-kit/protocol";

import type { Caller } from "../cards/api.ts";
import { endedDirections, type HeldDirection } from "../directions/ended.ts";
import { directionsText, heldOf, reachesProject } from "../directions/texts.ts";
import { listInFile } from "../directions/words.ts";
import type { GroupProject } from "../groups/api.ts";
import type { CrewmateAnswer } from "../tasks/api.ts";
import { taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import { pauseText } from "../tasks/steerTexts.ts";
import { tabOfAgent } from "./cardAgents.ts";
import type { DirectionLists } from "./directionLists.ts";
import type { Carried } from "./keptTexts.ts";
import type { OwnTask } from "./ownTasks.ts";
import { type TaskFiles, whenThere, writeWhole } from "./taskFiles.ts";

/** A list too long for the text that carries it, in the task's folder. */
const LONG_LIST_FILE = "directions.md";
/** What stands for a list the crewmate had in a session that was opened again: no list is the same. */
const AGAIN = "again";
/** What a crewmate was given last: the whole list, and its lines one by one, unknown for one of an older Crew. */
type Told = { digest: string; lines?: readonly HeldDirection[] };

export type DirectionDelivery = {
  /** The list for a brief that is being written; undefined when there are no lines. */
  forBrief(task: TaskRecord): Promise<string | undefined>;
  /** A text on its way to the crewmate, with the list when it is due. */
  carry(folder: string, text: string): Promise<Carried>;
  /** An answer to a call of the crewmate's own, with the list when its turn began without it. */
  answered(caller: Caller, tabs: readonly AgentTabInfo[], made: CrewmateAnswer): Promise<CrewmateAnswer>;
  /** Its ended session is being opened again. */
  opening(task: TaskRecord): void;
  tabChanged(tab: AgentTabInfo): void;
  /** Its task closed. */
  forget(folder: string): void;
  /** Every line of the group's and of every group's, for its Group Leader. */
  forGroupLeader(groupId: string): Promise<{ text: string; lines: HeldDirection[] }>;
};

export type DirectionDeliveryOptions = {
  /** The app's machine-local state. */
  state: string;
  files: TaskFiles;
  lists: Pick<DirectionLists, "lines">;
  /** The projects as Pomade has them now. */
  projects: () => Promise<readonly GroupProject[]>;
  /** The top-level group whose work a task is; null for none. */
  groupOf: (task: TaskRecord) => string | null;
  /** The tasks at work whose crewmate may be in the tab. */
  atWork: () => readonly OwnTask[];
  ownTask: (caller: Caller, tabs: readonly AgentTabInfo[]) => OwnTask | { broken: string } | undefined;
  isHeld: (folder: string) => boolean;
  say: (words: string) => void;
};

const digestOf = (text: string): string => createHash("sha256").update(text).digest("hex").slice(0, 16);

export function directionDelivery({ state, files, lists, projects, groupOf, atWork, ownTask, isHeld, say }: DirectionDeliveryOptions): DirectionDelivery {
  const file = join(state, "directions-told.json");
  const readKept = (): Record<string, Told> => {
    try {
      const kept = JSON.parse(whenThere(() => readFileSync(file, "utf8")) ?? "{}") as Record<string, Told | string>;
      return Object.fromEntries(Object.entries(kept).map(([folder, last]) => [folder, typeof last === "string" ? { digest: last } : last]));
    } catch (error) {
      say(`what the crewmates were given of the standing directions cannot be read: ${String(error)}`);
      return {};
    }
  };
  const told = new Map(Object.entries(readKept()));
  const tell = (folder: string, given: Told | undefined): void => {
    if (told.get(folder)?.digest === given?.digest) return;
    if (given === undefined) told.delete(folder);
    else told.set(folder, given);
    try {
      writeWhole(file, `${JSON.stringify(Object.fromEntries(told))}\n`);
    } catch (error) {
      say(`what ${folder} was given of the standing directions could not be kept: ${String(error)}`);
    }
  };

  const listFor = async (task: TaskRecord): Promise<{ text: string; told: Told; isEmpty: boolean }> => {
    const lines = lists.lines(groupOf(task), await projects()).filter((line) => reachesProject(line, task.projectId));
    const text = directionsText(lines);
    return { text, told: { digest: digestOf(text), lines: heldOf(lines) }, isEmpty: lines.length === 0 };
  };
  /** The list when it is not what the crewmate was given last. One that never had a line is told of none. */
  const due = async (folder: string): Promise<{ text: string; told: Told } | undefined> => {
    const read = files.read(folder);
    if (read.status !== "ok" || read.task.status !== "active") return undefined;
    const last = told.get(folder);
    const list = await listFor(read.task);
    if ((list.isEmpty && last === undefined) || list.told.digest === last?.digest) return undefined;
    const ended = endedDirections(last?.lines, list.told.lines);
    return { text: ended === undefined ? list.text : `${ended}\n\n${list.text}`, told: list.told };
  };
  /** A list that cannot be read holds up no text and no answer; the crewmate gets it with a later one. */
  const dueOrNone = (folder: string): ReturnType<typeof due> =>
    due(folder).catch((error: unknown) => {
      say(`the standing directions were not read for ${folder}: ${String(error)}`);
      return undefined;
    });

  /** The state each crewmate's tab was in last, and the turns that began without the list. */
  const seen = new Map<string, AgentTabInfo["state"]>();
  const without = new Set<string>();

  return {
    async forBrief(task) {
      const list = await listFor(task).catch((error: unknown) => {
        say(`the standing directions were not read for ${task.key}: ${String(error)}`);
        return undefined;
      });
      const given = list?.isEmpty === false ? list : undefined;
      tell(taskFolderOf(task), given?.told);
      return given?.text;
    },
    async carry(folder, text) {
      const read = files.read(folder);
      // A pause ends the turn: the list is for the next one.
      const list = read.status === "ok" && text === pauseText(read.task) ? undefined : await dueOrNone(folder);
      if (!list) return { text, sent: () => {} };
      const whole = `${text}\n\n${list.text}`;
      return {
        text: whole.length <= AGENT_PROMPT_MAX ? whole : `${text}\n\n${listInFile(files.putText(folder, LONG_LIST_FILE, `${list.text}\n`))}`,
        sent() {
          tell(folder, list.told);
          without.delete(folder);
        },
      };
    },
    async answered(caller, tabs, made) {
      const own = made.status === "answered" ? ownTask(caller, tabs) : undefined;
      if (made.status !== "answered" || !own || "broken" in own || !without.has(own.folder) || isHeld(own.folder)) return made;
      const list = await dueOrNone(own.folder);
      if (!list) return made;
      tell(own.folder, list.told);
      without.delete(own.folder);
      return { ...made, text: `${made.text}\n\n${list.text}` };
    },
    opening(task) {
      const folder = taskFolderOf(task);
      const last = told.get(folder);
      if (last) tell(folder, { ...last, digest: AGAIN });
    },
    tabChanged(tab) {
      for (const { folder, task } of atWork()) {
        const { crewmate } = task;
        if (!crewmate || !tabOfAgent({ tabId: crewmate.tabId, sessionId: crewmate.sessionId ?? null }, [tab])) continue;
        const before = seen.get(folder);
        seen.set(folder, tab.state);
        if (tab.state === "idle" || tab.state === "exited") without.delete(folder);
        // Not told by the first look at a tab: the turn may have begun long before.
        if (tab.state !== "working" || (before !== "idle" && before !== "exited") || isHeld(folder)) continue;
        without.add(folder);
        // One that had the list at its start is told of no change in the middle of it.
        void dueOrNone(folder).then((list) => {
          if (!list) without.delete(folder);
        });
      }
    },
    forget(folder) {
      tell(folder, undefined);
      seen.delete(folder);
      without.delete(folder);
    },
    async forGroupLeader(groupId) {
      const lines = lists.lines(groupId, await projects());
      return { text: directionsText(lines), lines: heldOf(lines) };
    },
  };
}
