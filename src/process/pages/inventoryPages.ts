// The pages that say what of Infinitary's process Crew holds: the inventory (counts and what waits),
// the side-by-side list of every upstream source, and the exceptions list. Read from the manifest,
// the runbook catalog, the tool inventory, the message index, the waiting texts and the exceptions.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { diskFiles } from "../frame/diskFiles.ts";
import { loadExceptions, loadManifest, type ManifestRow, type PortState } from "../frame/records.ts";
import { WAKE_INDEX, WORD_INDEX } from "../messages/index.ts";
import type { MessageFacts } from "../messages/types.ts";
import { appCommandForTool } from "../ported/core/axi/appToolRegistry.ts";
import { type AppToolWordsMode, withAppToolWords } from "../ported/core/axi/appToolWords.ts";
import { renderWake } from "../ported/core/orchestrator/wakes.ts";
import { RUNBOOK_CATALOG, type RunbookState } from "../runbooks/catalog.ts";
import { COMMAND_INVENTORY } from "../tools/commands.ts";
import { TOOL_INVENTORY } from "../tools/inventory.ts";
import { notBuiltAnswer } from "../tools/notBuilt.ts";
import { SERVED_TOOLS } from "../tools/served.ts";
import type { InventoryEntry } from "../tools/types.ts";
import { WAITING_TEXTS } from "../waiting/waiting.ts";
import {
  buildBrief,
  crewmatePrompt,
  FIRSTMATE_SEQUENCES,
  FIRSTMATE_SUMMARY,
  firstmateGuide,
  firstmatePrompt,
  guidesInPromptOrder,
  planBrief,
  reviewerBrief,
} from "./agentTexts.ts";
import { generatedNote, header, type Page, table, verbatim } from "./markdown.ts";

/** What kind of text each manifest file's rows are, by the manifest file's name. */
export const KIND_OF_AREA: Readonly<Record<string, Kind>> = {
  "card-contract.json": "prompts and briefs",
  "crewmate.json": "prompts and briefs",
  "firstmate.json": "prompts and briefs",
  "runbooks.json": "runbooks",
  "tools.json": "tools",
  "card-command.json": "tools",
  "messages.json": "messages",
  "card-answers.json": "messages",
  "card-pictures.json": "messages",
  "task-cards.json": "messages",
  "directions.json": "messages",
  "personal-workspace.json": "other",
  "voice.json": "other",
};

export const KINDS = ["prompts and briefs", "runbooks", "tools", "messages", "other"] as const;
export type Kind = (typeof KINDS)[number];

const KIND_TITLE: Readonly<Record<Kind, string>> = {
  "prompts and briefs": "Prompts and briefs",
  runbooks: "Runbooks",
  tools: "Tools",
  messages: "Messages",
  other: "Other",
};

const KIND_WHAT: Readonly<Record<Kind, string>> = {
  "prompts and briefs": "the system prompts, the Group Leader's guides, the briefs a crewmate starts from, the questions to decision models, and the modules they read",
  runbooks: "the 18 built-in runbooks: guidance, skills and card parts, with their message files",
  tools: "the tools' names, descriptions and parameters, as an agent is served them",
  messages: "what the app tells an agent between its actions: wakes, notes, refusals and report intake",
  other: "the live voice call and the personal workspace's skills",
};

const STATES: readonly PortState[] = ["ported", "waiting", "not-ported"];

/**
 * The size of what tools answer and refuse when called, measured at the pin: the marks Infinitary
 * puts on a text kept in English (`i18n-exempt`) whose reason names an agent or a model as its reader,
 * in `src/core` with tests left out. Its other marks are on SQL and log lines. Measured by hand with
 * `git grep -ciE "i18n-exempt.*(first mate|crewmate|crew\b|model|agent|reviewer)" <pin> -- src/core ':!*.test.ts'`;
 * the checkout is not in the gate.
 */
const AGENT_MARK = /i18n-exempt.*(?:first mate|crewmate|crew\b|model|agent|reviewer)/gi;

export const SERVED_MARKS_AT_PIN = { marks: 2155, files: 306 } as const;

const REPO = join(import.meta.dirname, "../../..");

export type ProcessRecords = {
  readonly rows: readonly ManifestRow[];
  readonly kindOf: (row: ManifestRow) => Kind;
};

