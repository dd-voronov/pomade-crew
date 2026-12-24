// The lines a session view holds, and what it reads off them. `callsThatRun`, `liveWords`, `cardOf`, `diffWords` and
// `elapsedWords` are Infinitary's (`src/renderer/src/cards/crewmateState.ts`, `src/shared/crewTranscript.ts`): MIT License,
// Copyright (c) 2026 Infinitary Labs, Inc. (`LICENSE` beside this file).

import type { SessionCard, SessionEarlier, SessionLine, SessionLines, ToolLine } from "../../engine/sessionApi";

/** `1,240 earlier lines`. */
export const plural = (count: number, what: string): string => `${count.toLocaleString("en-US")} ${what}${count === 1 ? "" : "s"}`;

/** `from` is the place of `lines[0]` in the session, `oldest` that of the first line that can be read. */
export type HeldLines = { from: number; oldest: number; revision: string; lines: readonly SessionLine[] };

/** What is held after an answer; undefined when the answer does not fit, and all is to be read anew. */
export function linesAfter(held: HeldLines | undefined, { base, from, lines, oldest, revision }: SessionLines): HeldLines | undefined {
  if (base === null) return { from, oldest, revision, lines };
  if (held?.revision !== base || from > held.from + held.lines.length) return undefined;
  if (from <= held.from) return { from, oldest, revision, lines };
  return { from: held.from, oldest, revision, lines: [...held.lines.slice(0, from - held.from), ...lines] };
}

export function withEarlier(held: HeldLines, { from, lines, oldest }: SessionEarlier): HeldLines {
  // They were asked for before the ones held: anything else came too late.
  return from + lines.length === held.from ? { ...held, from, oldest, lines: [...lines, ...held.lines] } : held;
}

/** The calls that run now: while the turn runs, those without an answer after the last line that reached the agent. */
export function callsThatRun(lines: readonly SessionLine[], working: boolean): ReadonlySet<string> {
  const running = new Set<string>();
  if (!working) return running;
  for (const line of [...lines].reverse()) {
    if (line.kind === "sent" && line.waits === undefined) break;
    if (line.kind === "tool" && line.result === null) running.add(line.id);
  }
  return running;
}

/** What the agent writes now; nothing once the lines hold it, so that no word stands there twice. */
export function liveWords(lines: readonly SessionLine[], live: string): string {
  const text = live.trim();
  const last = [...lines].reverse().find((line) => line.kind === "said");
  return text !== "" && last?.kind === "said" && last.text.includes(text) ? "" : text;
}

/** The card a line names: by the id its author gave it, else the newest of its title. */
export function cardOf(cards: readonly SessionCard[], { named, title }: { named: string | null; title: string }): SessionCard | undefined {
  // The engine puts the task before the id.
  const known = named === null ? undefined : cards.find(({ id }) => id === named || id.endsWith(`-${named}`));
  return known ?? cards.find((card) => card.title === title);
}

export function diffWords({ added, removed }: NonNullable<ToolLine["diff"]>): string {
  const [put, took] = [added > 0 ? `added ${plural(added, "line")}` : "", removed > 0 ? `removed ${plural(removed, "line")}` : ""];
  const words = [put, took].filter(Boolean).join(", ") || "no change";
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

/** `12s`, `4m 05s`, `1h 02m`. */
export function elapsedWords(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${String(seconds % 60).padStart(2, "0")}s`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

export function sizeWords(bytes: number): string {
  if (bytes < 1024) return plural(bytes, "byte");
  return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Of a text in several lines, the first and the rest. */
export function firstLine(text: string): { first: string; rest: string } {
  const end = text.indexOf("\n");
  return end < 0 ? { first: text, rest: "" } : { first: text.slice(0, end), rest: text.slice(end + 1) };
}
