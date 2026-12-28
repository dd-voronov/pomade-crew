// What the engine's code and its runbooks say, against what Crew leaves out: no text that can reach an agent or the
// Owner names a tool, a command, an action or a screen that isn't there. The engine's own test
// (`engine/src/crewHost/leftOut.test.ts`) reads the texts as the agents are given them; this one also reads refusals
// and wakes, which are said only when something happens.

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import ts from "typescript";
import { expect, it } from "vitest";

import { LEFT_OUT } from "./leftOut.ts";
import { TOOL_WORDS } from "./toolWords.ts";

const engine = fileURLToPath(new URL("../../engine/", import.meta.url));

/** Code and records that no agent of Crew's reads. */
const NEVER_READ: Record<string, RegExp> = {
  "Records of how the texts came to be, for developers.": /^src\/core\/prompts\/contract-revisions\/|^src\/shared\/contract-changes\/|\/\.architecture\.json$/,
  "Parts that never run in Crew: nothing starts them, or the host doesn't give them.":
    /^src\/core\/(integrations|secrets|personal|devices|update|releaseNotes|call|antigravity|homeMove|standby|placed|helper|feedback|connection|batches|tailscale|usageReport|decisions|secretHelper)\//,
  "The tools and commands left out themselves, and how much knowledge is saved.":
    /^src\/core\/(knowledge\/(knowledgeTools|context)|axi\/(integrationCommands|secretCommands|fileCommands|feedbackCommands|captainCommands|commandDoor|axiProcess)|pi\/(personalizeTool|pluginTools|integrationTools|secretTools|callTool|panelTools|scheduleTools)|orchestrator\/(integrationApprovalCard|ruleUseOn|feedbackFromApp|teamQueueLeft))\.ts$/,
  "The list of actions, each read by the engine's own test when Crew offers it.": /^src\/shared\/(actions|automationActions)\.ts$/,
  "What the windows of Infinitary's own app say, and its actions left out, which Crew's list takes away one by one.":
    /^src\/shared\/(actionCoverage|panelChanges|panelActions|settingsActs|settingsPlaces|showActions|savedResetActions|ambient\w*|appearanceActions|themeActions|deviceAbilityActions|deviceInvite|deviceSetup|handoverActions|integrationActions|crewActionsActions|allowanceReaderOfferActions|joinByAddress|nearbyMacs|remoteLogin|secretBring|secrets|sharing|updateWords|windowAsks|workComputer|integrations|panelSettings|deviceNames|feedback|files|plugins\/.*)\.ts$/,
  "The person's own folder of runbooks and panels, which Crew doesn't make.": /^resources\/personal-workspace\//,
};

const OTHER_COMPUTERS = "Said only while a task runs on another computer or could move to one, or its line there holds a run.";
const A_BATCH = "Said only of a batch of pull requests, which no project of Crew's makes.";
/** Texts that name one all the same, and are never said in Crew. */
const NEVER_SAID: { file: string; text: RegExp; why: string }[] = [
  { file: "src/core/orchestrator/computerMoves.ts", text: /out of reach|moveOutOfReach/, why: OTHER_COMPUTERS },
  { file: "src/core/orchestrator/mergeAuthorization.ts", text: /move_task/, why: OTHER_COMPUTERS },
  { file: "src/core/orchestrator/turnWakes.ts", text: /move_task/, why: OTHER_COMPUTERS },
  { file: "src/core/orchestrator/noticeWakes.ts", text: /move_task/, why: OTHER_COMPUTERS },
  { file: "src/core/pi/crewTools.ts", text: /move_task/, why: OTHER_COMPUTERS },
  { file: "src/core/orchestrator/spentStarts.ts", text: /no subscription of its own/, why: OTHER_COMPUTERS },
  { file: "src/core/orchestrator/firstmateContext.ts", text: /device-update/, why: OTHER_COMPUTERS },
  { file: "src/core/orchestrator/noticeWakes.ts", text: /project-batch-|BATCH_\w+OPENING/, why: A_BATCH },
  { file: "src/core/orchestrator/startWakes.ts", text: /automation-edit/, why: "Said of a task that an automation's run led to, and nobody can make an automation." },
  { file: "src/core/orchestrator/doneClose.ts", text: /project-batch-answer/, why: A_BATCH },
  { file: "src/core/orchestrator/firstmateContext.ts", text: /act on these ids/, why: "The Group Leader's list of panels, which goes with `personalize`." },
  { file: "src/core/orchestrator/intentBrief.ts", text: /lint_panel|place_panel/, why: "The brief of a panel's task, which `spawn_crewmate` can't start without `personal_ui`." },
  { file: "src/core/orchestrator/wakes.ts", text: /say_on_call/, why: "Under words said on a call." },
  { file: "src/core/orchestrator/crewSignIn.ts", text: /press Edit on/, why: "Of a connection a person added by its address, which Crew has no way to add." },
  { file: "src/core/orchestrator/firstmateSeat.ts", text: /press Edit on/, why: "Of a connection a person added by its address, which Crew has no way to add." },
  { file: "src/core/axi/channel.ts", text: /pomade-crew-captain/, why: "To whoever runs the captain's command, which nobody is given." },
  { file: "src/core/axi/appToolWords.ts", text: /./, why: "An expression that finds the names." },
  { file: "src/core/pi/appTools.ts", text: /panels switch|^Open Settings$/, why: "Answers of actions left out." },
  { file: "src/core/dispatcher/catalogDispatch.ts", text: /panels switch/, why: "An answer of an action left out." },
  { file: "src/core/projectFiles/projectPanels.ts", text: /./, why: "A panel's file in a project's folder; panels are off." },
  { file: "src/core/forge/providers/gitlab/attachments.ts", text: /Settings > General > Visibility/, why: "GitLab's own page." },
  { file: "src/core/workspace/repoRegistry.ts", text: /personalize/, why: "Of the personal workspace, which Crew doesn't make." },
  { file: "src/shared/reads.ts", text: /usage report sends/, why: "A read of Infinitary's windows; the Group Leader's list hasn't got it." },
];