/** The manifest, read from the repository, with each row's kind. */
export function processRecords(): ProcessRecords {
  const { rows, findings } = loadManifest(diskFiles(REPO));
  if (findings.length > 0) throw new Error(`the manifest does not read: ${findings.map((finding) => finding.message).join("; ")}`);
  const kindOf = (row: ManifestRow): Kind => {
    const area = row.source.split("/").at(-1) ?? row.source;
    const kind = KIND_OF_AREA[area];
    if (!kind) throw new Error(`the manifest file ${row.source} has no kind on the inventory page`);
    return kind;
  };
  return { rows, kindOf };
}

/** The rows of each kind in each state. */
export function countsByKind(records: ProcessRecords): Record<Kind, Record<PortState, number>> {
  const counts = Object.fromEntries(KINDS.map((kind) => [kind, { ported: 0, waiting: 0, "not-ported": 0 }])) as Record<
    Kind,
    Record<PortState, number>
  >;
  for (const row of records.rows) counts[records.kindOf(row)][row.state] += 1;
  return counts;
}

function countBy<T, K extends string | number>(items: readonly T[], key: (item: T) => K): Map<K, number> {
  const counts = new Map<K, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
}

const STEP_WORDS: Readonly<Record<string, string>> = {
  "2": "cards",
  "4": "the Crew command",
  "5": "Group Leaders",
  "6": "limits and model choice",
  "8": "own agent sessions",
  "9": "strict steps",
  "10": "other providers through Pi",
  none: "no step",
};

function stepName(step: string | number): string {
  return step === "none" ? "none" : `${step}, ${STEP_WORDS[String(step)] ?? ""}`;
}

/** A step as a heading names it. */
function stepHeading(step: string | number): string {
  return step === "none" ? "No step" : `Step ${stepName(step)}`;
}

/** The order of the plan's steps on the pages, `none` last. */
function stepOrder(a: string | number, b: string | number): number {
  return (a === "none" ? 99 : Number(a)) - (b === "none" ? 99 : Number(b));
}

const RUNBOOK_STATE_WORDS: Readonly<Record<RunbookState, string>> = {
  on: "ported, on from the start",
  off: "ported, off until its switch is turned on",
  waiting: "ported, its switch locked until the feature it needs exists",
  "not-ported": "not in Crew: its name and description only, its switch locked",
};

/** One text an agent reads, by a name a reader knows it by, in each words mode. */
type NamedText = { readonly name: string; readonly group: string; readonly text: (mode: AppToolWordsMode) => string };

/** Every text the pages and the message index render, to find the tools each names. */
function agentTexts(): NamedText[] {
  const texts: NamedText[] = [
    { name: "the Group Leader's prompt", group: "prompts", text: (mode) => withAppToolWords(mode, firstmatePrompt) },
    ...guidesInPromptOrder().map((name) => ({ name: `the ${name} guide`, group: "prompts", text: (mode: AppToolWordsMode) => withAppToolWords(mode, () => firstmateGuide(name)) })),
    { name: "the sequences", group: "prompts", text: () => FIRSTMATE_SEQUENCES },
    { name: "the Group Leader's summary words", group: "prompts", text: () => FIRSTMATE_SUMMARY },
    { name: "the crewmate's prompt", group: "prompts", text: (mode) => withAppToolWords(mode, () => crewmatePrompt("reviewed", mode)) },
    { name: "a build's brief", group: "prompts", text: (mode) => withAppToolWords(mode, () => buildBrief("reviewed", mode)) },
    { name: "the review brief", group: "prompts", text: (mode) => withAppToolWords(mode, () => reviewerBrief(mode)) },
    { name: "the plan brief", group: "prompts", text: (mode) => withAppToolWords(mode, () => planBrief(mode)) },
  ];
  for (const tool of SERVED_TOOLS) {
    const words = tool.words;
    if (!words) continue;
    texts.push({ name: `${tool.name} (${tool.seat})`, group: "tool descriptions", text: (mode) => words(mode).description });
  }
  for (const [kind, entry] of Object.entries(WAKE_INDEX)) {
    texts.push({
      name: kind,
      group: "wakes",
      text: (mode) => withAppToolWords(mode, () => renderWake({ facts: entry.sample, text: "", ...("ways" in entry ? { ways: entry.ways } : {}) })),
    });
  }
  for (const entry of WORD_INDEX) {
    texts.push({
      name: entry.name,
      group: "other messages",
      text: (mode) => {
        const rendered = withAppToolWords(mode, entry.render);
        return typeof rendered === "string" ? rendered : rendered.join("\n\n");
      },
    });
  }
  const files = diskFiles(REPO);
  for (const path of files.list("resources/process/runbooks")) {
    if (!/\.(md|json)$/.test(path) || /\/messages\/(?!en\.json)/.test(path)) continue;
    const text = readFileSync(join(REPO, path), "utf8");
    texts.push({ name: path.slice("resources/process/".length), group: "runbook files", text: () => text });
  }
  return texts;
}

