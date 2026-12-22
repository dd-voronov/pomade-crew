// How alike two texts are by git's own measure, the "similarity index" behind its renames. Git cuts each text
// into pieces, a line or 64 bytes of a longer one, adds up the bytes of the pieces both hold, and divides by the
// size of the larger text. It is computed here since git can be asked only about files in one repository or in
// two whole folders, and the originals are thousands of files outside the branch's repository.
// `similarity.test.ts` holds the numbers equal to git's.

/** Git reads a file as binary by a zero byte this near its start. */
const BINARY_LOOK = 8000;
const PIECE = 64;
/** Git tells pieces apart by a hash with this many values. */
const HASHES = 107_927;

const LF = 10;
const CR = 13;

export const isBinary = (content: Buffer): boolean => content.subarray(0, BINARY_LOOK).includes(0);

/** A text as the measure sees it: its size, and how many bytes each piece's hash stands for. */
export type Pieces = { size: number; bytes: Map<number, number> };

export function piecesOf(text: Buffer): Pieces {
  const bytes = new Map<number, number>();
  // Git's hash of a piece: two 32-bit halves, each shifted by 7 with the other's top bits.
  let low = 0;
  let high = 0;
  let length = 0;
  const endPiece = (): void => {
    const hash = ((low + Math.imul(high, 0x61)) >>> 0) % HASHES;
    bytes.set(hash, (bytes.get(hash) ?? 0) + length);
    low = high = length = 0;
  };
  for (let at = 0; at < text.length; at++) {
    const byte = text[at] ?? 0;
    // A Windows line end counts as a plain one.
    if (byte === CR && text[at + 1] === LF) continue;
    const before = low;
    low = (((low << 7) ^ (high >>> 25)) + byte) | 0;
    high = (high << 7) ^ (before >>> 25);
    length++;
    if (length === PIECE || byte === LF) endPiece();
  }
  if (length > 0) endPiece();
  return { size: text.length, bytes };
}

/** 0 to 1: the share of the larger text that the other holds too. */
export function similarity(a: Pieces, b: Pieces): number {
  const [few, many] = a.bytes.size <= b.bytes.size ? [a, b] : [b, a];
  let shared = 0;
  for (const [hash, bytes] of few.bytes) shared += Math.min(bytes, many.bytes.get(hash) ?? 0);
  const larger = Math.max(a.size, b.size);
  return larger === 0 ? 0 : shared / larger;
}

/** Whether two sizes alone rule a similarity of `least` out: the smaller text cannot fill that much of the larger. */
export const tooFarApart = (a: number, b: number, least: number): boolean => Math.min(a, b) < least * Math.max(a, b);
