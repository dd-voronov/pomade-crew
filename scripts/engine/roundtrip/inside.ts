// The round trip itself, in the box: Crew's own manager runs three groups' engines side by side from the built files.
// In each the Owner asks for a change, which a crewmate commits and pushes; one is merged, and one group gets a new
// project of Pomade's. Talks to the engines as Crew's backend does, through their contract.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { Engine } from "../../../src/engine/contract.ts";
import { answerBy, api, claudeFolder, connectionsTried, expect, finish, home, megabytes, projectFolder, projects, readyCard, reposOf, running, say, startEngines, until, workspace } from "./place.ts";
import { asked, crewScript, documentOf, LINE, PUSHED, WANTS_PROJECT } from "./script.ts";

const GROUPS = { "g-one": "QuizLab", "g-two": "Bakery", "g-three": "Garden" } as const;
const groups = Object.keys(GROUPS) as (keyof typeof GROUPS)[];

/** Git in each group's project, whose remote is a bare repository of its own on this Mac. */
const gitIn = new Map<string, (...args: string[]) => string>();
const remoteOf = (group: string): string => join(home, "remotes", `${group}.git`);
const inRemote = (group: string, ...args: string[]): string => execFileSync("git", ["-C", remoteOf(group), ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
for (const group of groups) {
  const name = GROUPS[group];
  const git = projectFolder(`Projects/${name}`);
  execFileSync("git", ["init", "--quiet", "--bare", "-b", "main", remoteOf(group)]);
  git("remote", "add", "origin", remoteOf(group));
  git("push", "--quiet", "-u", "origin", "main");
  gitIn.set(group, git);
  projects.push({ id: `p-${name}`, name, root: `Projects/${name}`, groupId: group });
}
const DIRECTION = "Keep every question short.";
mkdirSync(join(workspace, "Apps/pomade-crew/groups/g-one"), { recursive: true });
writeFileSync(join(workspace, "Apps/pomade-crew/groups/g-one/DIRECTIONS.md"), `- ${DIRECTION}\n`);

const answerOf = crewScript(GROUPS);
/** Who was given what: a group's document in which wording, or the direction. */
const told = new Set<string>();
let wording = "first";
answerBy((request) => {
  const answer = answerOf(request);
  const said = JSON.stringify(request.body);
  for (const group of groups) for (const about of ["first", "second"]) if (said.includes(documentOf(group, about))) told.add(`${answer.role}: ${about} of ${group}`);
  if (said.includes(DIRECTION)) told.add(`${answer.role}: direction`);
  return answer;
});

const engines = await startEngines(groups, (group) => ({ firstmate: () => ({ group_document: documentOf(group, wording) }), crewmate: () => documentOf(group, wording) }));
const engineOf = (group: string): Engine => {
  const engine = running.get(group);
  if (!engine) throw new Error(`${group} does not run`);
  return engine;
};
expect("the account has a model in each", groups.every((group) => engineOf(group).facts().models > 0));
await until("each engine has its group's project and no other's", 20, async () => (await Promise.all(groups.map(async (group) => (await reposOf(group)).map(({ name }) => name).join() === GROUPS[group]))).every(Boolean));

await Promise.all(groups.map((group) => engineOf(group).ask("inf:converse", [asked(GROUPS[group])])));
say("the Owner asked for a line in the README of each project");
await until("each crewmate pushed its line to its own project's remote", 60, () =>
  groups.every((group) => {
    try {
      return inRemote(group, "show", `${PUSHED}:README.md`) === `# ${GROUPS[group]}\n${LINE}` && inRemote(group, "show", "main:README.md") === `# ${GROUPS[group]}`;
    } catch {
      return false;
    }
  }),
);
for (const group of groups) {
  const at = join(workspace, "Apps/pomade-crew/engine", group);
  const copies = join(at, ".pomade/worktrees");
  const [task = ""] = existsSync(join(copies, "tasks")) ? readdirSync(join(copies, "tasks")) : [];
  expect(`${group} keeps everything under .pomade: data beside the working copies, one task's among them`, readdirSync(at).join() === ".pomade" && existsSync(join(at, ".pomade/data/firstmate.db")) && existsSync(join(copies, "tasks", task, "README.md")));
}

const one = engineOf("g-one");
const git = gitIn.get("g-one") ?? (() => "");
await until("the crewmate's merge card is up in each and can be answered", 40, async () => (await Promise.all(groups.map((group) => readyCard(engineOf(group), /merge/i)))).every(Boolean));
const merge = await readyCard(one, /merge/i);
if (merge) {
  await one.ask("inf:cards:act", [merge.card.id, merge.action, "chrome"]);
  say("the Owner pressed merge in g-one");
  // One wait too long is enough to know: what comes after it is not waited for.
  if (await until("main has the line, once", 25, () => git("show", "main:README.md") === `# QuizLab\n${LINE}`)) await until("the task is closed", 10, () => one.facts().openTasks === 0);
  expect("it landed as one commit of Crew's", git("rev-list", "--count", "main") === "2" && git("for-each-ref", "refs/pomade-crew/landed").split("\n").length === 1);
  await until("the crewmate's branch is gone", 10, () => git("for-each-ref", "--format=%(refname:short)", "refs/heads") === "main");
}
expect("nothing landed in the other groups' projects", ["g-two", "g-three"].every((group) => gitIn.get(group)?.("rev-list", "--count", "main") === "1"));
expect("every first mate and crewmate was given its own group's document and no other's", groups.every((group) => ["first mate", "crewmate"].every((role) => groups.every((other) => told.has(`${group} ${role}: first of ${other}`) === (group === other)))));
const directed = [...told].flatMap((each) => (each.endsWith(": direction") ? [each.replace(": direction", "")] : []));
expect(`the direction in g-one's file reached its first mate and crewmate, and no other group's; it reached: ${directed.join(", ")}`, ["g-one first mate", "g-one crewmate"].every((role) => directed.includes(role)) && !directed.some((role) => /g-two|g-three/.test(role)));
wording = "second";
await one.ask("inf:converse", ["Thank you."]);
await until("the first mate is given the document's new words", 25, () => told.has("g-one first mate: second of g-one"));

const three = engineOf("g-three");
await three.ask("inf:converse", [WANTS_PROJECT]);
await until("the first mate's card asks for a new project", 25, async () => (await readyCard(three, /add/i)) !== undefined);
expect("nothing was made before the press", !existsSync(join(workspace, "Projects/recipes")));
const add = await readyCard(three, /add/i);
if (add) {
  await three.ask("inf:cards:act", [add.card.id, add.action, "chrome"]);
  await until("Pomade made the project in the group, and the engine has it", 25, async () => projects.some(({ name, groupId }) => name === "Our recipes" && groupId === "g-three") && (await reposOf("g-three")).some(({ name, path }) => name === "Our-recipes" && path === join(workspace, "Projects/recipes")));
}
say(`${api.requests.length} requests answered; ${megabytes(process.memoryUsage().rss)} MB in all`);
const programs = execFileSync("ps", ["-axo", "ppid=,rss=,command="], { encoding: "utf8" }).split("\n").map((line) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line)).filter((found) => found?.[1] === String(process.pid));
for (const found of programs) say(`   beside it: ${megabytes(Number(found?.[2]) * 1024)} MB  ${found?.[3]?.slice(0, 120)}`);

await engines.stop();
say("all three are stopped");
expect("the agent's folder and its instructions are still there", readFileSync(join(claudeFolder, "CLAUDE.md"), "utf8").includes("own instructions"));
expect("the agent's folder is marked as an app's", existsSync(join(claudeFolder, ".app-folder")));
expect("nothing was made in the person's own Claude folder", !existsSync(join(home, ".claude", "projects")));
const tried = connectionsTried();
expect(`no connection beyond this Mac was tried${tried.length > 0 ? `; ${tried.length} were:\n${[...new Set(tried.map((each) => JSON.stringify(each)))].join("\n")}` : ""}`, tried.length === 0);
await finish();
