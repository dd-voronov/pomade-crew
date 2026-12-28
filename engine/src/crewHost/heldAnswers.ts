/**
 * How much of an agent's context each answer of a tool takes now, from the
 * lines the Claude client wrote of the session.
 *
 * Nobody counts a single answer. What a request took in, less what the one
 * before it took in and wrote, is what came in between, by the provider's own
 * count, and the pieces that came share it by how many tokens their text looks
 * like. Where two requests say nothing about it (the first after a fold, the
 * answers no request took in yet, another model), a piece counts as its text
 * does elsewhere in the session. So every size is an estimate.
 */

type Entry = Record<string, unknown>;

/** Something that stands in the context by itself. */
export type Held = {
  /** Null: nothing tells it yet, as with a document no request took in. */
  tokens: number | null;
  /** Taken out of the context since, by a fold or by the client alone. */
  out: boolean;
};

/** A piece of what came in between two requests. A document's size can't be told from its data. */
type Piece = { of?: Holding } & ({ kind: "text"; weight: number } | { kind: "picture"; tokens: number } | { kind: "document" });
type Holding = Held & { line: unknown };
type Request = { model: unknown; took: number; wrote: number };
/** What came between two requests. `mixed`: something else left at the same time. */
type Gap = { before?: Request; after?: Request; mixed?: true; pieces: Piece[] };

/** Tokens for each unit of `weightOf`, where the session has nothing to learn it from. */
const USUAL = 1.3;
/** Past this many times what its text looks like, or under one part in as many, a gap holds something the record does not name. */
const BELIEVED = 2;
/** The provider's rule for a picture, and the most one takes. */
const PIXELS_PER_TOKEN = 750;
const PICTURE_MOST = 4784;
/**
 * Where an attachment of the client's keeps the words it gives. `addedLines`
 * and `addedBlocks` name tools that came and tell how to use their servers.
 * Those with none of these, such as the budget, give the agent a few lines.
 */
const WORDS = new Set(["content", "text", "prompt", "snippet", "source", "addedLines", "addedBlocks"]);
/** What describes a tool that came, which the agent gets whole. */
const DEFINITION = "definition";
/** The client's note for itself of the prompt as it stands; the agent has that already. */
const PROMPT_RECORD = "prompt_snapshot";

const fieldsOf = (value: unknown): Entry =>
  value !== null && typeof value === "object" ? (value as Entry) : {};
const listOf = (value: unknown): Entry[] => (Array.isArray(value) ? value.map(fieldsOf) : []);
const numberOf = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;

/**
 * How many tokens a text looks like, up to a factor that is the same for code,
 * prose and data; by length alone code would count for a third less than prose.
 */
export function weightOf(text: string): number {
  let weight = 0;
  for (const [, word, digits, space, foreign] of text.matchAll(
    // biome-ignore lint/suspicious/noControlCharactersInRegex: everything outside ASCII
    /([A-Za-z]+)|(\d+)|(\s+)|([^\x00-\x7f]+)|[^]/g,
  )) {
    if (word) weight += Math.ceil(word.length / 6);
    else if (digits) weight += Math.ceil(digits.length / 3);
    else if (space) weight += space === " " ? 0 : 1;
    else if (foreign) weight += foreign.length / 2.5;
    else weight += 0.75;
  }
  return weight;
}

/** What a picture takes, by its size in pixels; undefined when its data does not say. */
export function pictureTokens(base64: string): number | undefined {
  const data = Buffer.from(base64, "base64");
  const tokens = (width: number, height: number): number =>
    Math.min(PICTURE_MOST, Math.ceil((width * height) / PIXELS_PER_TOKEN));
  if (data.length >= 24 && data.readUInt32BE(0) === 0x89504e47)
    return tokens(data.readUInt32BE(16), data.readUInt32BE(20));
  if (data.length < 4 || data.readUInt16BE(0) !== 0xffd8) return undefined;
  // A JPEG names its size in its frame's header, after segments of any length.
  for (let at = 2; at + 9 <= data.length; at += 2 + data.readUInt16BE(at + 2)) {
    const mark = data.readUInt16BE(at);
    if (mark >= 0xffc0 && mark <= 0xffcf && ![0xffc4, 0xffc8, 0xffcc].includes(mark))
      return tokens(data.readUInt16BE(at + 7), data.readUInt16BE(at + 5));
    if (mark < 0xff00) return undefined;
  }
  return undefined;
}

