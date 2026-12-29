import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { EngineGivenPiece } from "../../engine/contract.ts";
import { givenPaths, givenText } from "../../engine/givenText.ts";
import { groupDocuments } from "../groupDocuments.ts";
import { groupTexts } from "./groupTexts.ts";
import { crewInstructions, FOR_SPECIALIST, SPECIALISTS_OWN } from "./instructions.ts";
import { specialistLock } from "./specialistLock.ts";
import { SPECIALISTS_FOLDER, specialistFacts, specialists } from "./specialists.ts";

let workspace = "";
let said: string[] = [];
beforeEach(() => {
  workspace = realpathSync(mkdtempSync(join(tmpdir(), "crew-specialists-")));
  said = [];
});
afterEach(() => rmSync(workspace, { recursive: true, force: true }));

const say = (words: string): void => void said.push(words);
const at = (way: string): string => join(workspace, SPECIALISTS_FOLDER, way);
const write = (path: string, text: string | Buffer): void => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};
const FACTS = { format: 1, for: "questions about QuizLab's taxes" };
const whole = (name: string, facts: object = {}): void => {
  write(at(`${name}/CLAUDE.md`), "Cite the law.\n@law.md");
  write(at(`${name}/law.md`), "The law of 1992.");
  write(at(`${name}/specialist.json`), JSON.stringify({ ...FACTS, ...facts }));
};
const instructions = () => crewInstructions({ workspace, agentFolder: join(workspace, "Agents/Crew-agent"), say });
const lock = () => specialistLock({ workspace, state: join(workspace, "state"), closed: () => [] });
const made = () => specialists({ workspace, instructions: instructions(), say, today: () => new Date(2026, 11, 28) });
const texts = () => groupTexts({ workspace, documents: groupDocuments(workspace), groupId: "g-quiz", name: () => "Quiz", others: () => [], specialists: made().listOf("g-quiz"), say });

it("without the folder there are none, nothing is made and nobody is told", () => {
  expect(made().all()).toEqual({ specialists: [], faults: [] });
  expect(texts().firstmate()["specialists"]).toBeUndefined();
  expect(said).toEqual([]);
  expect(() => readFileSync(join(workspace, "Agents"))).toThrow("ENOENT");
});

it("names what is wrong with a folder and keeps the others", () => {
  whole("tax-advisor", { tools: ["web", "github"], model: "medium", where: "folder", folder: "private/tax", card: "The law it rests on." });
  mkdirSync(at("empty"), { recursive: true });
  write(at("no-words/specialist.json"), JSON.stringify(FACTS));
  whole("broken");
  write(at("broken/specialist.json"), "{ half");
  whole("misspelt", { tool: ["web"] });
  whole("bad name");
  write(at("a-file.md"), "no folder");
  const group = made().ofGroup("g-quiz", lock());
  expect(group.list()).toEqual([{ name: "tax-advisor", for: FACTS.for, tools: ["web", "github"], model: "medium", where: "folder", folder: "private/tax", card: "The law it rests on." }]);
  expect(group.fault("empty")).toContain("specialist.json is missing");
  expect(group.fault("no-words")).toContain("CLAUDE.md is missing or empty");
  expect(group.fault("broken")).toContain("is no JSON");
  expect(group.fault("misspelt")).toContain('a field "tool"');
  expect(group.fault("tax-advisor")).toBeUndefined();
  expect(group.fault("nobody")).toBeUndefined();
  const before = said.length;
  expect(said.filter((words) => words.includes("cannot be started"))).toHaveLength(5);
  group.list();
  expect(said).toHaveLength(before);
  expect(givenText(texts().firstmate()["specialists"])).toContain(`tax-advisor: ${FACTS.for}. A crewmate does`);
});

it("holds each field to what it may say", () => {
  const fault = (facts: object): string => {
    const read = specialistFacts("x", JSON.stringify({ ...FACTS, ...facts }));
    return "fault" in read ? read.fault : "";
  };
  expect(fault({})).toBe("");
  for (const facts of [{ format: 2 }, { for: "" }, { for: "two\nlines" }, { groups: "g" }, { projects: [1] }, { tools: ["mail"] }, { model: "best" }, { where: "anywhere" }, { folder: "../out" }, { folder: "/etc" }, { folder: ".git" }, { folder: "a//b" }, { card: 3 }])
    expect(fault(facts), JSON.stringify(facts)).toContain(`"${Object.keys(facts)[0]}"`);
  expect(specialistFacts("x", "[]")).toHaveProperty("fault");
});

