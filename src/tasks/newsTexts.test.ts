import { AGENT_PROMPT_MAX } from "pomade-kit/protocol";
import { expect, it } from "vitest";

import type { Declared } from "./api.ts";
import { type ReportNews, reportNewsText } from "./newsTexts.ts";
import { NOW, taskRecord } from "./record.fixture.ts";

const FILE = "/ws/tasks/project-quizlab/QUIZ-1-0a1b2c3d/report-1.md";
const news = (text: string, declared: Declared = {}, over: Partial<ReportNews> = {}): string =>
  reportNewsText({ task: taskRecord(), report: { at: NOW, kind: "report", text, file: "report-1.md", declared }, file: FILE, filed: [], unstarted: [], held: [], card: false, midTurn: false, ...over });

it("cuts a report too long for one text, and names the file that has it whole", () => {
  const text = news("The timer works. ".repeat(2000));
  expect(text.length).toBeLessThanOrEqual(AGENT_PROMPT_MAX);
  expect(text).toMatch(/\[truncated \d+ more characters; full text: \/ws\/tasks\/project-quizlab\/QUIZ-1-0a1b2c3d\/report-1\.md\]/);
});

it.each<[string, Declared]>([
  ["a long ask", { needsFirstmate: "Merge it. ".repeat(3000) }],
  ["a long result", { result: { rows: "x".repeat(30_000) } }],
  ["a long stop", { stop: { why: "a ".repeat(9000), until: "b ".repeat(9000), owner: "captain" }, needsFirstmate: "c ".repeat(9000) }],
])("fits one text with %s too, and names the file", (_what, declared) => {
  const text = news("The timer works. ".repeat(2000), declared);
  expect(text.length).toBeLessThanOrEqual(AGENT_PROMPT_MAX);
  expect(text).toContain(FILE);
  expect(text).toContain("This is Crew's news of task QUIZ-1.");
});

it("says what the crewmate waits for", () => {
  expect(news("The timer works.", { waitingOnCaptain: { reason: "choose the sound" } })).toContain("It waits on the captain to choose the sound, and no card of its is on their screen.");
  expect(news("The timer works.", { waitingOnCaptain: { reason: "choose the sound" } }, { card: true })).not.toContain("choose the sound");
  expect(news("The timer works.", {}, { unstarted: [{ key: "QUIZ-2", title: "Play a sound" }] })).toContain('It waits on QUIZ-2 "Play a sound" (not started)');
  const stopped = news("The timer works.", { stop: { why: "The guide says to ask.", until: "The Owner says yes.", owner: "captain" } });
  expect(stopped).toContain('(`pomade-crew send QUIZ-1 "..."`). Why: The guide says to ask. What starts it again: The Owner says yes. Who ends the wait: captain.');
});

it("tells of work that waits on the task in Crew's command, not in tools it lacks", () => {
  const text = news("The timer works.", {}, { held: [{ key: "QUIZ-3", title: "Play a sound" }] });
  expect(text).toContain('Started work waits on this task through your link: QUIZ-3 "Play a sound".');
  expect(text).toContain("In Crew `steer_crewmate` is `pomade-crew send`, `settle_task` is `pomade-crew settle` and `link_tasks` is `pomade-crew link`.");
});

it("gives the ratings of a finished change, and names those that were left out", () => {
  const text = news("The timer works.", { finished: true, risk: { undo: { level: "low", why: "One revert." }, evidence: { level: "medium", why: "One test." } } });
  expect(text).toContain("It rated its change: Undo low (One revert.); Evidence medium (One test.); not given: Blast radius, Behavior, Sensitivity, Novelty, Dependencies.");
});
