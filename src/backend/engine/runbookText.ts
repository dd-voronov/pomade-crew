// A runbook's text as one page for the Owner: what the Group Leader reads, what crewmates are given and when, and the
// skills they may open. The engine's agents get the same files, and the Group Leader also the moment to read its own
// (`firstmateWhen`), which is for it alone.

import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { join, sep } from "node:path";

import { inOwnersWords } from "../../engine/leaderWords.ts";
import { crewSectionsOf, parseRunbookManifest, type RunbookSection } from "../../process/runbooks/manifest.ts";

/** What selects a section, in the words of a task. */
const FACTS: Readonly<Record<string, string>> = { kind: "kind", place: "place", delivery: "delivery", care: "rigor", backend: "program", project: "project", sideEffect: "acts outside", reader: "reads strangers’ words" };

function whenWords(when: RunbookSection["when"]): string {
  const said = Object.entries(when ?? {}).map(([fact, values]) => `${FACTS[fact] ?? fact}: ${(values as readonly unknown[]).map((value) => (value === true ? "yes" : value === false ? "no" : String(value))).join(", ")}`);
  return said.length === 0 ? "Every crewmate" : `Crewmates on a task with ${said.join("; ")}`;
}

/** The page's own headings stand above those of the texts, whatever level these begin at. */
function below(text: string): string {
  let inCode = false;
  return text
    .split("\n")
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) inCode = !inCode;
      return !inCode && /^#{1,4} /.test(line) ? `##${line}` : line;
    })
    .join("\n")
    .trim();
}

/** `isBuiltIn`: the process's own words, and not somebody's in this workspace. */
export function runbookText(folder: string, { isBuiltIn }: { isBuiltIn: boolean }): { name: string; text: string } {
  const root = realpathSync(folder);
  const whole = (file: string): string => {
    const path = realpathSync(join(root, file));
    // One of the Owner's own may be anybody's work.
    if (!path.startsWith(root + sep)) throw new Error(`${file} lies outside the runbook's folder`);
    return readFileSync(path, "utf8");
  };
  const read = (file: string): string => {
    const text = file.endsWith(".json") ? String(JSON.parse(whole(file))) : whole(file);
    return below(text.replace(/\{\{tool:([\w-]+)\}\}/g, "`$1`").replace(/^---\n[\s\S]*?\n---\n/, ""));
  };
  const runbook = parseRunbookManifest(JSON.parse(whole("runbook.json")));
  const parts = [`# ${runbook.name}`, isBuiltIn ? inOwnersWords(runbook.description) : runbook.description];
  if (runbook.firstmate !== undefined) parts.push("## The Group Leader", read(runbook.firstmate));
  for (const section of crewSectionsOf(runbook)) parts.push(`## ${whenWords(section.when)}`, read(section.file));
  const { skills } = runbook;
  if (skills !== undefined)
    for (const name of readdirSync(join(root, skills)).sort()) {
      const file = join(skills, name, "SKILL.md");
      if (existsSync(join(root, file))) parts.push(`## The skill ${name}`, read(file));
    }
  // The texts stand as the agents read them.
  if (isBuiltIn && parts.slice(2).some((part) => /first mate/i.test(part))) parts.splice(2, 0, "The texts below are the agents’ own. In them the Group Leader is called the first mate, and you the captain.");
  return { name: runbook.name, text: `${parts.join("\n\n")}\n` };
}
