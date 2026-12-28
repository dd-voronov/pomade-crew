// Every page of `docs/process/`, as the code builds it: the pages of what agents are told, the pages
// on what Crew holds, and the index that leads to them.

import { agentPages } from "./agentPages.ts";
import { inventoryPages } from "./inventoryPages.ts";
import { generatedNote, header, type Page, table, wordCount } from "./markdown.ts";

export const PAGES_DIR = "docs/process";

const SUMMARIES: Readonly<Record<string, string>> = {
  "firstmate.md": "What a Group Leader is told: its system prompt. Start here.",
  "firstmate-guides.md": "What a Group Leader reads beside its prompt: its guides, its sequences and its summary words.",
  "crewmate-quick-fix.md": "What a crewmate on a Quick fix is told: its system prompt and its brief.",
  "crewmate-careful-build.md": "What a crewmate on a Careful build is told: its system prompt and its brief.",
  "reviewer.md": "The brief a reviewer starts from.",
  "plan-brief.md": "The brief a crewmate starts from when asked for a plan.",
  "decision-questions.md": "The questions the app puts to decision models, each with its answers.",
  "inventory.md": "What of Infinitary's process Crew holds, what waits and why, in counts.",
  "side-by-side.md": "Every upstream file the manifest names, with its place in Crew or the reason it has none.",
  "exceptions.md": "Each place Crew holds text differently from Infinitary, with its reason.",
};

function indexPage(pages: readonly Page[]): Page {
  const path = `${PAGES_DIR}/index.md`;
  const rows = pages.map((page) => {
    const name = page.path.slice(PAGES_DIR.length + 1);
    const summary = SUMMARIES[name];
    if (!summary) throw new Error(`the index has no summary of ${name}`);
    return [`[${name}](${name})`, summary, wordCount(page.text).toLocaleString("en-US")];
  });
  const parts = [
    "# The ported process, assembled",
    `What Crew's agents are told, assembled from the text Crew ports from Infinitary, and what of Infinitary's process Crew holds. In these texts the Group Leader is called the first mate. ${generatedNote()}`,
    table(["Page", "What it holds", "Words"], rows),
  ];
  return { path, text: `${header(path, "the index of the generated pages on the ported process")}\n${parts.join("\n\n")}\n` };
}

/** Every page of `docs/process/`, the index first. */
export function processPages(): Page[] {
  const pages = [...agentPages(), ...inventoryPages()];
  return [indexPage(pages), ...pages];
}
