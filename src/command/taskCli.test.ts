import type { JsonValue } from "pomade-kit/protocol";
import { expect, it } from "vitest";

import type { CrewmateAnswer } from "../tasks/api.ts";
import type { Answer } from "./line.ts";
import { answerTaskCommand } from "./taskCli.ts";

const CALLER = { tabId: "tab-2", projectId: "quizlab" };

/** Runs a command line against a backend that gives this answer; with none, one that must not be asked. */
async function run(argv: string[], answer?: CrewmateAnswer): Promise<Answer & { calls: [string, JsonValue][] }> {
  const calls: [string, JsonValue][] = [];
  const answered = await answerTaskCommand(argv, {
    caller: CALLER,
    cwd: "/",
    version: "0.0.0",
    connect: () => {
      if (!answer) throw new Error("asked the backend");
      return Promise.resolve((method, params) => {
        calls.push([method, params]);
        return Promise.resolve(answer);
      });
    },
  });
  return { ...answered, calls };
}
const says = (text: string): CrewmateAnswer => ({ status: "answered", text });

it("lists its verbs when it is given none, without Crew", async () => {
  const { exitCode, stdout } = await run([]);
  expect(exitCode).toBe(0);
  expect(stdout).toContain("commands[4]: report,progress,followup,tasks");
});

it("answers a verb Crew does not have, without Crew", async () => {
  expect(await run(["program", "--script", "x"])).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("Crew has not built pomade-crew-task program.") });
});

it.each<[string, string[], string, object]>([
  ["a report", ["report", "It works.", "--finished"], "tasks.report", { text: "It works.", finished: true }],
  ["a report's objects by their fields", ["report", "It works.", "--check-back-minutes", "5", "--check-back-waiting-for", "the build"], "tasks.report", { text: "It works.", check_back: { minutes: 5, waiting_for: "the build" } }],
  ["progress", ["progress", "On it."], "tasks.progress", { text: "On it." }],
  ["a follow-up", ["followup", "--title", "a", "--goal", "b", "--why", "c", "--blocks-me"], "tasks.followup", { title: "a", goal: "b", why: "c", blocks_me: true }],
  ["a read", ["tasks", "--key", "QUIZ-1"], "tasks.query", { key: "QUIZ-1" }],
])("asks the backend with %s", async (_what, argv, method, params) => {
  expect((await run(argv, says("ok"))).calls).toEqual([[method, { caller: CALLER, params }]]);
});

it("says a refusal with exit 1, and a call of another shape with exit 2", async () => {
  expect(await run(["report", "It works."], { status: "refused", refusal: "Report refused: no." })).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("Report refused: no.") });
  expect(await run(["report", "It works."], { status: "invalid", message: "report refused: text is missing" })).toMatchObject({ exitCode: 2 });
  const unknown = await run(["report", "It works.", "--validation", "{}"]);
  expect(unknown.exitCode).toBe(2);
});

it("prints what a read answers as fields, with the next command", async () => {
  const list = await run(["tasks"], says('1 of 3 matching tasks:\n[\n{"key":"QUIZ-1","status":"active","title":"Add a timer"}\n]'));
  expect(list.stdout).toContain("shown: 1\ntotal: 3\ntasks[1]{key,status,title}:\n  QUIZ-1,active,Add a timer");
  expect(list.stdout).toContain("Run `pomade-crew-task tasks --key <KEY>` for a task's overview");
  expect((await run(["tasks"], says("No tasks match."))).stdout).toContain(`tasks: "0 matching tasks"`);
  expect((await run(["progress", "On it."], says("Noted on your task's timeline."))).stdout).toBe("noted: true\n");
});
