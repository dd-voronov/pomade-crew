// The scripted day, in the box: what the Owner does from the morning to the next one, and at its end the state of all
// things in words. With a number, Crew is killed with all it started right after that step, and goes on.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { answerText, beginAnthropicStream, finishAnthropicStream, writeAnthropicError, writeAnthropicToolUse } from "../../../engine/tests/helpers/anthropicDialect.ts";
import { spentPlanRefusal } from "../../../engine/tests/e2e/mockProvider.ts";
import type { BringBackAnswer, KeptWorkAnswer } from "../../../src/engine/workApi.ts";
import type { ScreenTask } from "../../../src/tasks/onScreen.ts";
import { expect, failures, say } from "../parts/report.ts";
import { dayScript, type Work } from "./agents.ts";
import { endOfDay } from "./end.ts";
import { bakeryOnGitHub, api, ask, box, buttonOf, call, cardsIn, close, crash, folderOf, git, github, gitOr, type GroupId, now, pass, press, pomade, start, stop, until, wholeLog } from "./world.ts";
import { BAGS, BREAD, COLOUR, DRAFT, FINDING, GREETING, GUIDE, LIST, LIST_CARD, SCORE, SEEDS, SHELF, SHELF_CARD, SIGN, TIMER, WATER, WORKS } from "./works.ts";

const [killedAfter = "0"] = process.argv.slice(5);
const LAST = join(box, "last-steps.jsonl");

/** What was asked of the model and answered, for a look at a failure. */
const trace: string[] = [];
const answerOf = dayScript(WORKS, FINDING);
/** Until when the allowance is used up; the one crewmate that meets it is that of the seeds. */
let spentUntil = 0;
api.answer((request, res) => {
  const answer = answerOf(request);
  if (now() < spentUntil && answer.role.startsWith("crewmate")) {
    const { status, error, headers } = spentPlanRefusal(spentUntil);
    trace.push(JSON.stringify({ role: answer.role, refused: "used up" }));
    return writeAnthropicError(res, status, error, headers);
  }
  trace.push(JSON.stringify({ role: answer.role, last: request.body.messages?.slice(-3), answer: answer.call ?? answer.say }));
  if (!answer.call) return answerText(request, res, answer.say ?? "Done.");
  beginAnthropicStream(res, 42, request.n);
  writeAnthropicToolUse(res, 0, { id: `toolu_day_${request.n}`, name: answer.call.name, args: answer.call.args });
  finishAnthropicStream(res, "tool_use", 9);
});

const tell = async (group: GroupId, text: string): Promise<void> => {
  const answer = await call<{ status: string }>("mates.send", { groupId: group, text });
  if (answer.status !== "done") throw new Error(`the first mate was not told: ${JSON.stringify(answer)}`);
};
type Board = { tasks: { id: string; key: string; title: string; status: ScreenTask["status"] }[] };
const taskOf = async (group: GroupId, { title }: Work) => (await ask<Board>(group, "inf:tasks:board")).tasks.find((each) => each.title === title);
const statusOf = async (group: GroupId, work: Work) => (await ask<{ task?: { status: string } } | null>(group, "inf:tasks:detail", (await taskOf(group, work))?.id ?? ""))?.task?.status;
const inMain = (project: Parameters<typeof folderOf>[0], path: string): string => gitOr(folderOf(project), "show", `main:${path}`);
const landed = (project: Parameters<typeof folderOf>[0], path: string, text: string) => until(`${path} is on main`, () => inMain(project, path) === text);

type DayStep = [what: string, act: () => Promise<unknown>];
/** A card is up and can be pressed, and nobody is in mid-turn. */
const isUp = (group: GroupId, title: string, button: RegExp) => until(`the card “${title}” is up`, async () => (await buttonOf(group, title, button)) !== undefined && pomade.workingAgents.length === 0);
const closed = (group: GroupId, work: Work, minutes?: number) => until(`“${work.title}” is closed`, async () => (await taskOf(group, work))?.status === "done", minutes);
const NOTE = /Got it|Done/;
const MERGE = /^merge/;
const HOUR = 60;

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
    // GitHub's checks of every pull request fail at first.
    github.setChecks([{ name: "links", status: "completed", conclusion: "failure" }]);
    await tell("g-apps", SCORE.words);
    await tell("g-apps", BREAD.words);
  }],
  ["the score is ready, and the bread page's pull request is open", async () => {
    await isUp("g-apps", SCORE.title, MERGE);
    await until("its pull request is open", () => github.pulls().length === 1);
  }],
  ["the Owner has the score reviewed carefully", () => press("g-apps", SCORE.title, /review-carefully/)],
  ["the review found something, it is mended, and the merge card is up again", async () => {
    await until("the mended score is reviewed", async () => (await buttonOf("g-apps", SCORE.title, MERGE)) !== undefined && pomade.workingAgents.length === 0);
  }],
];

const at = Number(killedAfter);
let done = 0;
try {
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
  const end = await endOfDay();
  writeFileSync(join(box, "end.txt"), end);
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
