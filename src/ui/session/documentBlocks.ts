// A text of an agent's instructions as blocks of a document: the Markdown its writers use. What it doesn't know stays as
// the words it is; nothing of the text is ever taken for HTML.

export type ListItem = { words: string; depth: number; /** A number, a dot, or a box that is ticked or not. */ mark: string };
export type Block =
  | { kind: "heading"; level: number; words: string }
  | { kind: "words" | "quote"; words: string }
  | { kind: "list"; items: ListItem[] }
  | { kind: "code"; text: string }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "line" };

const FENCE = /^\s*(`{3,}|~{3,})(.*)$/;
const HEADING = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const ITEM = /^(\s*)([-*+]|\d{1,4}[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/;
const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^ {0,3}>\s?(.*)$/;
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

/** A cell's own bar is written `\|`, and one in code is no cell's end. */
function cellsOf(row: string): string[] {
  const cells = [""];
  let code = false;
  const inner = row.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "");
  for (let at = 0; at < inner.length; at += 1) {
    const each = inner[at] ?? "";
    if (each === "\\" && inner[at + 1] === "|") {
      cells[cells.length - 1] += "|";
      at += 1;
    } else if (each === "|" && !code) cells.push("");
    else {
      if (each === "`") code = !code;
      cells[cells.length - 1] += each;
    }
  }
  return cells.map((cell) => cell.trim());
}

/** `wrapped`: a line's end is only where its writer's editor wrapped it. Else each line stays a line. */
export function blocksOf(text: string, wrapped: boolean): Block[] {
  const lines = text.split(/\r?\n/);
  const blocks: Block[] = [];
  const glue = wrapped ? " " : "\n";
  let open = false;
  /** Widths of the lists that are open, the outermost first. */
  let depths: number[] = [];
  let at = 0;
  if (lines[0] === "---") {
    const end = lines.indexOf("---", 1);
    if (end > 1) {
      blocks.push({ kind: "code", text: lines.slice(1, end).join("\n") });
      at = end + 1;
    }
  }
  for (; at < lines.length; at += 1) {
    const line = lines[at] ?? "";
    const last = blocks.at(-1);
    const fence = FENCE.exec(line);
    if (fence && !(fence[1]?.startsWith("`") && fence[2]?.includes("`"))) {
      const mark = fence[1] ?? "";
      const indent = /^\s*/.exec(line)?.[0].length ?? 0;
      const code: string[] = [];
      for (at += 1; at < lines.length; at += 1) {
        const each = lines[at] ?? "";
        if (each.trim().startsWith(mark) && each.trim().replaceAll(mark[0] ?? "", "") === "") break;
        code.push(each.slice(Math.min(indent, /^\s*/.exec(each)?.[0].length ?? 0)));
      }
      blocks.push({ kind: "code", text: code.join("\n") });
      open = false;
      continue;
    }
    if (line.trim() === "") {
      open = false;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ kind: "heading", level: heading[1]?.length ?? 1, words: heading[2] ?? "" });
      open = false;
      continue;
    }
    if (RULE.test(line)) {
      blocks.push({ kind: "line" });
      open = false;
      continue;
    }
    if (line.includes("|") && !open && TABLE_RULE.test(lines[at + 1] ?? "") && (lines[at + 1] ?? "").includes("|")) {
      const head = cellsOf(line);
      const rows: string[][] = [];
      for (at += 2; at < lines.length && (lines[at] ?? "").includes("|"); at += 1) rows.push(cellsOf(lines[at] ?? ""));
      at -= 1;
      blocks.push({ kind: "table", head, rows });
      continue;
    }
    const item = ITEM.exec(line);
    if (item) {
      const [, space = "", sign = "", box, words = ""] = item;
      const wide = space.replaceAll("\t", "    ").length;
      const list = last?.kind === "list" ? last : undefined;
      depths = list ? depths.filter((each) => each < wide) : [];
      depths.push(wide);
      const next = { words, depth: depths.length - 1, mark: box === undefined ? (/\d/.test(sign) ? sign : "•") : box === " " ? "☐" : "☑" };
      if (list) list.items.push(next);
      else blocks.push({ kind: "list", items: [next] });
      open = true;
      continue;
    }
    const quote = QUOTE.exec(line);
    if (quote) {
      if (open && last?.kind === "quote") last.words += glue + (quote[1] ?? "");
      else blocks.push({ kind: "quote", words: quote[1] ?? "" });
      open = true;
      continue;
    }
    if (last?.kind === "list" && (open || /^\s{2,}/.test(line))) {
      const into = last.items.at(-1);
      if (into) into.words += (open ? glue : "\n") + line.trim();
      open = true;
    } else if (open && (last?.kind === "words" || last?.kind === "quote")) last.words += glue + line.trim();
    else {
      blocks.push({ kind: "words", words: line.trim() });
      open = true;
    }
  }
  return blocks;
}

export type Span = { kind: "plain" | "strong" | "soft" | "code"; text: string } | { kind: "link"; text: string; url: string };
const SPANS = /(`+)(?!`)(.+?)(?<!`)\1(?!`)|\*\*(?=\S)(.+?)(?<=\S)\*\*|(?<![\w*])\*(?=[^\s*])([^*\n]+?)(?<=\S)\*(?![\w*])|(?<!\w)_(?=[^\s_])([^_\n]+?)(?<=\S)_(?!\w)|\[([^\][\n]+)\]\(([^()\s]+)\)/gs;

/** The words of a block with what is written stronger, softer or as code in them. */
export function spansOf(words: string): Span[] {
  const spans: Span[] = [];
  let done = 0;
  for (const found of words.matchAll(SPANS)) {
    const [whole, , code, strong, star, under, link, url] = found;
    if (found.index > done) spans.push({ kind: "plain", text: words.slice(done, found.index) });
    done = found.index + whole.length;
    if (code !== undefined) spans.push({ kind: "code", text: code.trim() || code });
    else if (strong !== undefined) spans.push({ kind: "strong", text: strong });
    else if (link !== undefined && url !== undefined) spans.push({ kind: "link", text: link, url });
    else spans.push({ kind: "soft", text: star ?? under ?? "" });
  }
  if (done < words.length) spans.push({ kind: "plain", text: words.slice(done) });
  return spans;
}

export type SaidDirection = { id: string; text: string; about: string };
const wordOf = (value: unknown): string => (typeof value === "string" ? value : "");

/** The Owner's directions as an agent reads them: words, then a line of JSON for each. */
export function directionsIn(text: string): (string | SaidDirection)[] {
  return text.split("\n").map((line) => {
    if (!line.startsWith("{")) return line;
    try {
      const said = JSON.parse(line) as Record<string, unknown>;
      if (typeof said.text !== "string") return line;
      const project = wordOf(said.project);
      return { id: wordOf(said.id), text: said.text, about: [wordOf(said.id), wordOf(said.scope), project].filter((each, at, all) => each !== "" && all.indexOf(each) === at).join(" · ") };
    } catch {
      return line;
    }
  });
}
