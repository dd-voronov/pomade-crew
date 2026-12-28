// A team lead in the box, with one place for all agents. The Group Leader starts it on the Owner's words, it starts two
// crewmates and ends its turn, which gives them the place; Crew quits while the second is at work; after the start both
// reports have reached the lead and none the Group Leader, the lead closes its crew and reports, and the Group Leader hears it.
// Then a lead whose task is a change starts two crewmates on one line. It merges the first, meets a conflict with the second,
// has it settled, merges it too, and shows the whole on its own merge card, whose Merge the Owner presses. It stays: the Owner
// finds a fault in words under its test card, it repairs that and asks again, the press starts its closing work, whose
// document has a merge card of its own, and then it ends its task.
// Then a crewmate of a third lead asks twice: the lead answers the first question and passes the second on to the Owner, whose
// answer goes to the crewmate.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { StubRequest } from "../../../engine/tests/helpers/anthropicDialect.ts";
import { briefDocuments } from "../../../src/backend/engine/briefDocuments.ts";
import { crewInstructions } from "../../../src/backend/engine/instructions.ts";
import type { Engine } from "../../../src/engine/contract.ts";
import { onStage } from "../../../engine/src/shared/cards.ts";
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
  return changes("whole", "cat price.md && printf 'Checked\\n' > checked.md")[nextOf("lead's card")] ?? afterMerge(said, tool);
}

const TEST = { title: "Try the prices", body: "<p>Open the prices. Each stands on a line of its own.</p>" };
const FAULT = "The check says nothing about the pounds.";
const ENDS = "Every price stands in one file.";
const isOnMain = (file: string, words: string): boolean => git("log", "--format=%h", "-S", words, "main", "--", file) !== "";