const textPiece = (text: string): Piece => ({ kind: "text", weight: weightOf(text) });

function dataPiece(data: unknown): Piece {
  const tokens = typeof data === "string" ? pictureTokens(data) : undefined;
  return tokens === undefined ? { kind: "document" } : { kind: "picture", tokens };
}

/** The pieces of a message's content, or of an answer's. */
function piecesOf(content: unknown): Piece[] {
  if (typeof content === "string") return [textPiece(content)];
  return listOf(content).flatMap((block): Piece[] => {
    if (block.type === "text" && typeof block.text === "string") return [textPiece(block.text)];
    if (block.type !== "image" && block.type !== "document") return [];
    const source = fieldsOf(block.source);
    return [source.type === "text" ? textPiece(String(source.data)) : dataPiece(source.data)];
  });
}

function wordsIn(value: unknown, name = ""): string[] {
  if (name === DEFINITION) return [JSON.stringify(value)];
  if (typeof value === "string") return WORDS.has(name) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap((each) => wordsIn(each, name));
  return Object.entries(fieldsOf(value)).flatMap(([key, each]) => wordsIn(each, key));
}

/** The pieces of a file the client gives by itself, which the agent gets with the numbers of its lines. */
function filePieces(attachment: Entry): Piece[] {
  const file = fieldsOf(fieldsOf(attachment.content).file);
  if (typeof file.base64 === "string") return [dataPiece(file.base64)];
  const words = wordsIn(attachment.content).join("\n");
  return [textPiece(words.split("\n").map((line, at) => `${at + 1}\t${line}`).join("\n"))];
}

/** The lines a fold left in the context, by their ids. */
function keptBy(boundary: Entry, lines: readonly Entry[]): ReadonlySet<unknown> {
  const fold = fieldsOf(boundary.compactMetadata);
  const { uuids, allUuids } = fieldsOf(fold.preservedMessages);
  if (Array.isArray(uuids)) return new Set([...uuids, ...(Array.isArray(allUuids) ? allUuids : [])]);
  const { headUuid, tailUuid } = fieldsOf(fold.preservedSegment);
  const place = (uuid: unknown): number =>
    uuid === undefined ? -1 : lines.findIndex((line) => line.uuid === uuid);
  const head = place(headUuid);
  return new Set(head < 0 ? [] : lines.slice(head, place(tailUuid) + 1).map(({ uuid }) => uuid));
}

/** Gives every piece's tokens to what it is of. */
function measure(gaps: readonly Gap[]): void {
  const cameIn = ({ before, after, mixed }: Gap): number | undefined => {
    if (!before || !after || mixed || before.model !== after.model) return undefined;
    const tokens = after.took - before.took - before.wrote;
    return tokens > 0 ? tokens : undefined;
  };
  const looksLike = (pieces: readonly Piece[], usual: number): number =>
    pieces.reduce((sum, each) => {
      if (each.kind === "document") return sum;
      return sum + (each.kind === "text" ? each.weight * usual : each.tokens);
    }, 0);
  const believed = (times: number): boolean => times <= BELIEVED && times >= 1 / BELIEVED;

  const learned = { tokens: 0, weight: 0 };
  for (const gap of gaps) {
    const tokens = cameIn(gap);
    const weight = looksLike(gap.pieces, 1);
    if (tokens === undefined || gap.pieces.some(({ kind }) => kind !== "text")) continue;
    if (!believed(tokens / (weight * USUAL))) continue;
    learned.tokens += tokens;
    learned.weight += weight;
  }
  const usual = learned.weight > 0 ? learned.tokens / learned.weight : USUAL;

  for (const gap of gaps) {
    const tokens = cameIn(gap);
    const known = looksLike(gap.pieces, usual);
    const documents = gap.pieces.filter(({ kind }) => kind === "document").length;
    const pictures = gap.pieces.some(({ kind }) => kind === "picture");
    const times = tokens === undefined || known === 0 || documents > 0 ? 1 : tokens / known;
    // A picture is made smaller before it is read, by a rule of each model's.
    const share = pictures || believed(times) ? times : 1;
    for (const piece of gap.pieces) {
      const { of } = piece;
      if (!of || of.tokens === null) continue;
      if (piece.kind !== "document") of.tokens += looksLike([piece], usual) * share;
      else of.tokens = tokens === undefined ? null : of.tokens + Math.max(0, tokens - known) / documents;
    }
  }
}

