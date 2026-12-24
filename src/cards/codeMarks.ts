// The code in a plain text, a title or a line somebody said: what stands between backticks. A place with room shows it
// as code (`src/ui/core/CodeText.tsx`), any other without the marks.

import type { CardFileLink } from "./api.ts";
import { namesInText, type Piece, piecesOf } from "./fileNames.ts";

/** One without its pair is a letter like any other, and so are those of a code block. */
const SPAN = /(?<!`)`([^`\n]+)`(?!`)/g;

export const withoutCodeMarks = (text: string): string => text.replace(SPAN, "$1");

/** A part of a text, code or not, with the names of files in it as links. */
export type Run = { code: boolean; pieces: Pick<Piece, "text" | "link">[] };

export function runsOf(text: string, links: readonly CardFileLink[] = []): Run[] {
  const spans = [...text.matchAll(SPAN)].map(({ index, 0: whole }) => ({ start: index, end: index + whole.length }));
  const runs: (Run & { span: number | undefined })[] = [];
  const add = (span: number | undefined, piece: Run["pieces"][number]): void => {
    if (piece.text === "") return;
    const last = runs.at(-1);
    if (last && last.span === span) last.pieces.push(piece);
    else runs.push({ code: span !== undefined, span, pieces: [piece] });
  };
  let at = 0;
  for (const { text: words, link, name } of piecesOf(text, links.length === 0 ? [] : namesInText(text), links)) {
    if (name) {
      const within = spans.findIndex(({ start, end }) => name.start > start && name.end < end);
      add(within < 0 ? undefined : within, { text: withoutCodeMarks(words), ...(link === undefined ? {} : { link }) });
      at = name.end;
      continue;
    }
    const end = at + words.length;
    spans.forEach((span, number) => {
      if (span.end <= at || span.start >= end) return;
      add(undefined, { text: text.slice(at, Math.max(at, span.start)) });
      add(number, { text: text.slice(Math.max(at, span.start + 1), Math.min(end, span.end - 1)) });
      at = Math.min(end, span.end);
    });
    add(undefined, { text: text.slice(at, end) });
    at = end;
  }
  return runs.map(({ code, pieces }) => ({ code, pieces }));
}