/** Whether `text`, in `mode`, names the tool `name`. */
function names(name: string, text: string, mode: AppToolWordsMode): boolean {
  if (mode === "commands") {
    const command = appCommandForTool(name);
    if (command && text.includes(`${command.command} ${command.verb}`)) return true;
  }
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // A one-word name is a tool's only where it reads as one; as a plain word it is English.
  const pattern = name.includes("_")
    ? new RegExp(`\\b${escaped}\\b`)
    : new RegExp(`\`${escaped}\`|"${escaped}"|\\b${escaped} tool\\b|\\{\\{tool:${escaped}\\}\\}|__${escaped}\\b`);
  return pattern.test(text);
}

/** For each tool of the inventory, the texts that name it, by group. */
function textsNaming(): Map<string, Map<string, string[]>> {
  const texts = agentTexts().map((named) => ({ ...named, tools: named.text("tools"), commands: named.text("commands") }));
  const result = new Map<string, Map<string, string[]>>();
  for (const tool of TOOL_INVENTORY) {
    const byGroup = new Map<string, string[]>();
    for (const named of texts) {
      if (!names(tool.name, named.tools, "tools") && !names(tool.name, named.commands, "commands")) continue;
      byGroup.set(named.group, [...(byGroup.get(named.group) ?? []), named.name]);
    }
    result.set(tool.name, byGroup);
  }
  return result;
}

function servedTo(entry: InventoryEntry): string {
  return entry.servedTo.length === 0 ? "named only" : entry.servedTo.join(", ");
}

function messageEntries(): MessageFacts[] {
  return [...Object.values(WAKE_INDEX), ...WORD_INDEX];
}

/** Marks of a text served in English in the upstream copies Crew holds of `src/core`, tests left out. */
function marksInPortedCopies(rows: readonly ManifestRow[]): { marks: number; files: number } {
  let marks = 0;
  let files = 0;
  for (const row of rows) {
    if (!row.upstream.startsWith("src/core/") || row.upstream.endsWith(".test.ts")) continue;
    let text: string;
    try {
      text = readFileSync(join(REPO, "upstream/infinitary", row.upstream), "utf8");
    } catch {
      continue;
    }
    const found = text.match(AGENT_MARK)?.length ?? 0;
    if (found > 0) files += 1;
    marks += found;
  }
  return { marks, files };
}

