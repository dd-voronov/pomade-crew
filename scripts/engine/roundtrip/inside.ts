// The round trip itself, in the box: Crew's own manager runs three groups' engines side by side from the built files.
// In each the Owner asks for a change, which a crewmate commits; one is merged by their press, one without it, as they
// chose for its group, and the third group gets a new project of Pomade's. The crewmates' model is used up at first, and each agent's instructions and model are looked at. Talks to the engines as Crew's backend does, through their contract.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { briefDocuments } from "../../../src/backend/engine/briefDocuments.ts";
import { crewInstructions } from "../../../src/backend/engine/instructions.ts";
import { mergeAloneChoice } from "../../../src/backend/engine/mergeAlone.ts";
import type { AnswerAnswer, CardList, ReadAnswer } from "../../../src/cards/api.ts";
import type { MateAnswer } from "../../../src/mates/api.ts";
import type { ScreenTaskList, ScreenTaskRead } from "../../../src/tasks/onScreen.ts";
import type { Engine, EngineLimit, EngineModels, EngineRoom } from "../../../src/engine/contract.ts";
import { MERGE_ALONE_METHODS } from "../../../src/engine/mergeAlone.ts";
import { answerBy, api, cardsOf, claudeFolder, connectionsTried, engineCode, expect, finish, home, megabytes, projectFolder, projects, readyCard, reposOf, running, say, startEngines, until, workspace } from "./place.ts";
import { screensOf } from "./screens.ts";
import { asked, crewScript, documentOf, LINE, WANTS_PROJECT } from "./script.ts";

const GROUPS = { "g-one": "QuizLab", "g-two": "Bakery", "g-three": "Garden" } as const;
const groups = Object.keys(GROUPS) as (keyof typeof GROUPS)[];