it("is for the groups and projects it names", () => {
  whole("lawyer", { groups: ["g-quiz"], projects: ["Projects/quiz"] });
  mkdirSync(join(workspace, "Projects/quiz"), { recursive: true });
  const names = (group: string, project?: string) => made().ofGroup(group, lock()).list(project).map(({ name }) => name);
  expect(names("g-quiz", join(workspace, "Projects/quiz"))).toEqual(["lawyer"]);
  expect(names("g-quiz")).toEqual(["lawyer"]);
  expect(names("g-quiz", join(workspace, "Projects/shop"))).toEqual([]);
  expect(names("g-shop")).toEqual([]);
  expect(() => made().ofGroup("g-shop", lock()).brief("lawyer", null)).toThrow("not for this group");
});

it("reads its own words, what they import, its notes and its skills", () => {
  whole("lawyer");
  write(at("lawyer/skills/contracts/SKILL.md"), "# Contracts");
  write(at("lawyer/skills/contracts/forms/a.md"), "Form A");
  write(join(workspace, "Skills/vat/SKILL.md"), "# VAT");
  symlinkSync(join(workspace, "Skills/vat"), at("lawyer/skills/vat"));
  write(at("lawyer/skills/picture/SKILL.md"), "# P");
  write(at("lawyer/skills/picture/p.png"), Buffer.from([0x89, 0, 1]));
  write(at("lawyer/skills/leak/SKILL.md"), "# L");
  symlinkSync(join(workspace, "Skills"), at("lawyer/skills/leak/out"));
  mkdirSync(at("lawyer/skills/none"), { recursive: true });
  const { instructions: pieces, skills } = made().ofGroup("g", lock()).brief("lawyer", null);
  expect(givenText(pieces)).toBe(`${SPECIALISTS_OWN}\n\nContents of ${at("lawyer/CLAUDE.md")}:\n\nCite the law.\n@law.md\n\nContents of ${at("lawyer/law.md")}:\n\nThe law of 1992.`);
  const packed = (text: string | Buffer): string => Buffer.from(text).toString("base64");
  expect(skills).toEqual([
    { name: "contracts", files: { "SKILL.md": packed("# Contracts"), "forms/a.md": packed("Form A") } },
    { name: "picture", files: { "SKILL.md": packed("# P"), "p.png": packed(Buffer.from([0x89, 0, 1])) } },
    { name: "vat", files: { "SKILL.md": packed("# VAT") } },
  ]);
  expect(said.filter((words) => words.includes("is left out"))).toHaveLength(2);
  // What a note says is no import of a file.
  write(at("lawyer/notes.md"), "Nora sells quizzes. @law.md\n");
  expect(givenText(made().ofGroup("g", lock()).brief("lawyer", null).instructions)).toMatch(/Your notes from earlier tasks[^]*Nora sells quizzes\. @law\.md$/);
});

it("keeps an accepted note once, with its day and its task", () => {
  whole("lawyer");
  const group = made().ofGroup("g", lock());
  const note = { task: "QZ-4", title: "Read the\ncontract", text: "Nora signs for QuizLab.\n" };
  group.saveNote("lawyer", note);
  group.saveNote("lawyer", note);
  group.saveNote("lawyer", { task: "QZ-5", title: "Read it again", text: "The term is a year." });
  expect(readFileSync(at("lawyer/notes.md"), "utf8")).toBe("# Notes\n\n## Read the contract (QZ-4)\n\n2026-12-28. Nora signs for QuizLab.\n\n## Read it again (QZ-5)\n\n2026-12-28. The term is a year.\n");
  expect(() => group.saveNote("../x", note)).toThrow();
});

