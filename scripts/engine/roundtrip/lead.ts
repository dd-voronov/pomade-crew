// A team lead in the box, with one place for all agents. The first mate starts it on the Owner's words, it starts two
// crewmates and ends its turn, which gives them the place; Crew quits while the second is at work; after the start both
// reports have reached the lead and none the first mate, the lead closes its crew and reports, and the first mate hears it.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { StubRequest } from "../../../engine/tests/helpers/anthropicDialect.ts";
import { briefDocuments } from "../../../src/backend/engine/briefDocuments.ts";
import { crewInstructions } from "../../../src/backend/engine/instructions.ts";
import type { Engine } from "../../../src/engine/contract.ts";
import { type Answer, answerBy, claudeFolder, connectionsTried, expect, finish, home, projectFolder, projects, reposOf, running, say, startEngines, until, workspace } from "./place.ts";
import { documentOf, shell, type Step } from "./script.ts";

const GROUP = "g-one";
const WANTED = "Have a team lead look over our fees.";
projectFolder("Projects/QuizLab");
projects.push({ id: "p-QuizLab", name: "QuizLab", root: "Projects/QuizLab", groupId: GROUP });
mkdirSync(join(workspace, "Apps/pomade-crew"), { recursive: true });
writeFileSync(join(workspace, "Apps/pomade-crew/settings.json"), `${JSON.stringify({ sessions: "own", crewmates: 1 })}\n`);
const ROLE = "Only a team lead reads this line.";
mkdirSync(join(workspace, "Projects/QuizLab/.crew/roles"), { recursive: true });
writeFileSync(join(workspace, "Projects/QuizLab/.crew/roles/team-lead.md"), `${ROLE}\n`);

const report = (words: string): Step => shell(`pomade-crew-task report --text '${words}' --summary '${words}' --finished`);
const FOUND = { fees: "The fee is two euros in every order.", taxes: "The tax is a tenth of the fee." } as const;
type Piece = keyof typeof FOUND;
const pieces = Object.keys(FOUND) as Piece[];
const titleOf = (piece: Piece): string => `Find out about the ${piece}`;

/** All that was sent for each agent, as it stood in its last request, and the tools it was served. */
const heard = new Map<string, string>();
const served = new Map<string, string[]>();
const began: Piece[] = [];
let letGo = (): void => undefined;
let held: Promise<void> | undefined = new Promise((resolve) => (letGo = resolve));
let hasStarted = false;
let crewStarted = 0;
/** The engine refuses a report once, when no card answers the Owner; the lead then says it again. */
let reports = 0;
const closed = new Set<Piece>();

function lead(said: string, tools: readonly string[]): Step {
  const tool = (name: string): string => tools.find((each) => each.endsWith(name)) ?? name;
  const next = pieces[crewStarted];
  if (next) {
    crewStarted += 1;
    return { call: { name: tool("start_crewmate"), args: { title: titleOf(next), intent: `Look it up in the project: ${next}.`, documents: [], difficulty: "low", kind: "research" } } };
  }
  const known = pieces.filter((piece) => said.includes(FOUND[piece]));
  const done = known.find((piece) => !closed.has(piece));
  if (done) {
    closed.add(done);
    const key = new RegExp(`About (\\S+) \\\\+"${titleOf(done)}`).exec(said)?.[1] ?? "none";
    return { call: { name: tool("close_crewmate"), args: { task: key, reason: "its answer is used" } } };
  }
  if (known.length === pieces.length && reports < (said.includes("Report refused once") ? 2 : 1)) {
    reports += 1;
    return report("The fees and the taxes are looked over.");
  }
  return { say: known.length === pieces.length ? "Done." : "I wait for my crew." };
}

