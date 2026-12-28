// The scripted day, in the box: what the Owner does from the morning to the next one, and at its end the state of all
// things in words. With a number, Crew is killed with all it started right after that step, and goes on.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

import { answerText, beginAnthropicStream, finishAnthropicStream, writeAnthropicToolUse } from "../../../engine/tests/helpers/anthropicDialect.ts";
import type { BringBackAnswer, KeptWorkAnswer } from "../../../src/engine/workApi.ts";
import type { ScreenTask } from "../../../src/tasks/onScreen.ts";
import { expect, failures, say } from "../parts/report.ts";
import { writeUsedUp } from "../parts/standIn.ts";
import { dayScript, type Work } from "./agents.ts";
import { copiesOf, endOfDay } from "./end.ts";
import { api, ask, bakeryOnGitHub, box, buttonOf, call, cardsIn, close, crash, folderOf, git, github, gitOr, type GroupId, GROUPS, now, pass, pomade, press, start, stop, until, wholeLog } from "./world.ts";
import { BAGS, BREAD, COLOUR, DRAFT, FINDING, GREETING, GUIDE, LIST, LIST_CARD, SCORE, SEEDS, SHELF, SHELF_CARD, SIGN, TIMER, WATER, WORKS } from "./works.ts";

const [killedAfter = "0"] = process.argv.slice(5);
const HOUR = 60;
const LAST = join(box, "last-steps.jsonl");

/** What was asked of the model and answered, for a look at a failure. */
const trace: string[] = [];
const answerOf = dayScript(WORKS, FINDING);
/** Until when the account's allowance is used up, for whoever asks. The first request of the seeds' crewmate uses it up, and is kept open until the Owner has said all of that step. */
let spentUntil = 0;
let mayRunOut = false;
api.answer(async (request, res) => {
  const answer = answerOf(request);
  if (spentUntil === 0 && answer.role.endsWith(SEEDS.title)) {
    while (!mayRunOut) await wait(50);
    spentUntil = now() + 2 * HOUR * 60_000;
  }
  if (now() < spentUntil) {
    trace.push(JSON.stringify({ role: answer.role, refused: "used up" }));
    return writeUsedUp(res, spentUntil);
  }
  trace.push(JSON.stringify({ role: answer.role, last: request.body.messages?.slice(-3), answer: answer.call ?? answer.say }));
  if (!answer.call) return answerText(request, res, answer.say ?? "Done.");
  beginAnthropicStream(res, 42, request.n);
  writeAnthropicToolUse(res, 0, { id: `toolu_day_${request.n}`, name: answer.call.name, args: answer.call.args });
  finishAnthropicStream(res, "tool_use", 9);
});

const tell = async (group: GroupId, text: string): Promise<void> => {
  const answer = await call<{ status: string }>("mates.send", { groupId: group, text });
  if (answer.status !== "done") throw new Error(`the Group Leader was not told: ${JSON.stringify(answer)}`);
};
type Board = { tasks: { id: string; key: string; title: string; status: ScreenTask["status"] }[] };
const taskOf = async (group: GroupId, { title }: Work) => (await ask<Board>(group, "inf:tasks:board")).tasks.find((each) => each.title === title);
const inMain = (project: Parameters<typeof folderOf>[0], path: string): string => gitOr(folderOf(project), "show", `main:${path}`);
const landed = (project: Parameters<typeof folderOf>[0], path: string, text: string) => until(`${path} is on main`, () => inMain(project, path) === text);

type DayStep = [what: string, act: () => Promise<unknown>];
/** A card is up and can be pressed, and nobody is in mid-turn. */
const isUp = (group: GroupId, title: string, button: RegExp) => until(`the card “${title}” is up`, async () => (await buttonOf(group, title, button)) !== undefined && pomade.workingAgents.length === 0);
const closed = (group: GroupId, work: Work, minutes?: number) => until(`“${work.title}” is closed`, async () => (await taskOf(group, work))?.status === "done", minutes);
const NOTE = /Got it|Done/;
const MERGE = /^merge/;
const isBreadMended = (): boolean => gitOr(bakeryOnGitHub, "log", "--all", "--format=%s").includes("Mend the bread page");

