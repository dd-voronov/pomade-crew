// `pomade-crew project`: what each word asks the backend for, and what is wrong before it is asked.

import type { JsonValue } from "pomade-kit/protocol";
import { describe, expect, it } from "vitest";

import type { CrewmateAnswer } from "../tasks/api.ts";
import { answerCrewCommand } from "./crewCli.ts";

const CALLER = { tabId: "tab-mate", projectId: "__workspace__" };
const SNACKS = ["--name", "Snacks", "--folder", "Projects/snacks", "--why", "A shop."];
const ASKED = { name: "Snacks", folder: "Projects/snacks", why: "A shop." };

async function run(argv: string[], answer: CrewmateAnswer = { status: "answered", text: "It is on a card." }) {
  const calls: [string, JsonValue][] = [];
  const connect = () =>
    Promise.resolve((method: string, params: JsonValue) => {
      calls.push([method, params]);
      return Promise.resolve(answer as JsonValue);
    });
  return { ...(await answerCrewCommand(["project", ...argv], { caller: CALLER, cwd: "/", version: "0.0.0", connect })), calls };
}

describe("project", () => {
  it.each<[string[], object]>([
    [["create", ...SNACKS], { ...ASKED, kind: "new", git: true }],
    [["create", ...SNACKS, "--no-git"], { ...ASKED, kind: "new", git: false }],
    [["add", ...SNACKS], { ...ASKED, kind: "existing", git: false }],
    [["add", ...SNACKS, "--git"], { ...ASKED, kind: "existing", git: true }],
  ])("%j prepares a project", async (argv, params) => {
    expect(await run(argv)).toMatchObject({ exitCode: 0, stdout: expect.stringContaining("It is on a card."), calls: [["projects.prepare", { caller: CALLER, params }]] });
  });

  it.each<[string[], string]>([
    [SNACKS, "project takes create or add"],
    [["remove", ...SNACKS], "project takes create or add"],
    [["create", ...SNACKS, "--git"], "project create does not take --git"],
    [["add", ...SNACKS, "--no-git"], "project add does not take --no-git"],
    [["create", ...SNACKS.slice(0, 4)], "project create needs --why"],
  ])("%j is wrong", async (argv, words) => {
    expect(await run(argv)).toMatchObject({ exitCode: 2, stdout: expect.stringContaining(words), calls: [] });
  });

  it("says a refusal with exit 1", async () => {
    expect(await run(["create", ...SNACKS], { status: "refused", refusal: "Nothing was prepared." })).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("Nothing was prepared.") });
  });
});
