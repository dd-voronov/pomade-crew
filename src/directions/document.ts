// A list of standing directions as a person reads and edits it, `DIRECTIONS.md`: each item of a Markdown list outside
// code is a direction. What is not said of a line by its last brackets holds without them: it is approved, and for
// everybody the list is for.
//
//   - Ask before you add a dependency.
//   - Keep every question under 200 characters. [project: QuizLab (quizlab)]
//   - Start docs work on the small model. [first mate only; new; suggested by the first mate: they are short]
//
// Crew changes the lines of one item at a time and leaves every other character of the file as it is.

/** What an item says, with its reach as it is written there. */
export type Entry = {
  text: string;
  mateOnly: boolean;
  /** The project as the line names it. */
  project?: { name: string; id?: string };
  isNew: boolean;
  suggestedBy?: string;
  why?: string;
};

/** An entry and its lines in the file, the last one not included. */
export type Item = Entry & { start: number; end: number; marker: string };

const ITEM = /^ {0,3}(?:[-*+]|\d{1,9}[.)])(?=\s|$)/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}\s*$/;
const INDENTED = /^(?: {2,}|\t)/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
/** What ends an item's paragraph with no blank line between. */
const BLOCK = /^ {0,3}(?:#{1,6}(?:\s|$)|>|<!--|`{3}|~{3})/;

const linesOf = (text: string): string[] => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
const isBlank = (line: string | undefined): boolean => line === undefined || line.trim() === "";
export const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

/** The last brackets of an item, as far as Crew knows every part of them; undefined for brackets of the text's own. */
function tagOf(inner: string): Omit<Entry, "text"> | undefined {
  const tag: Omit<Entry, "text"> = { mateOnly: false, isNew: false };
  let rest = inner.trim();
  while (rest !== "") {
    const by = /^suggested by ([^:]+?)\s*(?::\s*(.*))?$/i.exec(rest);
    if (by?.[1] !== undefined) return { ...tag, suggestedBy: by[1], ...(by[2] ? { why: by[2] } : {}) };
    const [part = "", ...more] = rest.split(";");
    rest = more.join(";").trim();
    const word = part.trim();
    const project = /^project:\s*(.+)$/i.exec(word)?.[1];
    if (/^first mate only$/i.test(word)) tag.mateOnly = true;
    else if (/^new$/i.test(word)) tag.isNew = true;
    else if (project !== undefined) tag.project = { name: project.replace(/\s*\([^()\s]+\)$/, "") || project, ...idIn(project) };
    else return undefined;
  }
  return inner.trim() === "" ? undefined : tag;
}

const idIn = (project: string): { id?: string } => {
  const id = /\s\(([^()\s]+)\)$/.exec(project)?.[1];
  return id === undefined ? {} : { id };
};

function entryOf(whole: string): Entry {
  const text = oneLine(whole);
  const last = /^(.*\S)\s*\[([^[\]]*)\]$/.exec(text);
  const tag = last?.[2] === undefined ? undefined : tagOf(last[2]);
  return tag && last?.[1] !== undefined ? { text: last[1], ...tag } : { text, mateOnly: false, isNew: false };
}

/** The line after a block that starts at `at` and ends with a line `isEnd` knows. */
function past(lines: readonly string[], at: number, isEnd: (line: string) => boolean): number {
  const end = lines.findIndex((line, index) => index >= at && isEnd(line));
  return end < 0 ? lines.length : end + 1;
}

export function itemsOf(text: string): Item[] {
  const lines = linesOf(text);
  const items: Item[] = [];
  let at = lines[0]?.trim() === "---" ? past(lines, 1, (line) => line.trim() === "---") : 0;
  while (at < lines.length) {
    const line = lines[at] ?? "";
    const fence = FENCE.exec(line)?.[1];
    if (fence !== undefined) {
      at = past(lines, at + 1, (each) => each.trimStart().startsWith(fence));
      continue;
    }
    if (line.trimStart().startsWith("<!--")) {
      at = past(lines, at, (each) => each.includes("-->"));
      continue;
    }
    const marker = RULE.test(line) ? undefined : ITEM.exec(line)?.[0];
    if (marker === undefined) {
      at += 1;
      continue;
    }
    const start = at;
    let end = at + 1;
    for (let next = end; next < lines.length; next += 1) {
      const each = lines[next] ?? "";
      if (isBlank(each)) continue;
      const goesOn = INDENTED.test(each) || (!isBlank(lines[next - 1]) && !ITEM.test(each) && !RULE.test(each) && !BLOCK.test(each));
      if (!goesOn) break;
      end = next + 1;
    }
    const entry = entryOf([line.slice(marker.length), ...lines.slice(start + 1, end)].join(" "));
    if (entry.text !== "") items.push({ ...entry, start, end, marker });
    at = end;
  }
  return items;
}

/** Words that stand inside the brackets hold none of their own, and no `;` that would end a part. */
const inTag = (words: string): string => oneLine(words).replaceAll("[", "(").replaceAll("]", ")");

/** The entry as one line, without its marker; undefined when it would not read back as it is. */
export function lineOf({ text, mateOnly, project, isNew, suggestedBy, why }: Entry): string | undefined {
  const parts = [
    ...(mateOnly ? ["first mate only"] : []),
    ...(project ? [`project: ${inTag(project.name).replaceAll(";", ",")}${project.id === undefined ? "" : ` (${project.id})`}`] : []),
    ...(isNew ? ["new"] : []),
    ...(suggestedBy !== undefined ? [`suggested by ${inTag(suggestedBy)}${why === undefined ? "" : `: ${inTag(why)}`}`] : []),
  ];
  const line = `${oneLine(text)}${parts.length > 0 ? ` [${parts.join("; ")}]` : ""}`;
  const [read, ...more] = itemsOf(`- ${line}\n`);
  const isSame = read !== undefined && more.length === 0 && read.text === oneLine(text) && read.mateOnly === mateOnly && read.isNew === isNew && read.project?.id === project?.id && (read.project === undefined) === (project === undefined);
  return isSame ? line : undefined;
}

/** How a line ends; one with no end of its own, at the file's, ends as the file's first does. */
const endOf = (line: string | undefined, text: string): string => (/\r?\n/.exec(line ?? "") ?? /\r?\n/.exec(text))?.[0] ?? "\n";

/** The text with this line after its last item, or at its end when it has none. */
export function withItem(text: string, line: string): string {
  const lines = linesOf(text);
  const last = itemsOf(text).at(-1);
  const at = last?.end ?? lines.length;
  const eol = endOf(lines[at - 1], text);
  const before = lines.slice(0, at).join("");
  const gap = before === "" || before.endsWith("\n") ? "" : eol;
  const apart = last === undefined && before !== "" && !isBlank(lines.at(-1)) ? eol : "";
  return `${before}${gap}${apart}- ${line}${eol}${lines.slice(at).join("")}`;
}

/** The text with other lines for some of its items: `lineFor` gives one, or null to take the item away. */
export function withItems(text: string, items: readonly Item[], lineFor: (item: Item) => string | null): string {
  const lines = linesOf(text);
  for (const item of [...items].sort((a, b) => b.start - a.start)) {
    const line = lineFor(item);
    const ends = /\r?\n$/.exec(lines[item.end - 1] ?? "")?.[0] ?? "";
    lines.splice(item.start, item.end - item.start, ...(line === null ? [] : [`${item.marker} ${line}${ends}`]));
  }
  return lines.join("");
}
