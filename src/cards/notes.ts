// The Owner's notes on parts of a card: their shape and bounds, and the text they are written in, in the card's
// thread and to its agent. What a note says of its part (its text, its heading, its label) was reported by the
// card's own frame, so it is the card's and is written on quoted lines alone; every other line is the Owner's.
// Which marks a cleaned line loses follows Pomade's `src/shared/page-quote.ts`.

import { cutText } from "../process/ported/shared/textCut.ts";

/** The part of a card a note is on. */
export type NotedPart = {
  /** What it is, in the kit's words for a block of a page; `text` for a selected passage. */
  kind: string;
  /** Its label or first words; "" for none. */
  label: string;
  /** The nearest heading above it; "" for none. */
  heading: string;
  /** The CSS path to a picked block; "" for a passage. */
  path: string;
  /** Its text; "" for a part with none, such as a picture. */
  quote: string;
};

export type CardNote = NotedPart & { comment: string };

/** The most a note says, and the words sent with notes: the most a card's reply takes. */
export const COMMENT_MAX = 4000;
export const NOTES_MAX = 20;
const QUOTE_MAX = 2000;
const NAME_MAX = 200;
const PATH_MAX = 1000;

/** Characters nobody sees, which could hide words or turn a line around; those some scripts join letters with stay. */
const UNSEEN = /(?![\u200c\u200d\u0600-\u0605\u06dd])[\p{Cc}\p{Cf}\p{Co}\p{Cs}]|[\u{e0100}-\u{e01ef}]/gu;
const LINE_BREAK = /\r\n|[\n\r\v\f\u0085\u2028\u2029]/;

const cleanLine = (text: string): string => text.replace(/\t/g, " ").replace(UNSEEN, "").trimEnd();
const oneLine = (text: string, max: number): string => cutText(text.split(LINE_BREAK).map(cleanLine).join(" ").replace(/\s+/g, " ").trim(), max);

/** The part with nothing in it but plain text of a bounded length. */
export function cleanPart({ kind, label, heading, path, quote }: NotedPart): NotedPart {
  const lines = cutText(quote, 2 * QUOTE_MAX).split(LINE_BREAK).map(cleanLine);
  return {
    kind: oneLine(kind, NAME_MAX),
    label: oneLine(label, NAME_MAX),
    heading: oneLine(heading, NAME_MAX),
    path: oneLine(path, PATH_MAX),
    quote: cutText(lines.join("\n").replace(/\n{3,}/g, "\n\n").trim(), QUOTE_MAX),
  };
}

/** A note from outside; undefined when it is none, or says nothing. */
export function readNote(value: unknown): CardNote | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { kind, label, heading, path, quote, comment } = value as Partial<Record<keyof CardNote, unknown>>;
  const fields = [kind, label, heading, path, quote, comment];
  if (!fields.every((field) => typeof field === "string")) return undefined;
  const [aKind, aLabel, aHeading, aPath, aQuote, said] = fields as [string, string, string, string, string, string];
  const words = said.trim();
  if (words === "" || words.length > COMMENT_MAX) return undefined;
  return { ...cleanPart({ kind: aKind, label: aLabel, heading: aHeading, path: aPath, quote: aQuote }), comment: words };
}

/** Where the part is, in the card's own words. */
export function placeWords({ kind, label, heading, quote }: NotedPart): string {
  const named = label !== "" && !quote.replace(/\s+/g, " ").startsWith(label) ? ` “${label}”` : "";
  return `${kind}${named}${heading !== "" && heading !== label ? `, under “${heading}”` : ""}`;
}

const QUOTED = "> ";
/** The Owner's words, with no line that reads as a quoted one. */
export const ownWords = (words: string): string => words.trim().replace(/^>/gm, " >");

type NoteForm = {
  /** With the path to each picked block, for an agent. */
  paths?: boolean;
  /** Each quote is cut here. */
  quoteMax?: number;
};

/** The words and then each note: its place and its quote on quoted lines, the comment under them. */
export function notesText(words: string, notes: readonly CardNote[], { paths = false, quoteMax = QUOTE_MAX }: NoteForm = {}): string {
  return [
    ...(words.trim() === "" ? [] : [ownWords(words)]),
    ...notes.map((note, at) => {
      const { path, quote, comment } = note;
      const short = quote.length > quoteMax;
      const quoted = [`[${at + 1}] ${placeWords(note)}${paths && path !== "" ? `, at ${path}` : ""}`, ...(quote === "" || quoteMax === 0 ? [] : (short ? `${cutText(quote, quoteMax)}…` : quote).split("\n"))];
      return `${quoted.map((line) => `${QUOTED}${line}`.trimEnd()).join("\n")}\n${ownWords(comment)}`;
    }),
  ].join("\n\n");
}

/** A line of the Owner's in a thread, apart: what is quoted from the card, its place first, and what they wrote. */
export type SaidPiece = { quoted: true; place: string; text: string } | { quoted: false; text: string };

export function saidPieces(text: string): SaidPiece[] {
  const pieces: { quoted: boolean; lines: string[] }[] = [];
  for (const line of text.split("\n")) {
    const quoted = line.startsWith(">");
    const last = pieces.at(-1);
    const content = quoted ? line.slice(QUOTED.length) : line;
    if (last?.quoted === quoted) last.lines.push(content);
    else pieces.push({ quoted, lines: [content] });
  }
  return pieces.flatMap(({ quoted, lines }): SaidPiece[] => {
    if (quoted) return [{ quoted, place: (lines[0] ?? "").replace(/^\[\d+\] /, ""), text: lines.slice(1).join("\n") }];
    const said = lines.join("\n").trim();
    return said === "" ? [] : [{ quoted, text: said }];
  });
}
