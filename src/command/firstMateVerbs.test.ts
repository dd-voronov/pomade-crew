// The first mate's verbs as each of the two commands serves them, and the verbs Crew has not built.

import type { JsonValue } from "pomade-kit/protocol";
import { describe, expect, it } from "vitest";

import type { CrewmateAnswer } from "../tasks/api.ts";
import { answerCrewCommand } from "./crewCli.ts";
import type { Answer } from "./line.ts";
import { answerTaskCommand } from "./taskCli.ts";

const CALLER = { tabId: "tab-1", projectId: "quizlab" };

/** Runs a command line against a backend that gives this answer; with none, one that must not be asked. */
async function run(command: typeof answerCrewCommand, argv: string[], answer?: CrewmateAnswer): Promise<Answer & { calls: [string, JsonValue][] }> {
  const calls: [string, JsonValue][] = [];
  const answered = await command(argv, {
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

describe.each([
  ["pomade-crew", answerCrewCommand],
  ["pomade-crew-task", answerTaskCommand],
])("%s", (name, command) => {
  it.each<[string, string[], string, object]>([
    ["create", ["create", "--title", "a", "--goal", "b", "--blocked-by", "QUIZ-1", "--blocked-by", "QUIZ-2", "--start-policy", "when-ready"], "tasks.create", { title: "a", goal: "b", blocked_by: ["QUIZ-1", "QUIZ-2"], start_policy: "when-ready" }],
    ["create with no waits", ["create", "--title", "a", "--goal", "b", "--blocked-by", "[]"], "tasks.create", { title: "a", goal: "b", blocked_by: [] }],
    ["update", ["update", "QUIZ-1", "--start-now"], "tasks.update", { task: "QUIZ-1", start_now: true }],
    ["link", ["link", "--from", "QUIZ-1", "--to", "QUIZ-2", "--type", "blocks"], "tasks.link", { from: "QUIZ-1", to: "QUIZ-2", type: "blocks" }],
    ["settle", ["settle", "--task-id", "QUIZ-1", "--mode", "discard", "--closing-sentence", "Over."], "tasks.settle", { task_id: "QUIZ-1", mode: "discard", closing_sentence: "Over." }],
  ])("asks the backend with %s", async (_what, argv, method, params) => {
    const made = await run(command, argv, { status: "answered", text: "It is so." });
    expect(made).toMatchObject({ exitCode: 0, stdout: expect.stringContaining("It is so."), calls: [[method, { caller: CALLER, params }]] });
  });

  it("says a refusal with exit 1", async () => {
    expect(await run(command, ["update", "QUIZ-1", "--start-now"], { status: "refused", refusal: "It waits." })).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("It waits.") });
  });

  it("tells each verb's flags without Crew", async () => {
    const { exitCode, stdout } = await run(command, ["settle", "--help"]);
    expect(exitCode).toBe(0);
    expect(stdout).toContain("--closing-sentence");
  });

  it("answers a verb Crew has not built, whatever its flags, without Crew", async () => {
    for (const verb of name === "pomade-crew" ? ["interrupt", "log", "flag-missed"] : ["program", "move", "open-work"]) {
      expect(await run(command, [verb, "--task-id", "QUIZ-1"])).toMatchObject({ exitCode: 1, stdout: expect.stringContaining(`Crew has not built ${name} ${verb}.`) });
    }
  });
});