describe("in a project", () => {
  const project = (): string => join(workspace, "Projects/quiz");
  const brief = (folder: string | null, general = true): EngineGivenPiece[] =>
    specialists({ workspace, instructions: crewInstructions({ workspace, agentFolder: join(workspace, "Agents/Crew-agent"), general: () => general, say }), say }).ofGroup("g", lock()).brief("lawyer", folder).instructions;
  const filesOf = (pieces: EngineGivenPiece[]): string[] => givenPaths(pieces).map((path) => relative(workspace, path));
  const keptOut = (pieces: EngineGivenPiece[]): string[] => pieces.flatMap(({ from }) => (from.kind === "frame" ? (from.keptOut ?? []) : [])).map(({ path }) => relative(workspace, path));
  const OWN = ["CLAUDE.md", "law.md", "notes.md"].map((name) => `${SPECIALISTS_FOLDER}/lawyer/${name}`);
  beforeEach(() => {
    whole("lawyer");
    write(at("lawyer/notes.md"), "Nora signs.");
    write(join(workspace, "Agents/Crew-agent/CLAUDE.md"), "the crew");
    write(join(workspace, "CLAUDE.md"), "the workspace");
    write(join(workspace, "Projects/CLAUDE.md"), "on the way");
    write(join(project(), "CLAUDE.md"), "build with npm");
  });

  it("reads what a crewmate reads, and its own words and notes last", () => {
    const pieces = brief(project());
    expect(filesOf(pieces)).toEqual(["Agents/Crew-agent/CLAUDE.md", "CLAUDE.md", "Projects/CLAUDE.md", "Projects/quiz/CLAUDE.md", ...OWN]);
    const text = givenText(pieces);
    const crewmates = givenText(instructions().forFolder(project(), "crewmate")) ?? "";
    expect(text.startsWith(`${FOR_SPECIALIST}\n\n${crewmates}\n\n${SPECIALISTS_OWN}\n\nContents of ${at("lawyer/CLAUDE.md")}:`)).toBe(true);
    expect(text.endsWith("Nora signs.")).toBe(true);
  });

  it("reads the project's file for specialists in place of its CLAUDE.md, a working copy's too", () => {
    write(join(project(), ".crew/roles/crewmate.md"), "for crewmates");
    write(join(project(), ".crew/roles/specialist.md"), "papers lie in private/\n@docs/papers.md");
    write(join(project(), "docs/papers.md"), "one page each");
    const files = ["Agents/Crew-agent/CLAUDE.md", "CLAUDE.md", "Projects/CLAUDE.md", "Projects/quiz/.crew/roles/specialist.md", "Projects/quiz/docs/papers.md", ...OWN];
    expect(filesOf(brief(project()))).toEqual(files);
    const copy = join(workspace, "Apps/copies/quiz");
    write(join(copy, ".git"), `gitdir: ${join(project(), ".git/worktrees/quiz")}\n`);
    write(join(copy, ".crew/roles/specialist.md"), "a branch's");
    write(join(copy, "CLAUDE.md"), "the branch's");
    expect(filesOf(brief(copy))).toEqual(files);
  });

  it("reads the project's CLAUDE.md where the file for specialists is empty, and says so once", () => {
    write(join(project(), ".crew/roles/specialist.md"), " \n");
    expect(filesOf(brief(project()))).toContain("Projects/quiz/CLAUDE.md");
    const all = made();
    all.ofGroup("g", lock()).brief("lawyer", project());
    said = [];
    all.ofGroup("g", lock()).brief("lawyer", project());
    expect(said).toEqual([]);
    made().ofGroup("g", lock()).brief("lawyer", project());
    expect(said.filter((words) => words.includes("specialist.md is empty"))).toHaveLength(1);
  });

  it("without a project reads the crew's, the workspace's and its own", () => {
    expect(filesOf(brief(null))).toEqual(["Agents/Crew-agent/CLAUDE.md", "CLAUDE.md", ...OWN]);
  });

  it("with the general instructions off reads none of the workspace's, and names what is kept out", () => {
    const pieces = brief(project(), false);
    expect(filesOf(pieces)).toEqual(["Agents/Crew-agent/CLAUDE.md", "Projects/quiz/CLAUDE.md", ...OWN]);
    expect(keptOut(pieces)).toEqual(["CLAUDE.md", "Projects/CLAUDE.md"]);
    rmSync(join(workspace, "Agents/Crew-agent"), { recursive: true });
    const alone = brief(null, false);
    expect(filesOf(alone)).toEqual(OWN);
    expect(keptOut(alone)).toEqual(["CLAUDE.md"]);
    expect(givenText(alone).startsWith(SPECIALISTS_OWN)).toBe(true);
  });

  it("reads what its own file imports once, among its own, whatever the switch says", () => {
    write(at("lawyer/CLAUDE.md"), "Cite the law.\n@../../../CLAUDE.md");
    const [own = "", , notes = ""] = OWN;
    expect(filesOf(brief(null))).toEqual(["Agents/Crew-agent/CLAUDE.md", own, "CLAUDE.md", notes]);
    const off = brief(null, false);
    expect(filesOf(off)).toEqual(["Agents/Crew-agent/CLAUDE.md", own, "CLAUDE.md", notes]);
    expect(keptOut(off)).toEqual([]);
  });
});