const DAY: DayStep[] = [
  ["the Owner asks for a timer, and for a list in the project without git", async () => {
    await tell("g-apps", TIMER.words);
    await tell("g-home", LIST.words);
  }],
  ["both are ready", async () => {
    await isUp("g-apps", TIMER.title, MERGE);
    await isUp("g-home", LIST_CARD, NOTE);
  }],
  ["the Owner merges the timer, reads of the list and asks what is on the read-only shelf", async () => {
    await press("g-apps", TIMER.title, MERGE);
    await press("g-home", LIST_CARD, NOTE);
    await tell("g-apps", SHELF.words);
  }],
  ["both are closed, and the answer is up", async () => {
    await landed("QuizLab", "timer.md", "Tick");
    await closed("g-apps", TIMER);
    await closed("g-home", LIST);
    await isUp("g-apps", SHELF_CARD, NOTE);
  }],

  ["the Owner reads it, and asks for the score and for the bread page on GitHub", async () => {
    await press("g-apps", SHELF_CARD, NOTE);
    // GitHub's check of the pull request fails until its second version is there.
    github.setChecks([{ name: "links", status: "completed", get conclusion() { return isBreadMended() ? "success" as const : "failure" as const; } }]);
    await tell("g-apps", SCORE.words);
    await tell("g-apps", BREAD.words);
  }],
  ["the score is ready, and the bread page's pull request is open", async () => {
    await isUp("g-apps", SCORE.title, MERGE);
    await until("its pull request is open", () => github.pulls().length === 1);
  }],
  ["the Owner has the score reviewed carefully", () => press("g-apps", SCORE.title, /review-carefully/)],
  ["the review found something, it is mended and up again; the bread page's red check is mended too", async () => {
    await isUp("g-apps", SCORE.title, MERGE);
    await until("the second version of the bread page is on GitHub", isBreadMended);
    await isUp("g-apps", "bread page", MERGE);
  }],
  ["the Owner merges both, and asks for a greeting and a guide", async () => {
    await press("g-apps", SCORE.title, MERGE);
    await press("g-apps", "bread page", MERGE);
    await tell("g-apps", GREETING.words);
    await tell("g-apps", GUIDE.words);
  }],
  ["both have landed, and the next two are up", async () => {
    await landed("QuizLab", "score.md", "Start at 0");
    await until("the bread page is merged on GitHub", () => gitOr(bakeryOnGitHub, "show", "main:bread.md") === "Bread, sliced");
    await closed("g-apps", SCORE);
    await closed("g-apps", BREAD);
    await isUp("g-apps", GREETING.title, MERGE);
    await isUp("g-apps", GUIDE.title, MERGE);
  }],

  ["the Owner changes the greeting on main, and merges both", async () => {
    const quiz = folderOf("QuizLab");
    writeFileSync(join(quiz, "greeting.md"), "Good day\n");
    git(quiz, "commit", "--quiet", "-am", "Greet politely");
    await press("g-apps", GREETING.title, MERGE);
    await press("g-apps", GUIDE.title, MERGE);
  }],
  ["the guide has landed without the private file, and the greeting is repaired and up again", async () => {
    await landed("QuizLab", "docs/guide.md", "Press start.");
    await closed("g-apps", GUIDE);
    expect("the private plan is not in main", inMain("QuizLab", "docs/plan.md") === "");
    await isUp("g-apps", GREETING.title, MERGE);
    expect("the greeting is as the Owner left it", inMain("QuizLab", "greeting.md") === "Good day");
  }],
  ["the Owner merges the greeting again", () => press("g-apps", GREETING.title, MERGE)],
  ["it has landed", async () => {
    await landed("QuizLab", "greeting.md", "Good day, Nora");
    await closed("g-apps", GREETING);
  }],

  ["the Owner asks for a draft of the rules, and at home for a plan of the watering", async () => {
    await tell("g-apps", DRAFT.words);
    await tell("g-home", WATER.words);
  }],
  ["the draft is up, and the crewmate that stopped with nothing up is nudged on", async () => {
    await isUp("g-apps", DRAFT.title, MERGE);
    await isUp("g-home", WATER.title, MERGE);
  }],
  ["the Owner discards the draft and merges the watering", async () => {
    await press("g-apps", DRAFT.title, /^discard/);
    await press("g-home", WATER.title, MERGE);
  }],
  ["the draft is kept, and the Owner brings it back", async () => {
    await landed("Garden", "water.md", "Each evening, but Sunday");
    await closed("g-home", WATER);
    let draft: KeptWorkAnswer["kept"][number] | undefined;
    await until("the draft is among the kept work", async () => (draft = (await call<KeptWorkAnswer>("work.kept", { groupId: "g-apps" })).kept.find(({ title }) => title === DRAFT.title)) !== undefined);
    const back = await call<BringBackAnswer>("work.bringBack", { groupId: "g-apps", projectId: draft?.projectId, task: draft?.task });
    expect("the draft is on a branch again", back.status === "done" && gitOr(folderOf("QuizLab"), "show", `${back.branch}:rules.md`) === "One rule");
  }],

  ["the allowance is used up as the Owner asks for the seeds, and a sign in the other group waits for them", async () => {
    await tell("g-home", SEEDS.words);
    await until("the seeds are a task", async () => (await taskOf("g-home", SEEDS)) !== undefined);
    await tell("g-apps", `After ${(await taskOf("g-home", SEEDS))?.key} of Home, ${SIGN.words}`);
    await until("the sign is a task, and only the seeds' crewmate asks", async () => (await taskOf("g-apps", SIGN)) !== undefined && api.openRequests() === 1);
    mayRunOut = true;
    await until("the seeds' crewmate met the limit", () => spentUntil > 0 && pomade.workingAgents.length === 0);
  }],
  ["the allowance is back, and the seeds are up", () => until("the seeds are up", async () => (await buttonOf("g-home", SEEDS.title, MERGE)) !== undefined && pomade.workingAgents.length === 0, 3 * HOUR)],
  ["the Owner merges the seeds", async () => {
    expect("the sign has not started before the seeds have landed", (await buttonOf("g-apps", SIGN.title, MERGE)) === undefined);
    await press("g-home", SEEDS.title, MERGE);
  }],
  ["the seeds have landed and the sign is made; the Owner merges it and asks about the bags", async () => {
    await landed("Garden", "seeds.md", "Beans");
    await isUp("g-apps", SIGN.title, MERGE);
    await press("g-apps", SIGN.title, MERGE);
    await tell("g-home", BAGS.words);
  }],
  ["the question about the colour is up, and the Owner goes to bed", async () => {
    await landed("QuizLab", "sign.md", "Beans here");
    await isUp("g-home", COLOUR, /blue/);
    for (let hour = 0; hour < 10; hour++) {
      await pass(HOUR);
      await until("nobody works", () => pomade.workingAgents.length === 0 && api.openRequests() === 0);
    }
  }],
  ["in the morning the Owner answers it", () => press("g-home", COLOUR, /blue/)],
  ["the bags are up, and the Owner merges them", async () => {
    await isUp("g-home", BAGS.title, MERGE);
    await press("g-home", BAGS.title, MERGE);
  }],
  ["all is landed and closed", async () => {
    await landed("Garden", "bags.md", "Blue");
    for (const work of [SEEDS, BAGS]) await closed("g-home", work);
    for (const work of [SHELF, SIGN]) await closed("g-apps", work);
    await until("no task has a working copy any more", () => GROUPS.every(({ id }) => copiesOf(id).length === 0) && pomade.workingAgents.length === 0);
  }],
];