answerBy(async ({ body }: StubRequest): Promise<Answer> => {
  const said = JSON.stringify(body.messages ?? "");
  const all = JSON.stringify(body);
  const tools = (body.tools ?? []).map(({ name }) => name);
  const keep = (role: string): void => {
    heard.set(role, `${heard.get(role) ?? ""}\n${all}`);
    served.set(role, tools);
  };
  const spawn = tools.find((name) => name.endsWith("spawn_crewmate"));
  if (spawn) {
    keep("first mate");
    if (hasStarted || !said.includes(WANTED)) return { role: "first mate", say: "Noted." };
    hasStarted = true;
    const repo = /([0-9a-f]{8})(?:\\*")?,QuizLab/.exec(said)?.[1];
    return { role: "first mate", call: { name: spawn, args: { title: "Look over the fees", goal: "Say what the fees and the taxes are.", user_words: WANTED, repo_id: repo, documents: [], constraints: [{ kind: "read-only" }], shape: { kind: "research", role: "lead" } } } };
  }
  if (!tools.includes("Bash")) return { role: "other", say: "research" };
  if (tools.some((name) => name.endsWith("start_crewmate"))) {
    keep("lead");
    return { role: "lead", ...lead(said, tools) };
  }
  const piece = pieces.find((each) => said.includes(`Look it up in the project: ${each}.`));
  if (!piece) return { role: "other", say: "Done." };
  keep(piece);
  if (!began.includes(piece)) began.push(piece);
  if (piece === "taxes") await held;
  // By its own conversation: an answer that a quit cut off was never heard, and is given again.
  return { role: piece, ...(said.includes(`--summary '${FOUND[piece]}'`) ? { say: "Done." } : report(FOUND[piece])) };
});

const textsOf = (group: string) => ({ firstmate: () => ({ group_document: documentOf(group, "first") }), crewmate: () => documentOf(group, "first") });
const instructions = crewInstructions({ workspace, agentFolder: claudeFolder, say, home }).forFolder;
const agent = { instructions, documents: briefDocuments({ instructions }) };
const engine = (): Engine => {
  const at = running.get(GROUP);
  if (!at) throw new Error("the engine does not run");
  return at;
};
type Task = { id: string; title: string; status: string; parentId?: string | null };
const tasksOf = async (): Promise<Task[]> => ((await engine().ask("inf:tasks:board", [])) as { tasks: Task[] }).tasks;
const statusOf = async (title: string): Promise<string | undefined> => (await tasksOf()).find((task) => task.title === title)?.status;
const isInStep = async (): Promise<boolean> => (await reposOf(GROUP)).length === 1;

const first = await startEngines([GROUP], textsOf, { agent });
await until("the engine has its group's project", 20, isInStep);
await engine().ask("inf:converse", [WANTED]);
await until("the lead has started its crew, and the first of them is done at the one place there is", 120, () => (heard.get("lead") ?? "").includes(FOUND.fees));
await until("the second is at work, after it", 60, () => began.length === 2 && began[0] === "fees");
const factsOf = (title: string) => [...engine().crew().values()].find((task) => task.title === title);
const leading = factsOf("Look over the fees");
expect("the screens are told of the lead's crew in the order it started, under the lead's limit", leading?.crew?.join() === pieces.map((piece) => factsOf(titleOf(piece))?.id).join() && leading.cost.limitUsd === 50 && pieces.every((piece) => factsOf(titleOf(piece))?.lead === leading.id));
await first.stop();
running.clear();
say("Crew has quit, with a crewmate at work");
held = undefined;
letGo();
const second = await startEngines([GROUP], textsOf, { agent });
await until("the engine has its group's project again", 20, isInStep);
await until("the lead has heard its whole crew", 120, () => pieces.every((piece) => (heard.get("lead") ?? "").includes(FOUND[piece])));
await until("the lead has closed its crew", 60, async () => (await Promise.all(pieces.map(async (piece) => statusOf(titleOf(piece))))).every((status) => status === undefined || status === "done" || status === "dropped"));
expect("each by its own call", closed.size === pieces.length);
await until("the first mate hears the lead's report", 60, () => (heard.get("first mate") ?? "").includes("The fees and the taxes are looked over."));
const mate = heard.get("first mate") ?? "";
expect("and no report of the lead's crew", pieces.every((piece) => !mate.includes(FOUND[piece])));
expect("no crewmate is served a lead's tool", pieces.every((piece) => !(served.get(piece) ?? []).some((name) => /start_crewmate|my_crew|tell_first_mate/.test(name))));
expect("the lead alone reads the project's file for team leads", (heard.get("lead") ?? "").includes(ROLE) && pieces.every((piece) => !(heard.get(piece) ?? "").includes(ROLE)));
expect("its crew knows whom it works for", pieces.every((piece) => (heard.get(piece) ?? "").includes("You work for a team lead")));

await second.stop();
const tried = connectionsTried();
expect(`no connection beyond this Mac was tried${tried.length > 0 ? `: ${JSON.stringify(tried).slice(0, 600)}` : ""}`, tried.length === 0);
await finish();
