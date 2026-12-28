// Cuts the Owner's message into numbered pieces and puts pieces together again, so that whoever sorts a message names
// numbers and never writes a word of it. All pieces joined are the message, character for character.

/** Opens or closes a block of code; the run of marks that closes it is at least as long. */
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const QUOTE = /^ {0,3}>/;
/** Inside a sentence: after a comma, a semicolon, a colon or a dash, before the space that follows. */
const PAUSE = /(?<=\S[,;:]|\s[-–—]|\S—)(?=\s)/u;

const sentences = new Intl.Segmenter(undefined, { granularity: "sentence" });

/** Lines with their ends; a block of code and a quoted one are one line each. */
function linesOf(text: string): { text: string; whole: boolean }[] {
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const parts: { text: string; whole: boolean }[] = [];
  for (let at = 0; at < lines.length; ) {
    const line = lines[at] ?? "";
    const fence = FENCE.exec(line)?.[1];
    let end = at + 1;
    if (fence !== undefined) {
      const closes = (each: string): boolean => {
        const marks = FENCE.exec(each)?.[1];
        return marks !== undefined && marks[0] === fence[0] && marks.length >= fence.length && each.trim() === marks;
      };
      while (end < lines.length && !closes(lines[end] ?? "")) end += 1;
      end = Math.min(end + 1, lines.length);
    } else if (QUOTE.test(line)) while (end < lines.length && QUOTE.test(lines[end] ?? "")) end += 1;
    parts.push({ text: lines.slice(at, end).join(""), whole: fence !== undefined || QUOTE.test(line) });
    at = end;
  }
  return parts;
}

export type Piece = { text: string; /** Pieces of one sentence have the same number. What a colon announces is of the sentence before it. */ sentence: number };

/** The pieces of a message, in order. None is blank, but the only one of a blank message. */
export function piecesOf(message: string): Piece[] {
  const whole = linesOf(message).flatMap(({ text, whole: isWhole }) => (isWhole ? [[text]] : [...sentences.segment(text)].map(({ segment }) => segment.split(PAUSE))));
  const pieces: Piece[] = [];
  let blank = "";
  let sentence = 0;
  for (const parts of whole) {
    const last = pieces.at(-1);
    if (last) sentence = last.sentence + (last.text.trimEnd().endsWith(":") ? 0 : 1);
    for (const text of parts) {
      const before = pieces.at(-1);
      if (text.trim() !== "") {
        pieces.push({ text: blank + text, sentence });
        blank = "";
      } else if (before) before.text += text;
      else blank += text;
    }
  }
  return blank === "" ? pieces : [{ text: blank, sentence }];
}

export const cut = (message: string): string[] => piecesOf(message).map(({ text }) => text);

/** The words of the pieces with these numbers, from 1: neighbours as they stood, others on a line of their own. */
export function wordsOf(pieces: readonly string[], numbers: readonly number[]): string {
  const runs: string[] = [];
  let last = -1;
  for (const number of [...new Set(numbers)].sort((a, b) => a - b)) {
    const piece = pieces[number - 1] ?? "";
    if (number === last + 1 && runs.length > 0) runs[runs.length - 1] += piece;
    else runs.push(piece);
    last = number;
  }
  return runs.map((run) => run.trim()).join("\n");
}