const at = Number(killedAfter);
let done = 0;
try {
  if (at > DAY.length) throw new Error(`the day has ${DAY.length} steps, and no step ${at}`);
  await start();
  say("both engines run");
  for (const [what, act] of DAY) {
    say(`${++done}. ${what}`);
    await act();
    if (done === at) {
      await crash();
      await start();
      say("   started again");
    }
  }
  const beyond = readFileSync(process.env.CREW_TRIP_NETWORK ?? "", "utf8").split("\n").filter((line) => line !== "" && !/^\{"how":"(listen|program)"/.test(line));
  expect(`no connection beyond this Mac was tried${beyond.map((line) => `\n${line}`).join("")}`, beyond.length === 0);
  const end = await endOfDay();
  writeFileSync(join(box, "end.txt"), end);
  writeFileSync(join(box, "steps.txt"), String(DAY.length));
} catch (error) {
  if (failures.length === 0) failures.push(String(error));
  console.error(error);
  for (const group of ["g-apps", "g-home"] as const) say(`   on the desk of ${group}: ${JSON.stringify(await cardsIn(group).catch(String)).slice(0, 1500)}`);
} finally {
  writeFileSync(LAST, trace.join("\n"));
  writeFileSync(join(box, "backend.log"), wholeLog());
  await stop();
  writeFileSync(join(box, "backend.log"), wholeLog());
  await close();
}
for (const each of failures) say(`FAILED: ${each}`);
process.exit(failures.length === 0 ? 0 : 1);
