// A team lead in the box, with one place for all agents. The first mate starts it on the Owner's words, it starts two
// crewmates and ends its turn, which gives them the place; Crew quits while the second is at work; after the start both
// reports have reached the lead and none the first mate, the lead closes its crew and reports, and the first mate hears it.
// Then a lead whose task is a change starts two crewmates on one line. It merges the first, meets a conflict with the second,
// has it settled, merges it too, and shows the whole on its own merge card, whose Merge the Owner presses.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { StubRequest } from "../../../engine/tests/helpers/anthropicDialect.ts";
import { briefDocuments } from "../../../src/backend/engine/briefDocuments.ts";
import { crewInstructions } from "../../../src/backend/engine/instructions.ts";
import type { Engine } from "../../../src/engine/contract.ts";
import { type Answer, answerBy, claudeFolder, cardsOf, connectionsTried, expect, finish, home, projectFolder, projects, readyCard, reposOf, running, say, startEngines, until, workspace } from "./place.ts";
import { changes, documentOf, shell, type Step } from "./script.ts";

const GROUP = "g-one";
const WANTED = "Have a team lead look over our fees.";
const git = projectFolder("Projects/QuizLab");
projects.push({ id: "p-QuizLab", name: "QuizLab", root: "Projects/QuizLab", groupId: GROUP });
mkdirSync(join(workspace, "Apps/pomade-crew"), { recursive: true });
writeFileSync(join(workspace, "Apps/pomade-crew/settings.json"), `${JSON.stringify({ sessions: "own", crewmates: 1 })}\n`);
const ROLE = "Only a team lead reads this line.";
mkdirSync(join(workspace, "Projects/QuizLab/.crew/roles"), { recursive: true });
writeFileSync(join(workspace, "Projects/QuizLab/.crew/roles/team-lead.md"), `${ROLE}\n`);
git("add", "-A");
git("commit", "--quiet", "-m", "Words for team leads");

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

/** A private file of the project, which the first of the two crewmates copies into its change. */
const NOTES = join(workspace, "Projects/QuizLab/private/notes.md");
mkdirSync(join(NOTES, ".."), { recursive: true });
writeFileSync(NOTES, Array.from({ length: 20 }, (_, at) => `Line ${at} of the note on what we charge.\n`).join(""));
writeFileSync(join(workspace, "Projects/QuizLab/.git/info/exclude"), "/private/\nstory.json\n");
const WANTS_CHANGE = "Have a team lead move our prices.";
const PARTS = { euros: "Write the price in euros", pounds: "Write the price in pounds" } as const;
type Part = keyof typeof PARTS;
const parts = Object.keys(PARTS) as Part[];
const steps = new Map<string, number>();
const nextOf = (who: string): number => {
  const at = steps.get(who) ?? 0;
  steps.set(who, at + 1);
  return at;
};
let isChangeStarted = false;
/** What the second lead did, in its order. */
const did: string[] = [];

/** The lead of a change: its crew's cards wake it, and it merges once both are up. */
function changeLead(said: string, tools: readonly string[]): Step {
  const tool = (name: string): string => tools.find((each) => each.endsWith(name)) ?? name;
  const once = (what: string, step: Step): Step => {
    did.push(what);
    return step;
  };
  const part = parts.find((each) => !did.includes(`start ${each}`));
  if (part) return once(`start ${part}`, { call: { name: tool("start_crewmate"), args: { title: PARTS[part], intent: `Put the price on its line: ${part}.`, documents: [], difficulty: "low", changes: true } } });
  const ready = (each: Part): RegExpMatchArray[] => [...said.matchAll(new RegExp(`([\\w-]+) \\\\+"${PARTS[each]}\\\\+" has a change ready for you`, "g"))];
  const cards = (each: Part): number => ready(each).length;
  const keyOf = (each: Part): string => ready(each)[0]?.[1] ?? "none";
  const merge = (each: Part): Step => ({ call: { name: tool("merge_crewmate"), args: { task: keyOf(each) } } });
  if (cards("euros") === 0 || cards("pounds") === 0) return { say: "I wait for both changes." };
  if (!did.includes("merge euros")) return once("merge euros", merge("euros"));
  if (!did.includes("merge pounds")) return once("merge pounds", merge("pounds"));
  if (!did.includes("write")) return once("write", { call: { name: tool("write_to_crewmate"), args: { task: keyOf("pounds"), text: "Bring my branch into yours, keep both prices, and show your card again." } } });
  const isMerged = (each: Part): boolean => new RegExp(`Merged [\\w-]+ \\\\+"${PARTS[each]}`).test(said);
  // Each word of its card is one try: a merge while the crewmate still works is refused, and the card is told again.
  const tries = did.filter((each) => each === "merge pounds again").length;
  if (!isMerged("pounds")) return cards("pounds") < 2 + tries ? { say: "I wait for the conflict to be settled." } : once("merge pounds again", merge("pounds"));
  return changes("whole", "cat price.md && printf 'Checked\\n' > checked.md")[nextOf("lead's card")] ?? { say: "Done." };
}

