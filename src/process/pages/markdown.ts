// How the generated pages of `docs/process/` write Markdown: the header every doc opens with, a text
// shown exactly as built, and short tables.

/** The command that writes the pages, named on each. */
export const PAGES_COMMAND = "npm run process:pages";

/** A generated page: its path in the repository and its whole text. */
export type Page = { readonly path: string; readonly text: string };

/** The frontmatter every doc opens with (docs/modules/index.md's convention). */
export function header(path: string, holds: string): string {
  return ["---", `doc: ${path}`, "audience: the Owner, engineers, product", `holds: ${holds}`, "kind: reference", "---", ""].join("\n");
}

/** The sentence every page carries on how it is made. */
export function generatedNote(): string {
  return `The page is generated from the code by \`${PAGES_COMMAND}\`, and a unit test fails when it differs from what the code builds: never edit it by hand.`;
}

/**
 * A text exactly as built, in a plain-text block: no line is reflowed, and no part of it is read as
 * Markdown or HTML. The fence is longer than any run of backticks the text holds.
 */
export function verbatim(text: string): string {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((match) => match[0].length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}text\n${text}\n${fence}`;
}

/** A table cell: one line, its pipes escaped. */
function cell(value: string | number): string {
  return String(value).replaceAll("\n", " ").replaceAll("|", "\\|");
}

/** A Markdown table. */
export function table(head: readonly string[], rows: readonly (readonly (string | number)[])[]): string {
  return [
    `| ${head.map(cell).join(" | ")} |`,
    `|${head.map(() => "---").join("|")}|`,
    ...rows.map((row) => `| ${row.map(cell).join(" | ")} |`),
  ].join("\n");
}

/** The words of a text, as a reader counts them. */
export function wordCount(text: string): number {
  return text.split(/\s+/).filter((word) => word !== "").length;
}

/** A heading's anchor, as GitHub and most Markdown viewers write it. */
export function anchor(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, "")
    .replaceAll(" ", "-");
}
