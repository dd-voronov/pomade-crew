// The names of files in a card's prose: where each one stands, and the text with the found ones made links. The
// backend reads the names here to look for them, and the UI reads the same text again to draw them, so both see the
// same names. Whether a name is a file's is not decided here: what no file matches stays plain text.

import type { Card, EmitCardParams, ThreadEntry } from "pomade-kit/cards";

import type { CardFileLink } from "./api.ts";
import { decodeEntities, escapeAttribute, type HtmlTag, htmlTags, withAttributes } from "./htmlTags.ts";

/** A place in a text that may name a file. */
export type FileName = {
  start: number;
  end: number;
  /** The name or path as it is looked for: with no line number, and with its character references read. */
  word: string;
  /** The whole of an html code span. */
  code?: true;
  /** The part shown for all of it: the words of a Markdown link, and a code span without its backticks. */
  label?: { start: number; end: number };
  /** An `<a>` of the author's that leads to a file. */
  tag?: HtmlTag;
  /** What to look for inside it when no file has this name. */
  parts?: FileName[];
};

/** The longest path looked for. */
const WORD_MAX = 300;
const EDGE = `\\s"'<>()\\[\\]{}|,;:&“”‘’«»…—\`=`;
/**
 * In turn: the mark of a code block, a code span, a Markdown link, a web address and an e-mail address, which are
 * passed by, and a word with the line number it may end in.
 */
const PIECE = new RegExp(
  [
    "(```)",
    "`([^`\\n]+)`",
    `\\[([^\\]\\n]{1,300})\\]\\((?:<([^<>\\n]+)>|&lt;([^<>\\n]+?)&gt;|([^\\s()]+))(?:\\s+"[^"\\n]*")?\\)`,
    `(?:[a-z][a-z0-9+.-]*:\\/\\/|mailto:|www\\.)[^\\s<>"'\`)\\]]+`,
    `[^${EDGE}@]+@[^${EDGE}@/]+\\.[a-z]{2,}(?![^${EDGE}])`,
    `([^${EDGE}]+)((?::\\d+){0,2})`,
  ].join("|"),
  "giu",
);

