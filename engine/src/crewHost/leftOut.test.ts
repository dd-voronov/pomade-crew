/**
 * What Crew's agents are given, whole, in every state that changes it: no text
 * names a tool, a command or a screen that isn't there (`src/engine/leftOut.ts`).
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LEFT_OUT } from "../../../src/engine/leftOut";
import {
  type CrewState,
  PUT_OFF,
  type Served,
  servedCrewmate,
  servedFirstmate,
  servedRunbooks,
} from "../../tests/helpers/crewAgents";
import { fakeClockEachTest } from "../../tests/helpers/firstmateHarness";
import { APP_TOOL_COMMANDS } from "../core/axi/appToolRegistry";
import { SEAT_COMMANDS } from "../core/axi/seatRegistry";
import { nameLeftOut } from "../core/leftOut";
import { FIRSTMATE_TOOLS } from "../core/session/tools";

/** Named already, and served by a later ticket. */
const WAITING: Record<string, string> = {
  read_project_file: "T-048: the first mate opens a file of its group's projects.",
  search_project: "T-048: the first mate searches them.",
  "pomade-crew-project": "T-048: the same two, as a command.",
};

/** Another agent's, or of another kind of task, which a text may name all the same. */
const OF_OTHERS = {
  "first mate": {
    check_change: "What the first mate reads of a crewmate's checks.",
    revise_required_action: "The crewmate's own way to do what update_task does here.",
    github_read: "What the crewmate it starts looks with.",
    start_program: "What it has a crewmate use.",
  },
  crewmate: {
    update_task: "What the first mate sets of a task.",
    app_change: "What the first mate does with a finding.",
    // Said for every task, and served to one that opens a pull request.
    open_change: "Of a task with a pull request.",
    check_change: "Of a task with a pull request.",
    prepare_change: "Of a task with a pull request.",
    show_merge_card: "Of a task with a change.",
    read_workflow: "Of a task with a pull request.",
    "pomade-crew-change": "Of a task with a pull request.",
  },
  "a runbook": {},
} as const;

const CREW_STATES: CrewState[] = [
  { name: "a local fix", shape: { kind: "fix" } },
  {
    name: "careful by pull request",
    shape: { kind: "implement", rigor_ask: "reviewed" },
    delivery: "direct-pr",
  },
  { name: "a quick chore", shape: { kind: "chore", rigor_ask: "quick" }, delivery: "direct-pr" },
  { name: "a plan", shape: { kind: "plan" }, readOnly: true },
  { name: "a look at what is there", shape: { kind: "retrieval" }, readOnly: true },
  { name: "a reproduction", shape: { kind: "reproduce" }, readOnly: true },
  { name: "research", shape: { kind: "research" }, readOnly: true },
  { name: "a reader of strangers' words", shape: { unsafe_data_reader: true }, readOnly: true },
  { name: "a project without git", shape: { in_folder: true }, plain: true },
  { name: "a review", reviewer: true, delivery: "direct-pr" },
  { name: "without a project", alone: true },
];