/**
 * The answers by the id of their call, and the files the client gave by
 * itself, as it gives some back after a fold. `lines`: the client's own.
 */
export function heldAnswers(lines: readonly Entry[]): {
  answers: ReadonlyMap<string, Held>;
  given: readonly (Held & { path: string })[];
} {
  const answers = new Map<string, Holding>();
  const given: (Holding & { path: string })[] = [];
  const requests = new Map<unknown, Request>();
  const gaps: Gap[] = [];
  let gap: Gap = { pieces: [] };
  let last: Holding | undefined;
  const next = (before?: Request): void => {
    gaps.push(gap);
    gap = { ...(before ? { before } : {}), pieces: [] };
    last = undefined;
  };

  for (const line of lines) {
    if (line.isSidechain === true) continue;
    const message = fieldsOf(line.message);
    if (line.type === "assistant") {
      const usage = fieldsOf(message.usage);
      const took =
        numberOf(usage.input_tokens) +
        numberOf(usage.cache_read_input_tokens) +
        numberOf(usage.cache_creation_input_tokens);
      if (took === 0 || line.isApiErrorMessage === true) continue;
      const wrote = numberOf(usage.output_tokens);
      // One line for each block of a message, answers in between; the last one has the whole count.
      const known = requests.get(message.id);
      if (known) Object.assign(known, { took, wrote });
      else {
        const request = { model: message.model, took, wrote };
        requests.set(message.id, request);
        gap.after = request;
        next(request);
      }
    } else if (line.type === "system" && line.subtype === "compact_boundary") {
      const kept = keptBy(line, lines);
      for (const each of [...answers.values(), ...given]) each.out ||= !kept.has(each.line);
      next();
    } else if (line.type === "content-replacement" && line.agentId === undefined) {
      for (const { toolUseId, replacement } of listOf(line.replacements)) {
        const answer = answers.get(String(toolUseId));
        if (!answer) continue;
        answer.out = true;
        const others = gap.pieces.filter(({ of }) => of !== answer);
        if (others.length === gap.pieces.length) gap.mixed = true;
        else gap.pieces = [...others, textPiece(String(replacement))];
      }
    } else if (line.type === "attachment") {
      const attachment = fieldsOf(line.attachment);
      if (attachment.type === "file" && typeof attachment.filename === "string") {
        const file = { path: attachment.filename, tokens: 0, out: false, line: line.uuid };
        given.push(file);
        gap.pieces.push(...filePieces(attachment).map((piece) => ({ ...piece, of: file })));
      } else if (attachment.type !== PROMPT_RECORD)
        gap.pieces.push(textPiece(wordsIn(attachment).join("\n")));
    } else if (line.type === "user") {
      const results = listOf(message.content).filter(({ type }) => type === "tool_result");
      for (const { tool_use_id: id, content } of results) {
        if (typeof id !== "string") continue;
        const stands = answers.get(id);
        if (stands) {
          // The client wrote it a second time: once more after a fold, it is in the context again.
          stands.out = false;
          continue;
        }
        const answer: Holding = { tokens: 0, out: false, line: line.uuid };
        answers.set(id, answer);
        gap.pieces.push(...piecesOf(content).map((piece) => ({ ...piece, of: answer })));
        last = answer;
      }
      // A document's data, and a page's picture, stand in a line of their own after the answer.
      const of = line.isMeta === true && results.length === 0 ? last : undefined;
      for (const piece of piecesOf(message.content))
        gap.pieces.push(of && piece.kind !== "text" ? { ...piece, of } : piece);
    }
  }
  gaps.push(gap);
  measure(gaps);
  return { answers, given };
}