const read = (file: string): string => readFileSync(engine + file, "utf8");
const filesOf = (folder: string): string[] => readdirSync(engine + folder, { recursive: true, encoding: "utf8" }).map((path) => `${folder}/${path}`);

/** The strings of a code file, or a plain file's lines. */
function textsOf(file: string): string[] {
  if (!file.endsWith(".ts")) return read(file).split("\n");
  const texts: string[] = [];
  const visit = (node: ts.Node): void => {
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && !ts.isImportDeclaration(node.parent) && !ts.isExportDeclaration(node.parent)) texts.push(node.text);
    else if (ts.isTemplateExpression(node)) texts.push([node.head.text, ...node.templateSpans.map(({ expression, literal }) => `\${${expression.getText()}}${literal.text}`)].join(""));
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true));
  return texts;
}

/** A name alone is code that knows the tool; a text is a sentence with it. */
const isText = (text: string): boolean => /\s/.test(text.trim());

it("names nothing in a text that Crew leaves out", () => {
  const names = [...LEFT_OUT.tools.filter((name) => name.includes("_") || name === "personalize"), "saved knowledge", "self-source", ...LEFT_OUT.commands, "pomade-crew-captain", "pomade-crew-inbox"];
  const actions = LEFT_OUT.actions.filter((name) => name.includes("-"));
  const looked = new RegExp(`\\b(${names.join("|")})\\b|(?:app_change|app_change"\\)\\})('s)? (${actions.join("|")})\\b|\\bSettings (→|->|>)|\\b(in|from|under|of|app's|Open|Reopen) Settings\\b|<emote>`);
  const leftOut = new RegExp(`^resources/runbooks/(${LEFT_OUT.runbooks.join("|")})/`);
  const found = [...filesOf("src/core"), ...filesOf("src/shared"), ...filesOf("resources/runbooks")]
    .filter((file) => /\.(ts|md|txt|html)$|runbook\.json$/.test(file) && !/\.test\.ts$|\.generated\.|\/i18n\/|\.d\.ts$/.test(file) && !leftOut.test(file) && !Object.values(NEVER_READ).some((path) => path.test(file)))
    .flatMap((file) =>
      textsOf(file)
        .filter((text) => isText(text) && looked.test(text) && !NEVER_SAID.some((one) => one.file === file && one.text.test(text)))
        .map((text) => `${file}: ${text.slice(Math.max(0, text.search(looked) - 80), text.search(looked) + 120).replace(/\n/g, " ")}`),
    );
  expect(found).toEqual([]);
});

it("docs/engine-tools.md lists each tool and command there is, and no other", () => {
  const page = readFileSync(new URL("../../docs/engine-tools.md", import.meta.url), "utf8");
  const [, tools = "", commands = ""] = page.split(/^## (?:Tools|Commands of.*)$/m);
  const listed = (part: string): string[] => [...part.matchAll(/^\| `([\w-]+)` \|/gm)].map(([, name]) => name ?? "").sort();
  const named = (file: string, pattern: RegExp): string[] => [...read(file).matchAll(pattern)].map(([, name]) => name ?? "");
  const has = (left: readonly string[], names: string[]): string[] => [...new Set(names)].filter((name) => !left.includes(name)).sort();
  // The Group Leader's, and those a crewmate's tools are built from.
  const all = [...named("src/core/session/tools.ts", /\{ name: "(\w+)", module: /g), ...named("src/core/axi/appToolRegistry.ts", /\btool: "(\w+)"/g), ...named("src/core/pi/crewmateTaskTools.ts", /^ {4,6}name: "([a-z_]+)"/gm),
    ...named("src/core/axi/leadTools.ts", /^ {2}\w+: "([a-z_]+)"/gm),
    ...named("src/core/axi/specialistTools.ts", /^ {2}\w+: "([a-z_]+)"/gm),
    // Their code names them by a constant.
    "web_search", "generate_image", "send_back_request", "read_project_file", "search_project"];
  expect(listed(tools)).toEqual(has(LEFT_OUT.tools, all));
  const launchers = readdirSync(`${engine}resources/axi-bin`).filter((name) => /^pomade-crew-[a-z]+$/.test(name) && !["pomade-crew-shell", "pomade-crew-captain", "pomade-crew-inbox"].includes(name));
  expect(listed(commands)).toEqual(has(LEFT_OUT.commands, launchers));
  // What the Owner reads of a tool in the "Inside" view is what this page says of it.
  expect(TOOL_WORDS).toEqual(Object.fromEntries([...page.matchAll(/^\| `([\w-]+)` \| [^|]+ \| (.+?) \|$/gm)].map(([, name = "", words = ""]) => [name, words.replaceAll("`", "")])));
});

it("every reason and every name of the list is the engine's own", () => {
  for (const { file, text, why } of NEVER_SAID) expect(textsOf(file).some((one) => text.test(one)), `${file}: ${why}`).toBe(true);
  const runbooks = readdirSync(`${engine}resources/runbooks`);
  expect(LEFT_OUT.runbooks.filter((name) => !runbooks.includes(name))).toEqual([]);
});