const SCREENS =
  /\bSettings (?:→|->|>)|\b(?:in|from|under|of|Open|Reopen) Settings\b|\bsettings > |<emote>|\bpersonal (?:workspace|project)\b|personal_ui|\b(?:side|custom|captain's|own|a|subject) panels?\b|\bthe rails?\b|\bon a call\b|\bSecrets'|\bintegration's\b|\b[Aa]n automation\b|\b[Aa]utomations\b|\bautomation (?:rule|run|card|id)\b|\bAutomation\b|\bcontext schedule\b|\b[Ss]aved (?:knowledge|sources?)\b|\bknowledge (?:tool|search|record)\b|\bself-source\b|\bself-map\b|github\.com\/infinitary-labs/;

const TOOL_NAMES = [
  ...FIRSTMATE_TOOLS.map(({ name }) => name),
  ...APP_TOOL_COMMANDS.flatMap(({ verbs }) => verbs.map(({ tool }) => tool)),
  ...Object.keys(WAITING),
].filter((name) => name.includes("_") || name === "personalize");

/** The left-out actions and reads whose names are no words of a sentence. */
const LEFT_OUT_NAMES = new Set(
  [...LEFT_OUT.actions, ...LEFT_OUT.reads].filter((name) => /[.-]/.test(name)),
);

/** Every tool, command, and left-out action and read that `text` names. */
function namedIn(text: string): Set<string> {
  const words = text.match(/\bpomade-crew-[a-z]+\b|\b[a-z]+(?:_[a-z]+)+\b|\bpersonalize\b/g) ?? [];
  const catalog = text.match(/(?<![\w-])(?:[a-z]+-)+[a-z]+(?![\w-])|\b[a-z]+\.[a-z-]+\b/g) ?? [];
  const leftOut = catalog.filter((name) => LEFT_OUT_NAMES.has(name));
  return new Set([...leftOut, ...words.filter((word) => word.startsWith("pomade-crew-") || TOOL_NAMES.includes(word))]);
}

/** The commands that carry these tools. */
function commandsOf(tools: readonly string[]): string[] {
  const carried = [
    ...APP_TOOL_COMMANDS.filter(({ verbs }) => verbs.some(({ tool }) => tools.includes(tool))),
    ...SEAT_COMMANDS.filter(({ command }) => command !== "pomade-crew-project"),
  ];
  return carried.map(({ command }) => command);
}

fakeClockEachTest();
beforeEach(() => nameLeftOut(LEFT_OUT));
afterEach(() => nameLeftOut(undefined));

function wrongIn({ who, texts, tools, commands }: Served): string[] {
  const has = new Set([...tools, ...commands, ...commandsOf(tools)]);
  const others = Object.entries(OF_OTHERS).find(([role]) => who.startsWith(role))?.[1] ?? {};
  return Object.entries(texts).flatMap(([where, text]) => {
    const names = [...namedIn(text)].filter(
      (name) => !has.has(name) && !(name in WAITING) && !(name in others),
    );
    const screen = text.match(SCREENS);
    return [
      ...names.map((name) => `${who}, ${where}: names ${name}`),
      ...(screen?.index === undefined
        ? []
        : [`${who}, ${where}: …${text.slice(Math.max(0, screen.index - 80), screen.index + 80)}…`]),
    ];
  });
}

/** The left-out parts of its context that a first mate is sent all the same. */
const partsOf = ({ texts }: Served) =>
  LEFT_OUT.context.filter((name) => new RegExp(`^\\s*${name}\\b.*:`, "m").test(texts.turn ?? ""));

const DUMP = join(__dirname, "../../test-results/served");
/** Each agent's texts as files, to read what it is told. */
const dump = (served: Served) => {
  mkdirSync(DUMP, { recursive: true });
  writeFileSync(
    join(DUMP, `${served.who.replace(/[ ,']+/g, "-")}.txt`),
    `${Object.entries(served.texts)
      .map(([k, v]) => `##### ${k}\n${v}`)
      .join("\n")}\nTOOLS ${served.tools.join(" ")}`,
  );
};

describe.each([false, true])("with commands: %s", (commands) => {
  it("the first mate reads of nothing it doesn't have", async () => {
    const served = await servedFirstmate(commands);
    dump(served);
    expect(partsOf(served)).toEqual([]);
    expect(served.tools.filter((name) => LEFT_OUT.tools.includes(name))).toEqual([]);
    expect(wrongIn(served)).toEqual([]);
  });

  it.each(CREW_STATES)("a crewmate on $name reads of nothing it doesn't have", async (state) => {
    const served = await servedCrewmate({ ...state, commands });
    dump(served);
    expect(served.tools.filter((name) => LEFT_OUT.tools.includes(name))).toEqual([]);
    expect(wrongIn(served)).toEqual([]);
    expect(Object.values(served.texts).join("\n")).not.toMatch(/--start <|--start '|--within/);
  });
});

it("a crewmate has pages of its own, and reads what they can't do", async () => {
  const served = await servedCrewmate({ name: "a fix", shape: { kind: "fix" } });
  expect(served.commands).toContain("pomade-crew-browser");
  expect(served.texts.prompt).toContain("`pomade-crew-browser`");
  expect(served.texts["browser help"]).toContain("Google refuses a sign-in");
});

it("the first mate here has something of each left-out part to be sent", async () => {
  nameLeftOut(undefined);
  const served = await servedFirstmate(false);
  // Nothing is connected here.
  expect(partsOf(served)).toEqual(LEFT_OUT.context.filter((name) => name !== "integrations"));
  expect(served.texts.turn).toContain(PUT_OFF.prompt);
});

it("the runbooks name nothing that is left out", () => {
  const texts = servedRunbooks();
  dump({ who: "runbooks", texts, tools: [], commands: [] });
  const tools = TOOL_NAMES.filter((name) => !LEFT_OUT.tools.includes(name));
  const commands = ["load", "stops"].map((name) => `pomade-crew-${name}`);
  expect(wrongIn({ who: "a runbook", texts, tools, commands })).toEqual([]);
});
