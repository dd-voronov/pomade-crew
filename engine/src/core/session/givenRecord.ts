import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { HeldDirection } from "../knowledge/endedDirections";
import type { GivenPiece } from "./given";

/**
 * What a session was given, kept beside its record as `<sessionId>.given.ndjson`:
 * the text it opened with, the tools it has, what it was told besides, and
 * the last sizes its client named. It goes with the record's folder, and only
 * this account can read it. A session keeps none of its own transcript's
 * words here, and a failure to write costs the record alone, never a turn.
 */

export type GivenTool = { name: string; description: string; way: "tool" | "command" };

/** The client's own count of what is in the context. Every number is the client's. */
export type ContextUsage = {
  model: string;
  total: number;
  max: number;
  percentage: number;
  /** Where the client folds the conversation by itself. */
  foldsAt?: number;
  categories: { id?: string; name: string; tokens: number; kind?: string; deferred?: true }[];
  /** The app's own tools. */
  tools: { name: string; tokens: number }[];
  calls: { name: string; call: number; result: number }[];
  attachments: { name: string; tokens: number }[];
};

export type GivenLine =
  /** `preset`: the client puts its own coding prompt before the parts. */
  | { kind: "opening"; at: number; preset: boolean; pieces: GivenPiece[] }
  | { kind: "tools"; at: number; tools: GivenTool[] }
  /** What the client says it has of its own. */
  | { kind: "client"; at: number; tools: string[]; skills: string[] }
  /** Told in a message. A later one of the same section stands for it; no pieces: it holds no more. */
  | ({ kind: "told"; at: number } & Told)
  | { kind: "usage"; at: number; usage: ContextUsage };

const SUFFIX = ".given.ndjson";
const OWNER_ONLY = 0o600;

/** Beside a transcript copy. */
export const givenPathOf = (transcriptPath: string): string =>
  transcriptPath.replace(/\.jsonl$/, "") + SUFFIX;

/** Undefined when nothing was kept; a line cut short by a crash is left out. */
export function readGiven(transcriptPath: string): GivenLine[] | undefined {
  const path = givenPathOf(transcriptPath);
  if (!existsSync(path)) return undefined;
  return readFileSync(path, "utf8")
    .split("\n")
    .flatMap((line): GivenLine[] => {
      try {
        return line ? [JSON.parse(line) as GivenLine] : [];
      } catch {
        return [];
      }
    });
}

export type Told = {
  section: string;
  pieces: GivenPiece[];
  without?: string[];
  /** The standing directions the section named, one by one. */
  held?: readonly HeldDirection[];
};

/** One conversation's file, by the path of its transcript, which a renewal changes. */
export class GivenRecord {
  /** What stands in the file, by what it is, so nothing is written twice. */
  private standing: { path: string; last: Map<string, string> } | undefined;

  constructor(
    private readonly transcriptPath: () => string,
    private readonly now: () => number,
    private readonly note: (line: string) => void,
  ) {}

  /** What a conversation that begins now opens with. One the client resumes keeps the opening it had, as the client does. */
  opening(preset: boolean, pieces: GivenPiece[]): void {
    this.tried(() => {
      const path = givenPathOf(this.transcriptPath());
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, "", { mode: OWNER_ONLY });
      chmodSync(path, OWNER_ONLY);
      this.standing = { path, last: new Map() };
    });
    this.add({ kind: "opening", at: this.now(), preset, pieces });
  }

  tools(tools: GivenTool[]): void {
    this.addNew("tools", { kind: "tools", at: this.now(), tools });
  }

  client(tools: string[], skills: string[]): void {
    this.addNew("client", { kind: "client", at: this.now(), tools, skills });
  }

  told(told: readonly Told[]): void {
    for (const each of told)
      this.addNew(`told ${each.section}`, { kind: "told", at: this.now(), ...each });
  }

  /** The standing directions this conversation was told last; undefined when it was told of none. */
  directions(): readonly HeldDirection[] | undefined {
    try {
      const told = this.held().last.get("told directions");
      return told === undefined ? undefined : (JSON.parse(told) as Told).held;
    } catch {
      return undefined;
    }
  }

  usage(usage: ContextUsage): void {
    this.addNew("usage", { kind: "usage", at: this.now(), usage });
  }

  private addNew(name: string, line: GivenLine): void {
    const { at: _at, ...rest } = line;
    const key = JSON.stringify(rest);
    this.tried(() => {
      const { last } = this.held();
      if (last.get(name) === key) return;
      last.set(name, key);
      this.add(line);
    });
  }

  private held(): { path: string; last: Map<string, string> } {
    const path = givenPathOf(this.transcriptPath());
    if (this.standing?.path === path) return this.standing;
    const last = new Map<string, string>();
    for (const { at: _at, ...rest } of readGiven(this.transcriptPath()) ?? [])
      last.set(rest.kind === "told" ? `told ${rest.section}` : rest.kind, JSON.stringify(rest));
    this.standing = { path, last };
    return this.standing;
  }

  private add(line: GivenLine): void {
    this.tried(() => {
      const path = givenPathOf(this.transcriptPath());
      mkdirSync(dirname(path), { recursive: true });
      appendFileSync(path, `${JSON.stringify(line)}\n`, { mode: OWNER_ONLY });
    });
  }

  private tried(write: () => void): void {
    try {
      write();
    } catch (error) {
      // i18n-exempt: a log line, not shown
      this.note(`what the session was given was not kept: ${(error as NodeJS.ErrnoException).code ?? "failed"}`);
    }
  }
}

/** What a live session keeps of what it is given, and says of its context. */
export type SessionGiven = {
  told(told: readonly Told[]): void;
  /** Kept once the client read the message with exactly this text. */
  toldWhenRead(message: string, told: readonly Told[]): void;
  /** The standing directions it was told last. */
  directions(): readonly HeldDirection[] | undefined;
  /** The client's own count, kept too. Starts no client and no turn: undefined while none runs. */
  usage(): Promise<ContextUsage | undefined>;
};
