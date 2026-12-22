// GROUP.md as the Group popup shows it: its headings, lists and paragraphs, each with its text as it is written, and the code in it.

export type Block = { kind: "heading"; text: string } | { kind: "list"; ordered: boolean; items: string[] } | { kind: "paragraph"; text: string };

const HEADING = /^#{1,6}\s+(.*?)\s*#*$/;
const ITEM = /^\s*([-*+]|\d+[.)])\s+(.*)$/;

export type Run = { text: string; code: boolean };

/** A text's runs: what stands between backticks is code. One without its pair is a letter like any other. */
export function runsOf(text: string): Run[] {
  // The parts at odd places are what the pattern took.
  return text.split(/(`[^`]+`)/).flatMap((part, at) => (part === "" ? [] : [at % 2 === 1 ? { text: part.slice(1, -1), code: true } : { text: part, code: false }]));
}

export function blocksOf(text: string): Block[] {
  const blocks: Block[] = [];
  let ended = true;
  for (const line of text.split(/\r?\n/)) {
    const last = ended ? undefined : blocks.at(-1);
    const heading = HEADING.exec(line)?.[1];
    const [, mark = "", item] = ITEM.exec(line) ?? [];
    const ordered = /^\d/.test(mark);
    ended = false;
    if (line.trim() === "") ended = true;
    else if (heading !== undefined) {
      blocks.push({ kind: "heading", text: heading });
      ended = true;
    } else if (item !== undefined) {
      // A list goes on over an empty line.
      const list = blocks.at(-1);
      if (list?.kind === "list" && list.ordered === ordered) list.items.push(item);
      else blocks.push({ kind: "list", ordered, items: [item] });
    } else if (last?.kind === "list") last.items.push(`${last.items.pop() ?? ""} ${line.trim()}`);
    else if (last?.kind === "paragraph") last.text += ` ${line.trim()}`;
    else blocks.push({ kind: "paragraph", text: line.trim() });
  }
  return blocks;
}