function inventoryPage(records: ProcessRecords): Page {
  const path = "docs/process/inventory.md";
  const counts = countsByKind(records);
  const total = (state: PortState): number => KINDS.reduce((sum, kind) => sum + counts[kind][state], 0);
  const runbookCounts = countBy(RUNBOOK_CATALOG, (entry) => entry.state);
  const toolSteps = [...countBy(TOOL_INVENTORY, (entry) => entry.step)].sort(([a], [b]) => stepOrder(a, b));
  const messages = messageEntries();
  const messageSteps = [...countBy(messages, (entry) => entry.step)].sort(([a], [b]) => stepOrder(a, b));
  const receivers = [...countBy(messages, (entry) => entry.receiver)];
  const { exceptions } = loadExceptions(diskFiles(REPO));
  const naming = textsNaming();
  const covered = marksInPortedCopies(records.rows);
  const toolsByStep = [...new Set(TOOL_INVENTORY.map((entry) => entry.step))].sort(stepOrder);

  const parts = [
    "# What Crew holds of Infinitary's process",
    `Crew's agents are told what Infinitary, the app Crew comes from, tells its own: Crew holds that text as files copied from Infinitary at one pinned commit, changed only where Crew's names differ, and a check in every test run proves it. This page counts what Crew holds, what waits for a feature and what it leaves out, and why. ${generatedNote()}`,
    "Every upstream file Crew considered is a row of the manifest, in one of three states:",
    [
      "- **ported**: Crew holds the file's text, unchanged but for Crew's names, and serves it once the step that uses it is built;",
      "- **waiting**: the text needs a feature Crew does not have yet; it is ported and locked, or not ported yet;",
      "- **not ported**: Crew leaves it out, for the reason its row gives: mostly code with no words an agent reads, or a feature no step brings.",
    ].join("\n"),
    "## Files by kind",
    "Each row is one upstream file. [The side-by-side list](side-by-side.md) names every one, with its place in Crew or the reason it has none.",
    table(
      ["Kind", "What it holds", "Ported", "Waiting", "Not ported", "Files"],
      [
        ...KINDS.map((kind) => [
          KIND_TITLE[kind],
          KIND_WHAT[kind],
          counts[kind].ported,
          counts[kind].waiting,
          counts[kind]["not-ported"],
          counts[kind].ported + counts[kind].waiting + counts[kind]["not-ported"],
        ]),
        ["**All**", "", total("ported"), total("waiting"), total("not-ported"), records.rows.length],
      ],
    ),
    "## What is not ported in this epic: what tools answer",
    `What a tool answers or refuses when an agent calls it is written beside the code that runs the tool, and Crew ports it with the tool: each later step that builds a tool ports that tool whole. Its size at the pin: ${SERVED_MARKS_AT_PIN.marks.toLocaleString("en-US")} texts marked as read by an agent or a model in ${SERVED_MARKS_AT_PIN.files} files of Infinitary's \`src/core\`, tests left out. Of those, ${covered.marks.toLocaleString("en-US")} marks in ${covered.files} files sit in files Crew already ports in part, mostly the messages; the rest wait for their tools.`,
    "## Runbooks",
    `A runbook is guidance the captain turns on or off: skills, guides and card parts for one kind of work. Infinitary has ${RUNBOOK_CATALOG.length}; Crew's catalog holds all of them.`,
    table(
      ["State", "Meaning", "Runbooks"],
      (["on", "off", "waiting", "not-ported"] as const).map((state) => [state, RUNBOOK_STATE_WORDS[state], runbookCounts.get(state) ?? 0]),
    ),
    table(
      ["Runbook", "State", "What it is"],
      RUNBOOK_CATALOG.map((entry) => [entry.name, entry.state === "waiting" || entry.state === "not-ported" ? `${entry.state}: ${entry.locked}` : entry.state, entry.description]),
    ),
    "## Tools",
    `The inventory holds ${TOOL_INVENTORY.length} tools of Infinitary's, each with the step of the plan that brings it. Crew serves none of them as a tool yet: an agent calls those of steps 2 and 4, and those of step 5 whose note names a verb, as verbs of Crew's commands. \`app_command\` waits for a session whose shell cannot carry the commands. A call of a tool Crew has not built gets one common answer: "${notBuiltAnswer("<tool>")}" Not ported: ${TOOL_INVENTORY.filter((entry) => entry.replacedBy !== undefined).map((entry) => `\`${entry.name}\``).join(", ")}; no text names them, and an agent uses what their note says. Of the ${SERVED_TOOLS.length} tools Infinitary serves a Group Leader or a crewmate (a tool served to both counts twice), Crew holds the words (name, description, parameters) of ${SERVED_TOOLS.filter((tool) => tool.words).length}. Left out: ${SERVED_TOOLS.filter((tool) => !tool.words).map((tool) => `\`${tool.name}\` (${tool.seat}): ${tool.note ?? ""}`).join(" ")}`,
    table(
      ["Plan step", "Tools"],
      [...toolSteps.map(([step, count]) => [stepName(step), count]), ["**All**", TOOL_INVENTORY.length]],
    ),
    ...toolsByStep.flatMap((step) => [
      `### ${stepHeading(step)}`,
      table(
        ["Tool", "Served to", "What it does", "Note"],
        TOOL_INVENTORY.filter((entry) => entry.step === step).map((entry) => [`\`${entry.name}\``, servedTo(entry), entry.does, entry.replacedBy !== undefined ? `Not ported: ${entry.replacedBy}.` : (entry.note ?? "")]),
      ),
    ]),
    "### Commands",
    "Infinitary's commands by the names Crew gives them. The ported text names no other command.",
    table(
      ["Command", "Infinitary's name", "What it is", "Plan step"],
      COMMAND_INVENTORY.map((entry) => [`\`${entry.name}\``, `\`${entry.upstream}\``, entry.what, stepName(entry.step)]),
    ),
    "### The texts that name each tool",
    "Every text an agent reads that names a tool with no built counterpart, by tool: the prompts and briefs on the other pages, the tools' own descriptions, the messages of the message index (rendered with made-up facts) and the runbook files. A name with an underscore counts wherever it stands; a one-word name (`report`, `read`) counts only where it reads as a tool (quoted, \"`x` tool\", or as its command), since as a plain word it is English.",
    toolsByStep
      .flatMap((step) =>
        TOOL_INVENTORY.filter((entry) => entry.step === step).map((entry) => {
          const byGroup = naming.get(entry.name) ?? new Map<string, string[]>();
          const count = [...byGroup.values()].reduce((sum, list) => sum + list.length, 0);
          const where = [...byGroup].map(([group, list]) => `${group}: ${list.join(", ")}`).join("; ");
          const texts = count === 0 ? "no text names it" : `${count} ${count === 1 ? "text" : "texts"}. ${where}`;
          return `- \`${entry.name}\` (${stepHeading(step).toLowerCase()}): ${texts}`;
        }),
      )
      .join("\n"),
    "## Messages",
    `What the app tells an agent between its actions: a wake that starts a turn, a note, a refusal, the intake of a report. Crew holds ${messages.length} of them (${Object.keys(WAKE_INDEX).length} wake kinds and ${WORD_INDEX.length} other messages), each with the step of the plan that will send it.`,
    table(["Plan step", "Messages"], [...messageSteps.map(([step, count]) => [stepName(step), count]), ["**All**", messages.length]]),
    table(["Who reads it", "Messages"], [...receivers.map(([receiver, count]) => [receiver, count]), ["**All**", messages.length]]),
    "## Texts that wait for a feature",
    "Ported text no feature of Crew reads yet, each with the feature it waits for.",
    table(
      ["Text", "Waits for", "Files", "What it is"],
      WAITING_TEXTS.map((text) => [text.name, text.waitsFor, text.files.length, text.what]),
    ),
    "The Group Leader's per-turn context block is built by Crew (`src/backend/mates/mateFacts.ts`) from the words of `src/core/orchestrator/firstmateContext.ts`, for what Crew has.",
    "## Exceptions",
    `Crew holds text differently from Infinitary in ${exceptions.length} places, beyond the names its word map changes. [The exceptions page](exceptions.md) lists each, with its reason.`,
  ];
  return { path, text: `${header(path, "what of Infinitary's process Crew holds, what waits and why, in counts")}\n${parts.join("\n\n")}\n` };
}

