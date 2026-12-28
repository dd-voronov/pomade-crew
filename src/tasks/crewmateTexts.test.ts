// What a crewmate is given to read: whose words come first, what each kind of work is told, and Crew's own
// passage held to what Crew has.

import { describe, expect, it } from "vitest";

import manifest from "../../app/manifest.json" with { type: "json" };
import { COMMAND_INVENTORY } from "../process/tools/commands.ts";
import { crewmateBrief, crewmateInstructions, launchPrompt, messageText, MISSING_COMMANDS } from "./crewmateTexts.ts";
import type { TaskRecord } from "./record.ts";

type Constraint = NonNullable<TaskRecord["intent"]["constraints"]>[number];

const worktree = { folder: "/Users/me/ws/quizlab/.pomade/worktrees/quizlab/crew-timer-1a2b", branch: "crew/timer-1a2b" };
const places = { project: "/Users/me/ws/quizlab", projectName: "QuizLab", worktree };
const task = (constraints?: Constraint[]) => ({
  key: "QUIZ-1",
  title: "Add a timer",
  intent: { goal: "A question closes after 30 seconds.", userWords: "Kids answer too slowly.\nGive them a clock!", ...(constraints ? { constraints } : {}) },
  rigor: "standard" as const,
  delivery: "local-only" as const,
  createdAt: Date.UTC(2026, 0, 5, 10),
});

describe("the brief", () => {
  it("opens with the user's exact words and ends with Crew's passage", () => {
    const brief = crewmateBrief(task(), places);
    const words = brief.indexOf("Kids answer too slowly.");
    expect(words).toBeGreaterThan(-1);
    expect(brief).toContain("Give them a clock!");
    expect(words).toBeLessThan(brief.indexOf("A question closes after 30 seconds."));
    const passage = brief.slice(brief.indexOf("How this task runs in Crew."));
    for (const place of [places.project, ...Object.values(worktree)]) expect(passage).toContain(place);
    expect(passage).toContain("`private/`");
    expect(passage).toContain("hand the text back in your report");
  });

  it("says that showing the card opens the pull request, where the work is delivered through one", () => {
    const passage = (delivery: TaskRecord["delivery"]): string => {
      const brief = crewmateBrief({ ...task(), delivery }, places);
      return brief.slice(brief.indexOf("How this task runs in Crew."));
    };
    const pull = passage("direct-pr");
    expect(pull).toContain("Never push, open a pull request or merge: Crew does that itself.");
    expect(pull).toContain("Showing the card is all of the delivery");
    expect(pull).toContain("Do not wait for the pull request's checks before the card.");
    expect(pull).not.toContain("puts that version on main");
    expect(passage("local-only")).not.toContain("pull request's");
  });

  it("lets the crewmate of a Group Leader leave the merge card out under an approved direction, and no other", () => {
    const line = "When a standing direction the captain approved lets this very change merge without asking";
    const startedBy = { tabId: "tab-1", mateOf: "g-quiz" };
    expect(crewmateBrief({ ...task(), startedBy }, places)).toContain(line);
    expect(crewmateBrief({ ...task(), startedBy: { tabId: "tab-1" } }, places)).not.toContain(line);
    expect(crewmateBrief({ ...task([{ kind: "read-only" }]), startedBy }, places)).not.toContain(line);
  });

  it("says the crewmate commits on its branch, and Crew does the rest", () => {
    expect(crewmateBrief(task(), places)).toContain("Commit your work on your branch. Never push, open a pull request or merge: Crew does that itself.");
    // Work that changes nothing commits nothing.
    const answer = crewmateBrief(task([{ kind: "read-only" }]), places);
    expect(answer).not.toContain("Commit your work");
    expect(answer).toContain("Never push, open a pull request or merge");
  });

  it("names every command the ported texts have and Crew does not install, and no other", () => {
    const installed = manifest.commands.map(({ name }) => name);
    const missing = COMMAND_INVENTORY.map(({ name }) => name).filter((name) => !installed.includes(name));
    expect([...MISSING_COMMANDS]).toEqual(missing);
    const line = crewmateBrief(task(), places)
      .split("\n")
      .find((each) => each.includes("are not installed"));
    expect(missing.length > 0).toBe(line !== undefined);
    for (const name of missing) expect(line).toContain(`\`${name}\``);
    for (const name of installed) expect(line ?? "").not.toContain(`\`${name}\``);
    expect(line).toContain("say in your report what that leaves open");
  });

  it("names the ticket when there is one", () => {
    expect(crewmateBrief({ ...task(), ticket: "T-7" }, places)).toContain("serves the ticket T-7.");
    expect(crewmateBrief(task(), places)).not.toContain("serves the ticket");
  });

  it("names the group's document when there is one", () => {
    const document = "/Users/me/ws/Apps/pomade-crew/groups/g-quiz/GROUP.md";
    expect(crewmateBrief(task(), { ...places, group: { document } })).toContain(`What this project's group shares is in ${document}. Read it before you start`);
    expect(crewmateBrief(task(), places)).not.toContain("group shares");
  });
});

describe("the brief of a task that works in the project's folder itself", () => {
  const inFolder = { project: places.project, projectName: places.projectName };
  const briefOf = (constraints?: Constraint[]): string => crewmateBrief({ ...task(constraints), inFolder: true }, inFolder);

  it("says where the work is and how it ends, and names no worktree, branch of its own or merge card to show", () => {
    const brief = briefOf();
    expect(brief).toContain("You work in the project's folder itself, /Users/me/ws/quizlab: there is no worktree and no branch.");
    expect(brief).toContain("The captain's Done on that note ends this session and closes the task.");
    for (const word of ["Your worktree", "Commit your work on your branch", "show its merge card", "undefined"]) expect(brief).not.toContain(word);
    expect(crewmateInstructions({ ...task(), inFolder: true })).not.toContain("undefined");
  });

  it("has an answer change nothing there", () => {
    const brief = briefOf([{ kind: "read-only" }]);
    expect(brief).toContain("change, add and delete nothing");
    expect(brief).not.toContain("laboratory");
  });
});

it("carries none of Infinitary's names in what a crewmate reads", () => {
  for (const text of [crewmateInstructions(task(), "main"), crewmateBrief(task(), places)]) {
    expect(text.replace(/https?:\/\/\S+/g, "")).not.toMatch(/infinitary/i);
    expect(text).not.toContain("undefined");
  }
});

it("starts a crewmate with one short line that names its files", () => {
  const prompt = launchPrompt({ key: "QUIZ-1", title: "x".repeat(200) }, { instructions: "/a/crewmate.md", brief: "/a/brief.md" });
  expect(prompt).toContain("/a/crewmate.md");
  expect(prompt).toContain("/a/brief.md");
  expect(prompt).not.toContain("\n");
  expect(prompt.length).toBeLessThan(1000);
});

it("opens a message with whose it is, so a text never starts as an agent's command", () => {
  expect(messageText({ key: "QUIZ-1" }, "  /clear the board \n")).toBe("This is the first mate's message on your task QUIZ-1. Crew sends it to you.\n\n/clear the board");
});
