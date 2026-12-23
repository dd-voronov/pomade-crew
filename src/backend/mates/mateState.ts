// What Crew keeps of each group's first mate. Its session, what waits for it and what it has read are this Mac's own:
// `first-mates/<group's id>.json` in the app's machine-local state. The Owner's messages to it travel with the
// workspace, `<workspace>/Apps/pomade-crew/groups/<group's id>/messages.jsonl`, a JSON line each: a standing direction
// may name one of them for good.

import { randomBytes } from "node:crypto";
import { appendFileSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import { documentPathOf } from "../groupDocuments.ts";
import type { TaskAgent } from "../../tasks/record.ts";
import { whenThere, writeWhole } from "../taskFiles.ts";
import type { View } from "./contextView.ts";

export const MESSAGES_FILE = "messages.jsonl";

export type OwnersMessage = { id: string; at: number; text: string };

/** `begun`: its conversation has the first mate's instructions. */
export type MateSession = TaskAgent & { agentId: string; model?: string; effort?: string; begun: boolean };

/** What goes to the first mate with its next turn. */
export type Item =
  /** A message of the Owner's from the screen, by its id. */
  | { kind: "message"; id: string; text: string }
  /** The Owner's answer on a card of the first mate's; the id is the card's place. */
  | { kind: "answer"; id: string; text: string }
  /** Crew's news of its crew; one that does not wake it waits for a turn that something else begins. */
  | { kind: "news"; text: string; wakes: boolean };

/** A conversation that ended, until it is written down (`conversations.ts`) and its tab, when it still has one, is closed. */
export type Ended = { sessionId: string; at: number; summary?: string; tabId?: string; kept?: boolean };

/** The Owner pressed Start fresh. */
export type Fresh = {
  /** How the conversation was asked for its summary, and in which run of Pomade: by its own fold, or in words. */
  asked?: { how: "fold" | "words"; run: string };
  /** The summary is there, or there is none to be had: the new conversation can begin. */
  ready?: boolean;
};

export type MateState = {
  session?: MateSession | undefined;
  /** In the order they came. */
  waiting: Item[];
  /** A launch that has not come about yet, as far as Crew knows: the group's tabs there were, and how many items its prompt has. */
  launching?: (Omit<MateSession, "tabId" | "sessionId" | "begun"> & { tabs: string[]; items: number }) | undefined;
  /** What the launch's prompt had, until its conversation has begun: Pomade may tell that it was not handed over. */
  handed?: Item[] | undefined;
  /** What was told once, by name. */
  told: string[];
  /** When each answer was delivered, by its card's place. */
  answered: Record<string, number>;
  /** The run of Pomade in which the Owner acted last: nothing goes to the first mate in a later one before they do again. */
  actedIn?: string;
  /** The run of Pomade in which it was last seen at work, until its turn has ended. */
  atWork?: string | undefined;
  /** Pomade quit in the middle of its turn, and it has got nothing since; `goesOn` once the Owner pressed Continue all. */
  cutOff?: { goesOn?: true } | undefined;
  /** What the conversation has read of the facts, and when. */
  view?: View | undefined;
  readAt?: number | undefined;
  fresh?: Fresh | undefined;
  /** What the next conversation opens with, until it has begun. */
  summary?: string | undefined;
  ended?: Ended[];
  /** Its last words to the Owner. */
  reply?: { text: string; at: number };
};

const NOTHING: MateState = { waiting: [], told: [], answered: {} };

export type MateStates = {
  /** The groups something is kept of. */
  groups(): string[];
  read(groupId: string): MateState;
  put(groupId: string, state: MateState): void;
};

export function mateStates(state: string, say: (words: string) => void): MateStates {
  const folder = join(state, "first-mates");
  mkdirSync(folder, { recursive: true });
  const known = new Map<string, MateState>();
  for (const name of readdirSync(folder).filter((each) => each.endsWith(".json"))) {
    try {
      known.set(basename(name, ".json"), { ...NOTHING, ...(JSON.parse(readFileSync(join(folder, name), "utf8")) as Partial<MateState>) });
    } catch (error) {
      say(`what is kept of the first mate in ${name} cannot be read: ${String(error)}`);
    }
  }
  return {
    groups: () => [...known.keys()],
    read: (groupId) => known.get(groupId) ?? NOTHING,
    put(groupId, next) {
      // The document's path throws for an id that is no part of a path.
      documentPathOf(groupId);
      writeWhole(join(folder, `${groupId}.json`), `${JSON.stringify(next)}\n`);
      known.set(groupId, next);
    },
  };
}

export type OwnersMessages = {
  add(groupId: string, text: string, at: number): OwnersMessage;
  all(groupId: string): OwnersMessage[];
  has(groupId: string, id: string): boolean;
};

export function ownersMessages(workspace: string): OwnersMessages {
  const fileOf = (groupId: string): string => join(workspace, dirname(documentPathOf(groupId)), MESSAGES_FILE);
  const all = (groupId: string): OwnersMessage[] =>
    (whenThere(() => readFileSync(fileOf(groupId), "utf8")) ?? "").split("\n").flatMap((line) => {
      try {
        return line === "" ? [] : [JSON.parse(line) as OwnersMessage];
      } catch {
        // A line a stop cut short.
        return [];
      }
    });
  return {
    all,
    has: (groupId, id) => all(groupId).some((message) => message.id === id),
    add(groupId, text, at) {
      const message = { id: randomBytes(4).toString("hex"), at, text };
      mkdirSync(dirname(fileOf(groupId)), { recursive: true });
      appendFileSync(fileOf(groupId), `${JSON.stringify(message)}\n`);
      return message;
    },
  };
}