/** Git in each group's project, whose remote is a bare repository of its own on this Mac. */
const gitIn = new Map<string, (...args: string[]) => string>();
const remoteOf = (group: string): string => join(home, "remotes", `${group}.git`);
const inRemote = (group: string, ...args: string[]): string => execFileSync("git", ["-C", remoteOf(group), ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
for (const group of groups) {
  const name = GROUPS[group];
  const git = projectFolder(`Projects/${name}`);
  writeFileSync(join(workspace, `Projects/${name}/CLAUDE.md`), "The project's instructions.\n");
  writeFileSync(join(workspace, `Projects/${name}/checks.md`), "How the project's checks are run.\n");
  writeFileSync(join(workspace, `Projects/${name}/.gitignore`), ".crew/\nprivate/\n");
  git("add", "-A");
  git("commit", "--quiet", "--amend", "--no-edit");
  execFileSync("git", ["init", "--quiet", "--bare", "-b", "main", remoteOf(group)]);
  git("remote", "add", "origin", remoteOf(group));
  git("push", "--quiet", "-u", "origin", "main");
  gitIn.set(group, git);
  projects.push({ id: `p-${name}`, name, root: `Projects/${name}`, groupId: group });
}
const DIRECTION = "Keep every question short.";
mkdirSync(join(workspace, "Apps/pomade-crew/groups/g-one"), { recursive: true });
writeFileSync(join(workspace, "Apps/pomade-crew/groups/g-one/DIRECTIONS.md"), `- ${DIRECTION}\n`);

writeFileSync(join(workspace, "CLAUDE.md"), "The workspace's instructions.\n@more.md\n");
writeFileSync(join(workspace, "more.md"), "What the workspace's instructions import.\n");
const INSTRUCTIONS = ["The crew's own instructions.", "The workspace's instructions.", "What the workspace's instructions import.", "The project's instructions."];
// One group's project has a file for its crewmates, which git doesn't keep, as its working copies don't have it.
const ROLE = "The project's words for its crewmates.";
const roleFile = join(workspace, "Projects/Bakery/.crew/roles/crewmate.md");
mkdirSync(join(roleFile, ".."), { recursive: true });
writeFileSync(roleFile, `${ROLE}\n@private/rules.md\n`);
const RULES = "Rules that git doesn't keep.";
mkdirSync(join(workspace, "Projects/Bakery/private"), { recursive: true });
writeFileSync(join(workspace, "Projects/Bakery/private/rules.md"), `${RULES}\n`);
// Another's Group Leader names documents: one of the working copy, and one that only the project's folder has.
const DOCUMENTS = { "How the project's checks are run.": "checks.md", "A plan that git doesn't keep.": "private/plan.md" };
mkdirSync(join(workspace, "Projects/QuizLab/private"), { recursive: true });
writeFileSync(join(workspace, "Projects/QuizLab/private/plan.md"), "A plan that git doesn't keep.\n");
const PROJECTS_OWN = [INSTRUCTIONS[3] ?? "", ROLE, RULES, ...Object.keys(DOCUMENTS)];
/** Who read which instructions, and on which model each worked. */
const read = new Set<string>();
const ranOn = new Set<string>();

const answerOf = crewScript(GROUPS, undefined, { "g-one": Object.values(DOCUMENTS) });
/** Who was given what: a group's document in which wording, or the direction. */
const told = new Set<string>();
let wording = "first";
answerBy((request) => {
  const answer = answerOf(request);
  const said = JSON.stringify(request.body);
  for (const group of groups) for (const about of ["first", "second"]) if (said.includes(documentOf(group, about))) told.add(`${answer.role}: ${about} of ${group}`);
  for (const text of [...INSTRUCTIONS, ...PROJECTS_OWN]) if (said.includes(text)) read.add(`${answer.role}: ${text}`);
  ranOn.add(`${answer.role}: ${String((request.body as { model?: unknown }).model)}`);
  if (said.includes(DIRECTION)) told.add(`${answer.role}: direction`);
  return answer;
});

const login = (await engineCode()).openLogin({ claudeFolder, dataDir: join(workspace, "Apps/pomade-crew/engine/.login") });
expect("Claude Code says who is signed in to the crew's folder", (await login.read())?.email === "user@example.com");
// Crew's choice: a crewmate's model is used up at first, and nothing stands in for it.
const opus = { model: "opus", effort: "medium" };
let room: EngineRoom = { used: [{ model: "opus", resetsAt: Date.now() + 3_600_000 }] };
const roomHeard: (() => void)[] = [];
const models: EngineModels = {
  table: () => ({ levels: { low: opus, medium: opus, high: opus, premium: opus }, firstmate: { model: "haiku", effort: "low" }, fallback: { low: [], medium: [], high: [], premium: [] } }),
  room: () => Promise.resolve(room),
  onChange: (hear) => void roomHeard.push(hear),
};
const instructions = crewInstructions({ workspace, agentFolder: claudeFolder, say, home }).forFolder;
const limits: EngineLimit[] = [];
/** The Owner's choice in g-two's settings: what is rated low merges without them. */
const mergeAlone = mergeAloneChoice({ workspace, state: join(home, "app-state", "merges"), hasGroup: (group) => Promise.resolve(group in GROUPS), changed: () => {}, say });
await mergeAlone.handlers[MERGE_ALONE_METHODS.write]?.({ groupId: "g-two", choice: "low" }, { from: "" } as never);
const engines = await startEngines(groups, (group) => ({ firstmate: () => ({ group_document: documentOf(group, wording) }), crewmate: () => documentOf(group, wording) }), {
  agent: { instructions, models, documents: briefDocuments({ instructions }) },
  account: { heard: (limit) => void limits.push(limit), standing: () => [] },
  mergeAlone,
});
const engineOf = (group: string): Engine => {
  const engine = running.get(group);
  if (!engine) throw new Error(`${group} does not run`);
  return engine;
};
expect("the account has a model in each", groups.every((group) => engineOf(group).facts().models > 0));
await until("each engine has its group's project and no other's", 20, async () => (await Promise.all(groups.map(async (group) => (await reposOf(group)).map(({ name }) => name).join() === GROUPS[group]))).every(Boolean));

await Promise.all(groups.map((group) => engineOf(group).ask("inf:converse", [asked(GROUPS[group])])));
say("the Owner asked for a line in the README of each project");
await until("a card in each says that the task waits for its model", 25, async () => (await Promise.all(groups.map((group) => cardsOf(engineOf(group))))).every((cards) => cards.some(({ id }) => id.startsWith("card-spent-start"))));
expect("no crewmate works while the model is used up", ![...ranOn].some((each) => each.includes(" crewmate: ")));
room = { used: [] };
for (const hear of roomHeard) hear();
// The engine starts work that found room again in its look at the queue, once a minute.
const branchesOf = (group: string): string[] => (gitIn.get(group)?.("for-each-ref", "--format=%(refname)", "refs/heads") ?? "").split("\n").filter((ref) => ref !== "refs/heads/main");
const hasLine = (group: keyof typeof GROUPS, ref: string): boolean => gitIn.get(group)?.("show", `${ref}:README.md`) === `# ${GROUPS[group]}\n${LINE}`;
await until("once there is room, each crewmate committed its line on its own branch", 120, () => groups.every((group) => [...branchesOf(group), ...(group === "g-two" ? ["main"] : [])].some((ref) => hasLine(group, ref))));
for (const group of ["g-one", "g-three"] as const) {
  const at = join(workspace, "Apps/pomade-crew/engine", group);
  const copies = join(at, ".pomade/worktrees");
  const [task = ""] = existsSync(join(copies, "tasks")) ? readdirSync(join(copies, "tasks")) : [];
  expect(`${group} keeps everything under .pomade: data beside the working copies, one task's among them`, readdirSync(at).join() === ".pomade" && existsSync(join(at, ".pomade/data/firstmate.db")) && existsSync(join(copies, "tasks", task, "README.md")));
}

const one = engineOf("g-one");
const git = gitIn.get("g-one") ?? (() => "");
await until("the crewmate's merge card is up in two and can be answered", 40, async () => (await Promise.all(["g-one", "g-three"].map((group) => readyCard(engineOf(group), /merge/i)))).every(Boolean));
if (await until("in the third main has the line without a press", 40, () => hasLine("g-two", "main"))) {
  await until("its task is closed", 10, () => engineOf("g-two").facts().openTasks === 0);
  const told = (await cardsOf(engineOf("g-two"))).filter(({ body }) => body.includes("Merged on its own at"));
  expect("one card there tells the Owner, with no button to press", told.length === 1 && told[0]?.actions.length === 0);
}
expect("local work was sent nowhere", groups.every((group) => inRemote(group, "for-each-ref", "--format=%(refname)") === "refs/heads/main" && inRemote(group, "rev-list", "--count", "main") === "1"));
const merge = await readyCard(one, /merge/i);
if (merge) {
  // The Owner reads and presses on Crew's own screens.
  const screens = screensOf(engines);
  const { cards } = await screens.ask<CardList>("cards.list", { projectId: "p-QuizLab" });
  const row = cards.find(({ cardId }) => cardId === merge.card.id);
  expect("Crew's list has the merge card, under its project and no other", row?.status === "ok" && !(await screens.ask<CardList>("cards.list", { projectId: "p-Bakery" })).cards.some(({ cardId }) => cardId === merge.card.id));
  const card = await screens.ask<ReadAnswer>("cards.read", { projectId: "p-QuizLab", cardId: merge.card.id });
  expect("the card is read whole", card.status === "ok" && card.saved.card.body !== "" && card.own?.replies === true);
  const { tasks } = await screens.ask<ScreenTaskList>("tasks.list", { projectId: "p-QuizLab", state: "active" });
  const crewmate = await screens.ask<ScreenTaskRead>("tasks.read", { task: tasks[0]?.id ?? "" });
  expect("its crewmate is on the Group Leader's screen, with its time and what it runs on", tasks.length === 1 && crewmate.status === "ok" && crewmate.times !== null && crewmate.session?.model?.includes("opus") === true);
  const mate = await screens.ask<MateAnswer>("mates.read", { groupId: "g-one" });
  expect(`the Group Leader's last exchange is there: ${JSON.stringify(mate.exchange)}`, mate.own === true && mate.exchange.some(({ who, text }) => who === "you" && text.includes("QuizLab")));
  const press = { projectId: "p-QuizLab", cardId: merge.card.id, revision: row?.status === "ok" ? row.revision : 0, button: merge.action };
  const pressed = await screens.ask<AnswerAnswer>("cards.answer", press);
  expect(`the press is taken: ${JSON.stringify(pressed).slice(0, 300)}`, pressed.status === "answered");
  expect("a second press is not", (await screens.ask<AnswerAnswer>("cards.answer", press)).status !== "answered");
  say("the Owner pressed merge in g-one");
  // One wait too long is enough to know: what comes after it is not waited for.
  if (await until("main has the line, once", 25, () => git("show", "main:README.md") === `# QuizLab\n${LINE}`)) await until("the task is closed", 10, () => one.facts().openTasks === 0);
  expect("it landed as one commit of Crew's", git("rev-list", "--count", "main") === "2" && git("for-each-ref", "refs/pomade-crew/landed").split("\n").length === 1);
  await until("the answered card stands under Answered", 10, async () => (await screens.ask<CardList>("cards.list", { projectId: "p-QuizLab", state: "answered" })).cards.some(({ cardId }) => cardId === merge.card.id));
  screens.stop();
  await until("the crewmate's branch is gone", 10, () => git("for-each-ref", "--format=%(refname:short)", "refs/heads") === "main");
}
expect("nothing landed in the project of the group that asks", gitIn.get("g-three")?.("rev-list", "--count", "main") === "1");
expect("every Group Leader and crewmate was given its own group's document and no other's", groups.every((group) => ["first mate", "crewmate"].every((role) => groups.every((other) => told.has(`${group} ${role}: first of ${other}`) === (group === other)))));
const directed = [...told].flatMap((each) => (each.endsWith(": direction") ? [each.replace(": direction", "")] : []));
expect(`the direction in g-one's file reached its Group Leader and crewmate, and no other group's; it reached: ${directed.join(", ")}`, ["g-one first mate", "g-one crewmate"].every((role) => directed.includes(role)) && !directed.some((role) => /g-two|g-three/.test(role)));
expect(`every crewmate read all instructions, imports too: ${[...read].join(" ")}`, groups.every((group) => INSTRUCTIONS.every((text, at) => read.has(`${group} crewmate: ${text}`) === (group !== "g-two" || at < 3))));
expect("the crewmate of the project with a file for its role read that and what it imports, in place of the project's own, and no other did", [ROLE, RULES].every((text) => groups.every((group) => read.has(`${group} crewmate: ${text}`) === (group === "g-two"))));
expect("a crewmate was handed the documents its brief names, and no other was", Object.keys(DOCUMENTS).every((text) => groups.every((group) => read.has(`${group} crewmate: ${text}`) === (group === "g-one"))));
expect("no Group Leader was given a project's instructions, a role's file or a document", !groups.some((group) => PROJECTS_OWN.some((text) => read.has(`${group} first mate: ${text}`))));
wording = "second";
await one.ask("inf:converse", ["Thank you."]);
await until("the Group Leader is given the document's new words", 25, () => told.has("g-one first mate: second of g-one"));

// A Group Leader's first turn may come before the account's own list of models is read, and runs on the engine's list.
expect(`each works on the model of Crew's table: ${[...ranOn].join(", ")}`, ranOn.has("g-one first mate: claude-haiku-4-5") && groups.every((group) => ranOn.has(`${group} crewmate: claude-opus-4-8`)));

const three = engineOf("g-three");
await three.ask("inf:converse", [WANTS_PROJECT]);
await until("the Group Leader's card asks for a new project", 25, async () => (await readyCard(three, /add/i)) !== undefined);
expect("nothing was made before the press", !existsSync(join(workspace, "Projects/recipes")));
const add = await readyCard(three, /add/i);
if (add) {
  await three.ask("inf:cards:act", [add.card.id, add.action, "chrome"]);
  await until("Pomade made the project in the group, and the engine has it", 25, async () => projects.some(({ name, groupId }) => name === "Our recipes" && groupId === "g-three") && (await reposOf("g-three")).some(({ name, path }) => name === "Our-recipes" && path === join(workspace, "Projects/recipes")));
}
say(`${api.requests.length} requests answered; ${megabytes(process.memoryUsage().rss)} MB in all`);
const programs = execFileSync("ps", ["-axo", "ppid=,rss=,command="], { encoding: "utf8" }).split("\n").map((line) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line)).filter((found) => found?.[1] === String(process.pid));
for (const found of programs) say(`   beside it: ${megabytes(Number(found?.[2]) * 1024)} MB  ${found?.[3]?.slice(0, 120)}`);

for (const group of groups) engineOf(group).account?.hear({ kind: "cut-off", about: "signed_out", refused: true, whole: { accountId: "acct_crew", cutOff: { class: "signed_out" } } });
await until("engines told of a lost login serve no model", 10, () => groups.every((group) => engineOf(group).facts().models === 0));
engines.loginReplaced();
await until("and serve them again after a sign-in", 25, () => groups.every((group) => engineOf(group).facts().models > 0));
say(`${limits.length} words on the account's limits were heard`);

await engines.stop();
say("all three are stopped");
expect("the agent's folder and its instructions are still there", readFileSync(join(claudeFolder, "CLAUDE.md"), "utf8").includes("own instructions"));
expect("the agent's folder is marked as an app's", existsSync(join(claudeFolder, ".app-folder")));
expect("nothing was made in the person's own Claude folder", !existsSync(join(home, ".claude", "projects")));
const tried = connectionsTried();
expect(`no connection beyond this Mac was tried${tried.length > 0 ? `; ${tried.length} were:\n${[...new Set(tried.map((each) => JSON.stringify(each)))].join("\n")}` : ""}`, tried.length === 0);
await finish();
