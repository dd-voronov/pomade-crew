// Programs of the crew in the box. In one group a crewmate wants 9 parts: nothing is filed before the Owner presses the
// card that says so, then the parts take their turns at the one place there is, Crew quits in the middle, and after the
// start only what was not finished runs. In the other 8 parts start with no question, and what one of them spends stops
// the starter and its program together, until the Owner ends them. No program of theirs is left running either time.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

import type { StubRequest } from "../../../engine/tests/helpers/anthropicDialect.ts";
import type { Engine } from "../../../src/engine/contract.ts";
import { type Answer, answerBy, cardsOf, connectionsTried, expect, finish, projectFolder, projects, readyCard, reposOf, running, startEngines, say, until, workspace } from "./place.ts";
import { asked, crewScript, documentOf, LINE, shell, type Step } from "./script.ts";

const GROUPS = { "g-one": "QuizLab", "g-two": "Bakery" } as const;
type GroupId = keyof typeof GROUPS;
const groups = Object.keys(GROUPS) as GroupId[];
for (const group of groups) {
  const name = GROUPS[group];
  projectFolder(`Projects/${name}`);
  projects.push({ id: `p-${name}`, name, root: `Projects/${name}`, groupId: group });
}
const allow = (crewmates: number): void => writeFileSync(join(workspace, "Apps/pomade-crew/settings.json"), `${JSON.stringify({ sessions: "own", crewmates })}\n`);
mkdirSync(join(workspace, "Apps/pomade-crew"), { recursive: true });
allow(1);

const SCRIPT = "const found = await Promise.all(args.pages.map((page) => task(`Look over sheet ${page} of the handbook.`, { label: `Look over sheet ${page}` }))); return `${found.length} sheets looked over`;";
const program = (parts: number): Step =>
  shell(
    `pomade-crew-task program --title 'Look over the handbook' --goal 'Find what is wrong on each sheet.' --bound ${parts} --args '${JSON.stringify({ pages: Array.from({ length: parts }, (_, at) => at + 1) })}' --script "$(cat <<'SCRIPT'\n${SCRIPT}\nSCRIPT\n)"`,
  );
const CARD = shell(
  `pomade-crew-card emit --id nine-parts --title 'Look over 9 sheets at once?' --body '<p>One crewmate for each of the 9 sheets of the handbook.</p>' --actions '${JSON.stringify([
    { id: "start", label: "Start 9 parts", default: true },
    { id: "alone", label: "Do them one by one" },
  ])}'`,
);
const report = (words: string): Step => shell(`pomade-crew-task report --text '${words}' --summary '${words}' --finished || pomade-crew-task report --text '${words}' --summary '${words}' --finished`);
/** What a starter does, turn by turn: each ends with words. */
const STARTER: Record<GroupId, Step[]> = {
  "g-one": [program(9), CARD, { say: "I wait for the answer." }, program(9), { say: "The program runs." }, report("All 9 sheets are looked over and nothing is wrong on them."), { say: "Done." }],
  "g-two": [program(8), { say: "The program runs." }],
};

/** What each starter was last told. */
const heard = new Map<string, string>();
/** The sheets whose crewmate began, in order: again after a restart when it was not done. */
const began: string[] = [];
const steps = new Map<string, Step[]>();
/** The Claude Code program of each part, by its shell's parent. */
const pids = new Set<number>();
/** The sheets whose crewmate thinks until it is let go on. */
const thinking = new Map<string, { goesOn: Promise<void>; letGo: () => void }>();
const think = (sheet: string): void => {
  let letGo = (): void => undefined;
  const goesOn = new Promise<void>((resolve) => (letGo = resolve));
  thinking.set(sheet, { goesOn, letGo });
};
/** More than the $50 a task may spend. */
const TOO_MUCH = 20_000_000;

const mates = crewScript(GROUPS, []);
async function part(group: GroupId, number: string, said: string): Promise<Answer> {
  const sheet = `${group} ${number}`;
  const role = `${group} part ${number}`;
  let left = steps.get(sheet);
  if (!left) {
    began.push(sheet);
    left = [shell("echo client-$PPID-"), report(`Sheet ${number} is looked over and nothing is wrong on it.`), { say: "Done." }];
    steps.set(sheet, left);
  }
  for (const [, pid] of said.matchAll(/client-(\d+)-/g)) pids.add(Number(pid));
  if (left.length === 2) await thinking.get(sheet)?.goesOn;
  if (sheet === "g-two 1" && left.length === 2) return { role, say: "This took a lot of thought.", spends: TOO_MUCH };
  return { role, ...(left.shift() ?? { say: "Done." }) };
}
answerBy((request: StubRequest): Answer | Promise<Answer> => {
  const body = JSON.stringify(request.body);
  const said = JSON.stringify(request.body.messages ?? "");
  const group = groups.find((each) => body.includes(documentOf(each, "first")));
  const isCrewmate = (request.body.tools ?? []).some(({ name }) => name === "Bash") && !(request.body.tools ?? []).some(({ name }) => name.endsWith("spawn_crewmate"));
  if (!group || !isCrewmate) return mates(request);
  const sheet = /Look over sheet (\d+)/.exec(said)?.[1];
  if (sheet !== undefined && !said.includes(LINE)) return part(group, sheet, said);
  heard.set(group, said);
  return { role: `${group} starter`, ...(STARTER[group].shift() ?? { say: "Noted." }) };
});