function sideBySidePage(records: ProcessRecords): Page {
  const path = "docs/process/side-by-side.md";
  const parts = [
    "# Side by side: every upstream file and its place in Crew",
    `Each row is a file of Infinitary at the pinned commit that holds, or was checked for, text an agent reads. A ported file names its place in Crew; any other names why it has none. [The inventory](inventory.md) counts them. ${generatedNote()}`,
  ];
  for (const kind of KINDS) {
    const rows = records.rows.filter((row) => records.kindOf(row) === kind);
    parts.push(`## ${KIND_TITLE[kind]} (${rows.length})`);
    for (const state of STATES) {
      const inState = rows.filter((row) => row.state === state).sort((a, b) => a.upstream.localeCompare(b.upstream));
      if (inState.length === 0) continue;
      parts.push(`### ${state === "not-ported" ? "Not ported" : state === "ported" ? "Ported" : "Waiting"} (${inState.length})`);
      parts.push(
        state === "ported"
          ? table(["Infinitary", "Crew"], inState.map((row) => [`\`${row.upstream}\``, `\`${row.ported ?? ""}\``]))
          : table(["Infinitary", "Why"], inState.map((row) => [`\`${row.upstream}\``, `${row.ported ? `Held at \`${row.ported}\`. ` : ""}${row.reason ?? ""}`])),
      );
    }
  }
  return { path, text: `${header(path, "every upstream file the manifest names, with its place in Crew or the reason it has none")}\n${parts.join("\n\n")}\n` };
}

function exceptionsPage(): Page {
  const path = "docs/process/exceptions.md";
  const { exceptions, findings } = loadExceptions(diskFiles(REPO));
  if (findings.length > 0) throw new Error("the exceptions list does not read");
  const parts = [
    "# The exceptions",
    `Every place Crew holds text differently from Infinitary, beyond the names its word map changes, with its reason. Each is one the Owner reviews. ${generatedNote()}`,
    "Infinitary's text is shown before Crew's names are applied, Crew's as written in the list; both exactly, in plain-text blocks.",
    ...exceptions.flatMap((exception, index) => [
      `## ${index + 1}. In \`${exception.file}\``,
      `${exception.reason}${exception.waitsFor ? ` Waits for ${exception.waitsFor}.` : ""}`,
      "Infinitary:",
      verbatim(exception.upstream),
      "Crew:",
      verbatim(exception.crew),
    ]),
  ];
  return { path, text: `${header(path, "the exceptions list: each sentence Crew holds differently, with its reason")}\n${parts.join("\n\n")}\n` };
}

/** The pages on what Crew holds. */
export function inventoryPages(): Page[] {
  const records = processRecords();
  return [inventoryPage(records), sideBySidePage(records), exceptionsPage()];
}