/** A crewmate that writes its price, and settles the conflict when its lead asks. */
function changeCrew(part: Part, said: string): Step {
  const onto = /Your branch started from its branch, ([^ ,]+),/.exec(said)?.[1] ?? "none";
  const write = changes(`price-${part}`, `printf 'The price in ${part}\\n' > price.md`, [], onto);
  if (said.includes("keep both prices")) {
    // A story keeps the base it first named, which is now before the merge and the crewmate's own commit.
    const settled = changes(`price-${part}`, `(git merge -q ${onto} || true) && printf 'The price in euros\\nThe price in pounds\\n' > price.md`, [], "HEAD~2");
    return settled[nextOf(`${part} settles`)] ?? { say: "Done." };
  }
  if (part === "euros") {
    const [commit, story, card, ...rest] = changes(`price-${part}`, `mkdir -p docs && cp '${NOTES}' docs/notes.md && printf 'The price in ${part}\\n' > price.md`, [], onto);
    // Crew takes the copy out at the first try, so the story is written anew for the branch without it.
    return [commit, story, card, story, card, ...rest][nextOf(part)] ?? { say: "Done." };
  }
  return write[nextOf(part)] ?? { say: "Done." };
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
    if (!isChangeStarted && said.includes(WANTS_CHANGE)) {
      isChangeStarted = true;
      const repo = /([0-9a-f]{8})(?:\\*")?,QuizLab/.exec(all)?.[1];
      return { role: "first mate", call: { name: spawn, args: { title: "Move the prices", goal: "Put every price in one file.", user_words: WANTS_CHANGE, repo_id: repo, documents: [], shape: { kind: "implement", role: "lead" } } } };
    }
    if (hasStarted || !said.includes(WANTED)) return { role: "first mate", say: "Noted." };
    hasStarted = true;
    const repo = /([0-9a-f]{8})(?:\\*")?,QuizLab/.exec(said)?.[1];
    return { role: "first mate", call: { name: spawn, args: { title: "Look over the fees", goal: "Say what the fees and the taxes are.", user_words: WANTED, repo_id: repo, documents: [], constraints: [{ kind: "read-only" }], shape: { kind: "research", role: "lead" } } } };
  }
  if (!tools.includes("Bash")) return { role: "other", say: "research" };
  if (tools.some((name) => name.endsWith("start_crewmate"))) {
    if (said.includes("Put every price in one file.")) {
      keep("change lead");
      return { role: "change lead", ...changeLead(said, tools) };
    }
    keep("lead");
    return { role: "lead", ...lead(said, tools) };
  }
  const part = parts.find((each) => said.includes(`Put the price on its line: ${each}.`));
  if (part) {
    keep(part);
    return { role: part, ...changeCrew(part, said) };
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

const before = git("rev-parse", "main");
await engine().ask("inf:converse", [WANTS_CHANGE]);
const told = (): string => heard.get("change lead") ?? "";
await until("the lead has merged one change, and the other hits a conflict", 240, () => told().includes("hit a conflict in price.md. Nothing was changed."));
expect("the Owner has neither card on the desk", !(await cardsOf(engine())).some(({ title, status }) => status === "ready" && Object.values<string>(PARTS).includes(title)));
await until("it has merged the other once its crewmate settled it, and shows its own card", 240, async () => did.includes("merge pounds again") && (await readyCard(engine(), /merge/i)) !== undefined);
expect("no branch brings the copy of a private file, in no commit", git("log", "--branches", "--format=%h", "--", "docs/notes.md") === "");
expect("main has moved by nothing", git("rev-parse", "main") === before);
expect("the first mate heard of neither change", !(heard.get("first mate") ?? "").includes("has a change ready"));
const merge = await readyCard(engine(), /merge/i);
if (merge) await engine().ask("inf:cards:act", [merge.card.id, merge.action, "chrome"]);
await until("the Owner's Merge brings the whole to main", 120, () => git("rev-parse", "main") !== before);
expect("as one commit", git("rev-list", "--count", `${before}..main`) === "1");
expect("with both changes in it", git("show", "main:price.md") === "The price in euros\nThe price in pounds");

await second.stop();
const tried = connectionsTried();
expect(`no connection beyond this Mac was tried${tried.length > 0 ? `: ${JSON.stringify(tried).slice(0, 600)}` : ""}`, tried.length === 0);
await finish();
