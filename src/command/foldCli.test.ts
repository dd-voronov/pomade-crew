import { describe, expect, it } from "vitest";

import { afterFold, HOOK_TEXT_MAX } from "../mates/foldTexts.ts";
import { FIRSTMATE_SUMMARY_INSTRUCTIONS } from "../process/ported/core/prompts/firstmateSummary.ts";
import { answerFold } from "./foldCli.ts";
import { type Call, Unreachable } from "./line.ts";

const caller = { tabId: "tab-1", projectId: "__workspace__" };
const input = () => Promise.resolve('{"session_id":"m-1","compact_summary":"<analysis>Hm.</analysis>\\n<summary>\\nAll of it.\\n</summary>"}');

describe("pomade-crew-fold", () => {
  it("prints what Crew answers, and hands over the summary once it is written", async () => {
    const asked: unknown[] = [];
    const connect = () => Promise.resolve<Call>((method, params) => Promise.resolve({ text: `${asked.push([method, params])}` }));
    expect(await answerFold(["after"], { caller, connect }, input)).toEqual({ exitCode: 0, stdout: "1" });
    await answerFold(["done"], { caller, connect }, input);
    expect(asked).toEqual([
      ["mates.fold", { caller, moment: "after" }],
      ["mates.fold", { caller, moment: "done", summary: "All of it." }],
    ]);
  });

  it("never fails, and gives the instructions also when Crew cannot be asked", async () => {
    const connect = () => Promise.reject(new Unreachable("Pomade is not open"));
    expect(await answerFold(["before"], { caller, connect }, input)).toEqual({ exitCode: 0, stdout: FIRSTMATE_SUMMARY_INSTRUCTIONS });
    expect(await answerFold(["after"], { caller, connect }, input)).toEqual({ exitCode: 0, stdout: "" });
    expect(await answerFold(["done"], { caller, connect }, () => Promise.resolve("no json"))).toEqual({ exitCode: 0, stdout: "" });
    expect(await answerFold(["before"], { caller: undefined, connect }, input)).toEqual({ exitCode: 0, stdout: "" });
  });
});

describe("the texts of a fold", () => {
  it("are no longer than an agent gives its model of a hook", () => {
    expect(FIRSTMATE_SUMMARY_INSTRUCTIONS.length).toBeLessThan(HOOK_TEXT_MAX);
    const of = (text: string) => afterFold({ group: "Study", instructions: "/state/first-mate.md", document: { file: "/ws/GROUP.md", text } });
    expect(of("Prices are whole cents.")).toContain("Prices are whole cents.");
    const long = of("x".repeat(HOOK_TEXT_MAX));
    expect(long.length).toBeLessThan(HOOK_TEXT_MAX);
    expect(long).toMatch(/too long to stand here\. Read it whole now.*: \/ws\/GROUP\.md$/);
  });
});