/** A last segment with an extension that has a letter in it, or a name that starts with a dot. */
const NAMED = /(?:^|\/)(?:[^/]*[^/.]\.(?=\p{N}*\p{L})[\p{L}\p{N}]{1,12}|\.\p{L}[^/]*)$/u;
/** What a pattern, a variable and an ellipsis have, and no path. */
const NO_PATH = /[*?$\\<>|\n]|\.{3}|:\/\//;
const SCHEME = /^(?:[a-z][a-z0-9+.-]+:|\/\/|#|$)/i;

const segmentsOf = (word: string): string[] => word.split("/").filter((segment) => segment !== "" && segment !== ".");
const isPathLike = (word: string): boolean => word.length <= WORD_MAX && !NO_PATH.test(word) && !word.endsWith("/");
/** Whether a word in running text may be a file: it has an extension or folders. */
const isLikely = (word: string): boolean => isPathLike(word) && (NAMED.test(word) || segmentsOf(word).length > 1);
/** Whether a whole code span may be: also a name with spaces, and one with no extension, such as `LICENSE`. */
const isLikelyWhole = (word: string): boolean => isPathLike(word) && (NAMED.test(word) || (!/\s/.test(word) && (segmentsOf(word).length > 1 || /^[\p{L}\p{N}_-]*\p{L}[\p{L}\p{N}_-]*$/u.test(word))));

/**
 * Whether the word was written as a path to a file, so that its agent is told when nothing is there. `and/or`,
 * `origin/main` and `example.com/page.html` have a slash and are none.
 */
export function isWrittenPath(word: string): boolean {
  const [first = "", ...rest] = segmentsOf(word);
  return rest.length > 0 && NAMED.test(word) && !/\s/.test(word) && (/^[./~]/.test(word) || !/^[^.]+\.\p{L}{2,}$/u.test(first));
}

const withoutLine = (word: string): string => word.replace(/(?::\d+){1,2}$/, "");

/** The file an address in a link leads to; undefined for a web address, a place on the page and a folder. */
function wordOfAddress(address: string): string | undefined {
  const path = address.trim().replace(/^file:\/\//i, "");
  if (SCHEME.test(path)) return undefined;
  const [bare = ""] = withoutLine(path).split(/[#?]/);
  let word = bare;
  try {
    word = decodeURIComponent(bare);
  } catch {
    // A percent sign of its own.
  }
  return word !== "" && isPathLike(word) ? word : undefined;
}

type Reading = {
  /** Reads character references, in html. */
  decode: (text: string) => string;
  /** Inside a code block fenced with three backticks; it may go on over several texts. */
  fenced: boolean;
};

/** The names in a run of text that starts at `offset`. */
function namesInRun(text: string, offset: number, reading: Reading): FileName[] {
  const names: FileName[] = [];
  for (const match of text.matchAll(PIECE)) {
    const [whole, fence, code, label, angled, escaped, address, word] = match;
    const at = offset + match.index;
    if (fence !== undefined) reading.fenced = !reading.fenced;
    if (fence !== undefined || reading.fenced) continue;
    if (code !== undefined) {
      // A link stands out by itself, so the backticks around it go.
      const isAll = (name: FileName): boolean => name.end - name.start === code.trim().length;
      names.push(...wholeSpan(code, at + 1, reading).map((name) => (isAll(name) ? { ...name, start: at, end: at + whole.length, label: { start: name.start, end: name.end } } : name)));
    }
    else if (label !== undefined) {
      const found = wordOfAddress(reading.decode(angled ?? escaped ?? address ?? ""));
      if (found !== undefined) names.push({ start: at, end: at + whole.length, word: found, label: { start: at + 1, end: at + 1 + label.length } });
    } else if (word !== undefined) {
      // Bold marks and the end of a sentence are no part of a name.
      const [before = ""] = /^\*+/.exec(word) ?? [];
      const bare = word.slice(before.length).replace(/[*.!?]+$/, "");
      if (!isLikely(bare)) continue;
      const isWhole = before.length + bare.length === word.length;
      const start = at + before.length;
      names.push({ start, end: isWhole ? at + whole.length : start + bare.length, word: bare });
    }
  }
  return names;
}

/** A code span: one name if it may be one, else the names in it, as in `cat docs/plan.md`. */
function wholeSpan(text: string, offset: number, reading: Reading): FileName[] {
  const word = withoutLine(reading.decode(text).trim());
  const parts = namesInRun(text, offset, { ...reading, fenced: false });
  if (!isLikelyWhole(word)) return parts;
  const start = offset + text.length - text.trimStart().length;
  const inside = /\s/.test(word) ? parts : [];
  return [{ start, end: start + text.trim().length, word, ...(inside.length > 0 ? { parts: inside } : {}) }];
}

export const namesInText = (text: string): FileName[] => namesInRun(text, 0, { decode: (same) => same, fenced: false });

/** Elements whose text is code, a control's or a drawing's. */
const NO_PROSE: ReadonlySet<string> = new Set(["pre", "script", "style", "textarea", "title", "xmp", "iframe", "noembed", "noframes", "button", "select", "svg", "math", "kbd", "canvas", "audio", "video"]);

/** The names in html, in order: in its text, its code spans and the links its author made. */
export function namesInMarkup(html: string): FileName[] {
  const names: FileName[] = [];
  const reading: Reading = { decode: decodeEntities, fenced: false };
  // A comment is no text, and keeps its place.
  const text = html.replace(/<!--[\s\S]*?(?:-->|$)|<[!?][^>]*>/g, (gone) => " ".repeat(gone.length));
  const tags = htmlTags(html);
  let passing: string | undefined;
  let depth = 0;
  let at = 0;
  tags.forEach((tag, index) => {
    if (passing === undefined) names.push(...inRun(at, tag.start, tags[index - 1], tag));
    at = tag.end;
    if (passing !== undefined) {
      if (tag.name === passing) depth += tag.closes ? -1 : 1;
      if (depth === 0) passing = undefined;
    } else if (!tag.closes && (tag.name === "a" || NO_PROSE.has(tag.name))) {
      passing = tag.name;
      depth = 1;
      const word = tag.name === "a" ? wordOfAddress(tag.attributes.get("href")?.value ?? "") : undefined;
      if (word !== undefined) names.push({ start: tag.start, end: tag.end, word, tag });
    }
  });
  if (passing === undefined) names.push(...inRun(at, html.length));
  return names;

  function inRun(start: number, end: number, before?: HtmlTag, after?: HtmlTag): FileName[] {
    const run = text.slice(start, end);
    const isSpan = before?.name === "code" && !before.closes && after?.name === "code" && after.closes;
    if (!isSpan || reading.fenced) return namesInRun(run, start, reading);
    return wholeSpan(run, start, reading).map((name) => (name.end - name.start === run.trim().length ? { ...name, code: true } : name));
  }
}

/** Every word of the names, those inside a longer one too. */
const wordsOf = (names: readonly FileName[]): string[] => names.flatMap(({ word, parts = [] }) => [word, ...wordsOf(parts)]);

/** The words of these that were written as paths and that nothing in `there` answers to. */
export function writtenPaths(names: readonly FileName[], isThere: (word: string) => boolean): string[] {
  return [...new Set(names.flatMap(({ word, parts = [] }) => (isThere(word) ? [] : isWrittenPath(word) ? [word] : writtenPaths(parts, isThere))))];
}

/** The prose of a card: its title and its steps, and what was said on it, are text; its body is html. */
export type CardProse = { title?: string | undefined; body?: string | undefined; steps?: readonly string[]; lines?: readonly string[] };

export const namesInProse = ({ title = "", body = "", steps = [], lines = [] }: CardProse): FileName[] => [...namesInMarkup(body), ...[title, ...steps, ...lines].flatMap(namesInText)];
export const wordsInProse = (prose: CardProse): string[] => [...new Set(wordsOf(namesInProse(prose)))];

type Step = Partial<Record<"title" | "target" | "consequence" | "whyOnlyYou" | "goal", string | undefined>>;
const wordsOfStep = ({ title, target, consequence, whyOnlyYou, goal }: Step): string[] => [title, target, consequence, whyOnlyYou, goal].filter((text) => text !== undefined);

/** What a call puts on a card. */
export const proseOfCall = ({ title, body, reply, required_actions = [] }: EmitCardParams, bodyFile?: string): CardProse => ({
  title,
  body: body ?? bodyFile,
  steps: required_actions.flatMap(wordsOfStep),
  lines: reply === undefined ? [] : [reply],
});

/** A card with its thread. */
export const proseOfCard = ({ title, body, requiredActions = [], afterMerge = [] }: Card, thread: readonly ThreadEntry[]): CardProse => ({
  title,
  body,
  steps: [...requiredActions, ...afterMerge].flatMap(wordsOfStep),
  lines: thread.flatMap((entry) => (entry.kind === "message" ? [entry.message.text] : [])),
});

/** A run of the text as it is, or a link: `link` is its number in the card's list. */
export type Piece = { text: string; link?: number; name?: FileName };

/** The text cut at its links; a name no link has is a part of the text around it. */
export function piecesOf(text: string, names: readonly FileName[], links: readonly CardFileLink[]): Piece[] {
  const numbers = new Map(links.map(({ name }, number) => [name, number]));
  const pieces: Piece[] = [];
  let at = 0;
  const draw = (all: readonly FileName[]): void => {
    for (const name of all) {
      const link = numbers.get(name.word);
      if (link === undefined && !name.tag) {
        draw(name.parts ?? []);
        continue;
      }
      if (name.start > at) pieces.push({ text: text.slice(at, name.start) });
      const { start, end } = name.label ?? name;
      pieces.push({ text: text.slice(start, end), name, ...(link !== undefined ? { link } : {}) });
      at = name.end;
    }
  };
  draw(names);
  if (at < text.length) pieces.push({ text: text.slice(at) });
  return pieces;
}

/** What a link says when the pointer rests on it. */
export const linkHint = ({ paths }: CardFileLink): string => (paths.length === 1 ? (paths[0] ?? "") : `${paths.length} files have this name`);

/**
 * Html with its file names as links, each with its number in the card's list in `data-crew-file`. An author's own
 * link to a file that was not found is marked `data-crew-no-file`, and is drawn as text.
 */
export function withFileLinks(html: string, links: readonly CardFileLink[]): string {
  return piecesOf(html, namesInMarkup(html), links)
    .map(({ text, link: number, name }) => {
      const link = number === undefined ? undefined : links[number];
      if (name?.tag) return withAttributes(html, name.tag, link ? { href: "#", "data-crew-file": String(number), title: linkHint(link) } : { "data-crew-no-file": "" });
      return link ? `<a href="#" data-crew-file="${number}"${name?.code ? " data-crew-whole" : ""} title="${escapeAttribute(linkHint(link))}">${text}</a>` : text;
    })
    .join("");
}
