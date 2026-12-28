// What Crew's backend answers about what is inside a session of its own agents, for the session view: how full its
// context is and with what, what it was given to read and where each part came from, its tools and the files it read.
// Types only, so any side may read it.

import type { EngineGivenFrom } from "./contract.ts";

/** A file an agent was given or read. */
export type InsideFile = {
  /** For `tabs.openFile`: relative to the workspace, absolute outside of it. */
  path: string;
  /** The project it lies in, or the workspace's own id. */
  projectId: string;
  /** Its path as the Owner knows it: a crewmate's copy of its project is named by the project. */
  shown: string;
  /** Not there any more. */
  gone: boolean;
};

/** One source of what an agent read. `before`, `text` and `after` joined, part after part, are what it was given, to the letter. */
export type InsidePart = {
  kind: Exclude<EngineGivenFrom["kind"], "frame">;
  title: string;
  /** Where it came from, in words. */
  from: string;
  file?: InsideFile;
  /** The file says something else now than the agent was given. */
  changed?: true;
  /** What Crew put around it for the agent. */
  before: string;
  text: string;
  after: string;
};

/** A file of instructions the switch in Crew's settings kept from the agent. Its text is not here. */
export type InsideKeptOut = { file: InsideFile; from: string };

/** What one message told, as it was told last. */
export type InsideTold = {
  section: string;
  at: number;
  /** As many times it was told before; this one stands for those. */
  replaces: number;
  /** None: it was taken back. */
  parts: InsidePart[];
  keptOut: InsideKeptOut[];
  /** Parts Crew doesn't keep, by the engine's names. */
  without: string[];
};

/** A share of the context, in Claude Code's tokens. */
export type InsideShare = { kind: "instructions" | "tools" | "files" | "messages" | "other"; name: string; tokens: number };
export type InsideContext = {
  model: string;
  total: number;
  max: number;
  /** Where Claude Code sums the conversation up. */
  foldsAt: number | null;
  shares: InsideShare[];
  /** Kept free for that. */
  buffer: number;
  free: number;
  /** Of tools that are loaded only when the agent looks for them; not in the context. */
  deferred: number;
  /** Counted now; else what was counted last. */
  live: boolean;
  at: number;
};

/** `words`: what it is for, to the Owner; empty when nobody wrote it. `text`: what the agent reads of it; null when Claude Code keeps it to itself. */
export type InsideTool = { name: string; words: string; text: string | null; tokens: number | null };

/** `tokens`: about how much it takes now; null while nothing tells it. `out`: how many of its readings are in the context no more. */
export type InsideRead = InsideFile & { times: number; at: number; tokens: number | null; out: number };

export type InsideAnswer =
  | {
      status: "ok";
      /** Null: Claude Code never told. */
      context: InsideContext | null;
      /** What the last answer took in, by the session's own record. */
      full: { tokens: number; at: number } | null;
      /** Null: the conversation began before Crew kept it. */
      opening: { at: number; parts: InsidePart[]; keptOut: InsideKeptOut[] } | null;
      told: InsideTold[];
      /** What Claude Code adds and doesn't give out. */
      own: {
        /** Its instructions for coding stand before the opening. `tokens`: theirs and the opening's together. */
        preset: { tokens: number | null } | null;
        notes: { name: string; tokens: number }[];
      };
      tools: {
        /** Null: they were not kept. */
        crew: InsideTool[] | null;
        /** Commands of the shell. */
        commands: InsideTool[];
        claude: InsideTool[];
        skills: string[];
      };
      /** Read with the reading tool, the one that takes the most of the context first. */
      files: InsideRead[];
    }
  /** No such session, or it has not begun. */
  | { status: "missing" };