/** What follows the Owner's Merge: a test card, a repair on their words, and after their press the closing work and the end. */
function afterMerge(said: string, tool: (name: string) => string): Step {
  const ask = (round: string): Step | undefined => (nextOf(`test ${round}`) === 0 ? { call: { name: tool("show_test_card"), args: TEST } } : undefined);
  const isPressed = said.includes("that they have tested the work and it is done");
  if (isPressed && isOnMain("docs/prices.md", "in one file")) return nextOf("finish") === 0 ? { call: { name: tool("finish_work"), args: { summary: ENDS } } } : { say: "Good-bye." };
  if (isPressed) return changes("closing", "mkdir -p docs && printf 'All prices are in one file.\\n' > docs/prices.md")[nextOf("closing")] ?? { say: "Its card is up." };
  if (isOnMain("checked.md", "pounds too")) return ask("again") ?? { say: "They test it once more." };
  if (said.includes(FAULT)) {
    const card = /card-[0-9a-f]+-tested/.exec(said)?.[0] ?? "none";
    const early = nextOf("early") === 0 ? { call: { name: tool("finish_work"), args: { summary: "Too early." } } } : undefined;
    const repair = [{ call: { name: tool("reply"), args: { card_id: card, text: "It will." } } }, ...changes("repair", "printf 'Checked, the pounds too\\n' > checked.md")];
    return early ?? repair[nextOf("repair")] ?? { say: "The repair is up." };
  }
  if (isOnMain("checked.md", "Checked")) return ask("first") ?? { say: "They test it now." };
  return { say: "Done." };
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

const WANTS_ROUNDING = "Have a team lead settle how we round.";
const ASKS = { half: "Which half goes up?", clients: "Do clients see the rounding?" } as const;
type Ask = keyof typeof ASKS;
const NOTE = "It changes what clients read. I would show it.";
const ASKER = "Settle the rounding";
let isRoundingStarted = false;

const question = (ask: Ask, no: string, yes: string): Step[] => [
  shell(`pomade-crew-card emit --title '${ASKS[ask]}' --id ${ask} --body '<p>The project does not say.</p>' --actions '${JSON.stringify([{ id: "yes", label: yes, default: true }, { id: "no", label: no }])}'`),
  shell(`pomade-crew-task report --text 'I need an answer: ${ASKS[ask]}' --summary 'One question is open.' --waiting-on-captain-reason 'The question' --waiting-on-captain-card-id ${ask}`),
  { say: "I wait for the answer." },
];

/** The crewmate asks, and asks again once it has the first answer. */
function asker(said: string): Step {
  if (/chose \\+"Clients see it/.test(said)) return [report("Halves go up, and clients see it."), { say: "Done." }][nextOf("asker ends")] ?? { say: "Done." };
  if (said.includes("Halves go up, as in the tax law.")) return question("clients", "They do not", "Clients see it")[nextOf("asker asks again")] ?? { say: "I wait." };
  return question("half", "Down", "Up")[nextOf("asker")] ?? { say: "I wait." };
}

/** The lead starts it, answers what it can, and passes on what clients see. */
function askedLead(said: string, tools: readonly string[]): Step {
  const tool = (name: string): string => tools.find((each) => each.endsWith(name)) ?? name;
  if (nextOf("rounding starts") === 0) return { call: { name: tool("start_crewmate"), args: { title: ASKER, intent: "Settle how amounts are rounded.", documents: [], difficulty: "low", kind: "research" } } };
  const cardOf = (ask: Ask): string | undefined => new RegExp(`asks you on card (\\S+): ${ASKS[ask].replace("?", "\\?")}`).exec(said)?.[1];
  const [half, clients] = [cardOf("half"), cardOf("clients")];
  if (half && nextOf("answers half") === 0) return { call: { name: tool("answer_card"), args: { card: half, choice: "yes", words: "Halves go up, as in the tax law." } } };
  if (clients && nextOf("raises clients") === 0) return { call: { name: tool("raise_card"), args: { card: clients, note: NOTE } } };
  return { say: "I wait for my crew." };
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
    if (!isRoundingStarted && said.includes(WANTS_ROUNDING)) {
      isRoundingStarted = true;
      const repo = /([0-9a-f]{8})(?:\\*")?,QuizLab/.exec(all)?.[1];
      return { role: "first mate", call: { name: spawn, args: { title: "Look at the rounding", goal: "Say how every amount is rounded.", user_words: WANTS_ROUNDING, repo_id: repo, documents: [], constraints: [{ kind: "read-only" }], shape: { kind: "research", role: "lead" } } } };
    }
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
    if (said.includes("Say how every amount is rounded.")) {
      keep("asked lead");
      return { role: "asked lead", ...askedLead(said, tools) };
    }
    keep("lead");
    return { role: "lead", ...lead(said, tools) };
  }
  const part = parts.find((each) => said.includes(`Put the price on its line: ${each}.`));
  if (part) {
    keep(part);
    return { role: part, ...changeCrew(part, said) };
  }
  if (said.includes("Settle how amounts are rounded.")) {
    keep("asker");
    return { role: "asker", ...asker(said) };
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
await until("the Group Leader hears the lead's report", 60, () => (heard.get("first mate") ?? "").includes("The fees and the taxes are looked over."));
const mate = heard.get("first mate") ?? "";
expect("and no report of the lead's crew", pieces.every((piece) => !mate.includes(FOUND[piece])));
expect("no crewmate is served a lead's tool", pieces.every((piece) => !(served.get(piece) ?? []).some((name) => /start_crewmate|my_crew|tell_first_mate|show_test_card|finish_work/.test(name))));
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
expect("the Group Leader heard of neither change", !(heard.get("first mate") ?? "").includes("has a change ready"));
const merge = await readyCard(engine(), /merge/i);
if (merge) await engine().ask("inf:cards:act", [merge.card.id, merge.action, "chrome"]);
await until("the Owner's Merge brings the whole to main", 120, () => git("rev-parse", "main") !== before);
expect("as one commit", git("rev-list", "--count", `${before}..main`) === "1");
expect("with both changes in it", git("show", "main:price.md") === "The price in euros\nThe price in pounds");
const mover = (): string => factsOf("Move the prices")?.status ?? "gone";
const TESTED = /I have tested it, it is done/;
await until("the lead stays and asks the Owner to test it", 120, async () => (await readyCard(engine(), TESTED)) !== undefined);
await until("the screens are told that it waits for the test", 30, () => factsOf("Move the prices")?.waitsForTest === true);
const firstTest = await readyCard(engine(), TESTED);
await engine().ask("inf:cards:reply", [firstTest?.card.id ?? "", FAULT]);
await until("the Owner's words bring a repair with a merge card of its own", 180, async () => (await readyCard(engine(), /merge/i)) !== undefined);
expect("before the press it can't end", told().includes("Your task stays open. ") && mover() === "active");
const repair = await readyCard(engine(), /merge/i);
if (repair) await engine().ask("inf:cards:act", [repair.card.id, repair.action, "chrome"]);
await until("once that is merged it asks again, on a new card", 180, async () => ![undefined, firstTest?.card.id].includes((await readyCard(engine(), TESTED))?.card.id));
const test = await readyCard(engine(), TESTED);
const press = (): Promise<unknown> => engine().ask("inf:cards:act", [test?.card.id ?? "", test?.action ?? "", "chrome"]);
await press();
await press().catch(() => undefined);
await until("the press starts the closing work, whose card names its document", 180, async () => (await readyCard(engine(), /merge/i))?.card.body.includes("<li><code>docs/prices.md</code></li>") === true);
const closing = await readyCard(engine(), /merge/i);
if (closing) await engine().ask("inf:cards:act", [closing.card.id, closing.action, "chrome"]);
await until("then the lead ends its task", 180, () => !["active", "open"].includes(mover()));
expect("as done", mover() === "done" || mover() === "gone");
await until("and the Group Leader hears what came of it", 60, () => (heard.get("first mate") ?? "").includes(ENDS));

await engine().ask("inf:converse", [WANTS_ROUNDING]);
const asked = (): string => heard.get("asked lead") ?? "";
/** The Owner's desk, looked at while the crewmate asks. */
const desk = new Set<string>();
await until("the lead has the second question, after its answer to the first", 240, async () => {
  for (const card of await cardsOf(engine())) if (onStage(card) && card.status === "ready") desk.add(card.title);
  return asked().includes(ASKS.clients);
});
expect("the crewmate had the lead's answer, as the lead's", (heard.get("asker") ?? "").includes("Halves go up, as in the tax law."));
await until("the second is on the Owner's desk", 60, async () => (await readyCard(engine(), /Clients see it/)) !== undefined);
const seen = await readyCard(engine(), /Clients see it/);
expect("the first never was", !desk.has(ASKS.half));
expect("as the crewmate's card", seen?.card.taskId === factsOf(ASKER)?.id);
const thread = JSON.stringify(await engine().ask("inf:cards:thread", [seen?.card.id ?? ""]));
expect("with the lead's note under it", thread.includes(`From the team lead: ${NOTE}`));
if (seen) await engine().ask("inf:cards:act", [seen.card.id, seen.action, "chrome"]);
await until("the Owner's answer reaches the crewmate, which reports to the lead", 120, () => asked().includes("Halves go up, and clients see it."));
expect("and the lead has a copy of it", /The captain chose \\+"Clients see it/.test(asked()));
expect("the Group Leader was not told of either", !Object.values<string>(ASKS).some((each) => (heard.get("first mate") ?? "").includes(`I need an answer: ${each}`)));

expect("nor of the file for team leads, as if it were none of the project's", !(heard.get("first mate") ?? "").includes(".crew/roles/team-lead.md"));

await second.stop();
const tried = connectionsTried();
expect(`no connection beyond this Mac was tried${tried.length > 0 ? `: ${JSON.stringify(tried).slice(0, 600)}` : ""}`, tried.length === 0);
await finish();