const textsOf = (group: string) => ({ firstmate: () => ({ group_document: documentOf(group, "first") }), crewmate: () => documentOf(group, "first") });
const engineOf = (group: GroupId): Engine => {
  const engine = running.get(group);
  if (!engine) throw new Error(`${group} does not run`);
  return engine;
};
type Task = { id: string; title: string; status: string };
const tasksOf = async (group: GroupId): Promise<Task[]> => ((await engineOf(group).ask("inf:tasks:board", [])) as { tasks: Task[] }).tasks;
const programOf = async (group: GroupId): Promise<Task | undefined> => (await tasksOf(group)).find(({ title }) => title === "Look over the handbook");
const inStep = async (): Promise<boolean> => (await Promise.all(groups.map(async (group) => (await reposOf(group)).length === 1))).every(Boolean);
const lives = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const noneLeft = (): boolean => ![...pids].some(lives);

const first = await startEngines(groups, textsOf);
await until("each engine has its group's project", 20, inStep);
think("g-one 4");
await engineOf("g-one").ask("inf:converse", [asked("QuizLab")]);
await until("a card asks for the 9 parts", 60, async () => (await readyCard(engineOf("g-one"), /Start 9 parts/)) !== undefined);
expect("the crewmate was told to ask", (heard.get("g-one") ?? "").includes("Nothing was filed. That makes 9 parts in all"));
expect("nothing was filed", (await programOf("g-one")) === undefined && began.length === 0);
const nine = await readyCard(engineOf("g-one"), /Start 9 parts/);
if (nine) await engineOf("g-one").ask("inf:cards:act", [nine.card.id, nine.action, "chrome"]);
say("the Owner pressed Start 9 parts");
await until("the program runs, its starter waiting: 3 parts are done and the 4th is at work", 120, () => (steps.get("g-one 3")?.length === 0 || began.length > 3) && steps.get("g-one 4")?.length === 2);
expect(`one part worked at a time: ${began.join(", ")}`, began.join() === "g-one 1,g-one 2,g-one 3,g-one 4");
await wait(1000);
expect("no other part began at the one place", began.length === 4);

expect(`the parts' Claude Code is known: ${pids.size}`, pids.size > 0 && !noneLeft());
await first.stop();
running.clear();
await until("Crew has quit, and no Claude Code of a part is left", 10, noneLeft);
// Nobody hears the answer the 4th part waited for: its session asks again once it goes on.
thinking.clear();
const before = began.length;
const second = await startEngines(groups, textsOf);
await until("each engine has its group's project again", 20, inStep);
await until("the program ends after the start", 180, async () => (await programOf("g-one"))?.status === "done");
expect(`only what was not done ran after it: ${began.slice(before).join(", ")}`, began.slice(before).join() === "g-one 5,g-one 6,g-one 7,g-one 8,g-one 9");
await until("the crewmate that started it hears how it ended", 60, () => (heard.get("g-one") ?? "").includes("The program runs.") && STARTER["g-one"].length === 0);

allow(3);
pids.clear();
for (const number of ["1", "2", "3"]) think(`g-two ${number}`);
await engineOf("g-two").ask("inf:converse", [asked("Bakery")]);
await until("8 parts start with no question, as many at once as there are places", 120, () => ["1", "2", "3"].every((number) => steps.get(`g-two ${number}`)?.length === 2) && pids.size === 3);
expect("no card asked", (await cardsOf(engineOf("g-two"))).length === 0);
thinking.get("g-two 1")?.letGo();
await until("what one part spends holds the task that started it, and a card asks", 60, async () => (await readyCard(engineOf("g-two"), /Allow \$50 more/)) !== undefined);
const limit = await readyCard(engineOf("g-two"), /Stop here/);
expect(`with the three choices: ${limit?.card.actions?.map(({ label }) => label).join(", ") ?? "none"}`, limit?.card.actions?.map(({ label }) => label).join() === "Allow $50 more,No limit for this task,Stop here");
await wait(2000);
expect("no other part began", !began.includes("g-two 4"));
if (limit) await engineOf("g-two").ask("inf:cards:act", [limit.card.id, limit.action, "chrome"]);
say("the Owner pressed Stop here");
await until("no Claude Code of a part is left", 30, noneLeft);
await until("the program has ended", 30, async () => ((await programOf("g-two"))?.status ?? "dropped") === "dropped");
expect("nothing of it ran any more", !began.includes("g-two 4"));

await second.stop();
const tried = connectionsTried();
expect(`no connection beyond this Mac was tried${tried.length > 0 ? `: ${JSON.stringify(tried).slice(0, 600)}` : ""}`, tried.length === 0);
await finish();
