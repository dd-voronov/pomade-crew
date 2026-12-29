import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { EngineGivenPiece, EngineInside } from "../../engine/contract.ts";
import { givenText } from "../../engine/givenText.ts";
import type { InsideAnswer, InsidePart } from "../../engine/insideApi.ts";
import { briefDocuments } from "./briefDocuments.ts";
import { DOCUMENT_MAX, documentPieces } from "./groupTexts.ts";
import { insideAnswer, type InsideOptions } from "./inside.ts";
import { crewInstructions } from "./instructions.ts";
import { specialistLock } from "./specialistLock.ts";
import { specialists } from "./specialists.ts";

let workspace: string;
beforeEach(() => {
  workspace = realpathSync(mkdtempSync(join(tmpdir(), "crew-inside-")));
});
afterEach(() => rmSync(workspace, { recursive: true, force: true }));

const put = (path: string, text: string): string => {
  const file = join(workspace, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  return file;
};
const NOTHING: EngineInside = { session: "s", folder: null, opening: null, told: [], tools: null, client: null, usage: null, full: null, reads: [] };
const PROJECT = { id: "quizlab", name: "QuizLab", root: "Projects/QuizLab" };
const look = (found: Partial<EngineInside>, over: Partial<InsideOptions> = {}) => {
  const answer: InsideAnswer = insideAnswer({ ...NOTHING, ...found }, { workspace, mate: false, projects: [PROJECT], project: PROJECT, ...over });
  if (answer.status !== "ok") throw new Error("missing");
  return answer;
};
const joined = (parts: readonly InsidePart[] = []): string => parts.map(({ before, text, after }) => before + text + after).join("");
const frame = (text: string, after?: true): EngineGivenPiece => ({ from: { kind: "frame", ...(after ? { after } : {}) }, text });

describe("what an agent was given", () => {
  it("stands under the file each part came from, and joined it is what was given", () => {
    put("Agents/Crew-agent/CLAUDE.md", "Work well.\n");
    put("CLAUDE.md", "# Workspace\n\n@Knowledge/_rules/me.md\n");
    put("Knowledge/_rules/me.md", "# Me\n\n@more.md\n");
    put("Knowledge/_rules/more.md", "More.\n");
    put("Projects/QuizLab/CLAUDE.md", "Use tabs.\n");
    const folder = join(workspace, PROJECT.root);
    const files = crewInstructions({ workspace, agentFolder: join(workspace, "Agents/Crew-agent"), say: () => undefined }).forFolder(folder, "crewmate") ?? [];
    const pieces: EngineGivenPiece[] = [{ from: { kind: "role" }, text: "You are a crewmate." }, frame("\n\nInstructions:\n\n"), ...files, frame("\nEnd.", true)];
    const { opening, own } = look({ folder, opening: { at: 5, preset: true, pieces } });
    expect(joined(opening?.parts)).toBe(givenText(pieces));
    expect(opening?.parts.map(({ title, from }) => [title, from])).toEqual([
      ["What a crewmate does", "Crew’s own text, the same in every group"],
      ["Agents/Crew-agent/CLAUDE.md", "for every agent of the crew"],
      ["CLAUDE.md", "the workspace’s, for every agent in it"],
      ["Knowledge/_rules/me.md", "imported by CLAUDE.md"],
      ["Knowledge/_rules/more.md", "imported by Knowledge/_rules/me.md"],
      ["Projects/QuizLab/CLAUDE.md", "the project’s own"],
    ]);
    expect(opening?.parts.at(-1)?.after).toBe("\nEnd.");
    expect(opening?.parts.at(-1)?.file).toEqual({ path: "Projects/QuizLab/CLAUDE.md", projectId: "quizlab", shown: "Projects/QuizLab/CLAUDE.md", gone: false });
    expect(own.preset).toEqual({ tokens: null });
  });

  it("names the files the switch keeps out, each with whose it is, and shows no text of them", () => {
    put("Agents/Crew-agent/CLAUDE.md", "Work well.\n");
    put("CLAUDE.md", "Secret one.\n\n@me.md\n");
    put("me.md", "Secret two.\n");
    put("Projects/CLAUDE.md", "Secret three.\n");
    put("Projects/QuizLab/CLAUDE.md", "Use tabs.\n@../shared.md\n");
    put("Projects/shared.md", "Secret four.\n");
    const folder = join(workspace, PROJECT.root);
    const instructions = crewInstructions({ workspace, agentFolder: join(workspace, "Agents/Crew-agent"), general: () => false, say: () => undefined });
    const answer = look({ folder, opening: { at: 5, preset: true, pieces: [frame("Instructions:\n\n"), ...(instructions.forFolder(folder, "crewmate") ?? [])] }, told: [{ at: 6, section: "crew_instructions", pieces: [frame("Yours:\n\n"), ...(instructions.common() ?? [])] }] });
    expect(answer.opening?.parts.map(({ title }) => title)).toEqual(["Agents/Crew-agent/CLAUDE.md", "Projects/QuizLab/CLAUDE.md"]);
    expect(answer.opening?.keptOut.map(({ file, from }) => [file.shown, from])).toEqual([
      ["CLAUDE.md", "the workspace’s, for every agent in it"],
      ["me.md", "imported by CLAUDE.md"],
      ["Projects/CLAUDE.md", "a folder’s on the way to the project"],
      ["Projects/shared.md", "imported by Projects/QuizLab/CLAUDE.md"],
    ]);
    expect(answer.told[0]?.keptOut.map(({ file }) => file.shown)).toEqual(["CLAUDE.md", "me.md"]);
    expect(JSON.stringify(answer)).not.toContain("Secret");
  });

  it("says of a file that it changed since, or is gone, and shows the text that was given", () => {
    const [same, changed, gone] = [put("CLAUDE.md", "Same.\n"), put("me.md", "Old.\n"), join(workspace, "gone.md")];
    const pieces: EngineGivenPiece[] = [{ from: { kind: "file", path: same }, text: "Same." }, { from: { kind: "file", path: changed, importedBy: same }, text: "Old." }, { from: { kind: "file", path: gone }, text: "Gone." }];
    writeFileSync(changed, "New.\n");
    const parts = look({ opening: { at: 1, preset: false, pieces } }).opening?.parts ?? [];
    expect(parts.map((part) => [part.text, part.changed ?? false, part.file?.gone])).toEqual([["Same.", false, false], ["Old.", true, false], ["Gone.", false, true]]);
  });

  it("names a role's file for what it is, and the documents of the brief, a cut one as no changed one", () => {
    const folder = join(workspace, PROJECT.root);
    put("Projects/QuizLab/CLAUDE.md", "Use tabs.\n");
    put("Projects/QuizLab/.crew/roles/crewmate.md", "Run npm test.\n");
    put("Projects/QuizLab/docs/long.md", "A line of the document.\n".repeat(DOCUMENT_MAX / 20));
    put("Projects/QuizLab/docs/short.md", "Short.\n");
    const { forFolder } = crewInstructions({ workspace, agentFolder: join(workspace, "Agents/Crew-agent"), say: () => undefined });
    const pieces = [...(forFolder(folder, "crewmate") ?? []), ...briefDocuments({ instructions: forFolder }).brief(["docs/long.md", "docs/short.md"], { project: folder, projects: [folder] })];
    const seen = () => look({ folder, opening: { at: 1, preset: false, pieces } }).opening?.parts.map(({ file, from, changed }) => [file?.shown, from, changed ?? false]);
    const role = ["Projects/QuizLab/.crew/roles/crewmate.md", "the project’s own for this role, in place of its CLAUDE.md", false];
    const long = ["Projects/QuizLab/docs/long.md", "a document the task’s brief names", false];
    expect(seen()).toEqual([role, long, ["Projects/QuizLab/docs/short.md", "a document the task’s brief names", false]]);
    put("Projects/QuizLab/docs/short.md", "Shorter.\n");
    expect(seen()?.at(-1)?.[2]).toBe(true);
  });

  it("names a specialist's own files and notes for what they are, and the file for its role in the project", () => {
    put("Projects/QuizLab/.crew/roles/specialist.md", "Papers lie in private/.");
    put("Agents/Crew-specialists/lawyer/CLAUDE.md", "Cite the law.\n@law.md");
    put("Agents/Crew-specialists/lawyer/law.md", "The law of 1992.");
    put("Agents/Crew-specialists/lawyer/specialist.json", JSON.stringify({ format: 1, for: "contracts" }));
    put("Agents/Crew-specialists/lawyer/notes.md", "Nora signs.");
    const say = (): void => undefined;
    const folder = join(workspace, PROJECT.root);
    const instructions = crewInstructions({ workspace, agentFolder: join(workspace, "Agents/Crew-agent"), say });
    const { instructions: pieces } = specialists({ workspace, instructions, say }).ofGroup("g", specialistLock({ workspace, state: join(workspace, "state"), closed: () => [] })).brief("lawyer", folder);
    const { opening } = look({ folder, opening: { at: 5, preset: true, pieces } });
    expect(joined(opening?.parts)).toBe(givenText(pieces));
    expect(opening?.parts.map(({ title, from, changed }) => [title, from, changed ?? false])).toEqual([
      ["Projects/QuizLab/.crew/roles/specialist.md", "the project’s own for this role, in place of its CLAUDE.md", false],
      ["Agents/Crew-specialists/lawyer/CLAUDE.md", "the specialist’s own", false],
      ["Agents/Crew-specialists/lawyer/law.md", "imported by Agents/Crew-specialists/lawyer/CLAUDE.md", false],
      ["Agents/Crew-specialists/lawyer/notes.md", "the specialist’s notes from its earlier tasks", false],
    ]);
  });

  it("puts the word that GROUP.md was cut after it, and a cut one is no changed one", () => {
    const text = `${"A line of the document.\n".repeat(DOCUMENT_MAX / 20)}The end.`;
    const path = put("Groups/Quiz/GROUP.md", text);
    const pieces = [frame("The document:\n\n"), ...documentPieces(text, path)];
    const [told] = look({ told: [{ at: 1, section: "group_document", pieces: [...pieces, { from: { kind: "groups" }, text: "Others." }] }] }).told;
    expect(told?.parts.map(({ kind }) => kind)).toEqual(["group", "groups"]);
    expect(told?.parts[0]).toMatchObject({ before: "The document:\n\n", after: expect.stringContaining("is cut here") as string });
    expect(told?.parts[0]).not.toHaveProperty("changed");
    expect(joined(told?.parts)).toBe(`${givenText(pieces)}Others.`);
  });

  it("shows what was told again once, as it was told last, and what was taken back as nothing", () => {
    const piece = (text: string): EngineGivenPiece[] => [{ from: { kind: "directions" }, text }];
    const { told } = look({ told: [{ at: 1, section: "directions", pieces: piece("One.") }, { at: 2, section: "group_document", pieces: piece("Doc.") }, { at: 3, section: "directions", pieces: piece("Two.") }, { at: 4, section: "group_document", pieces: [] }] });
    expect(told.map(({ section, at, replaces, parts }) => [section, at, replaces, joined(parts)])).toEqual([["directions", 3, 1, "Two."], ["group_document", 4, 1, ""]]);
  });

  it("says that Crew's own text goes on after another source", () => {
    const role = (text: string): EngineGivenPiece => ({ from: { kind: "role" }, text });
    expect(look({ opening: { at: 1, preset: true, pieces: [role("One."), { from: { kind: "runbooks" }, text: "Books." }, role("Two.")] } }).opening?.parts.map(({ title }) => title)).toEqual(["What a crewmate does", "Runbooks", "What a crewmate does, continued"]);
  });

  it("shows words that stand around no source", () => {
    expect(look({ told: [{ at: 1, section: "group_document", pieces: [frame("It can't be read now.")] }] }).told[0]?.parts).toMatchObject([{ title: "A note", text: "It can't be read now." }]);
  });

  it("says nothing of what was not kept", () => {
    expect(look({})).toMatchObject({ context: null, full: null, opening: null, own: { preset: null, notes: [] }, tools: { crew: null, commands: [], claude: [], skills: [] }, files: [] });
  });
});

describe("the context", () => {
  const USAGE = {
    model: "claude-opus-4-8", total: 20_800, max: 1_000_000, percentage: 2, foldsAt: 967_000, at: 7, live: true,
    categories: [
      { id: "system_prompt", name: "System prompt", tokens: 11_000, kind: "used" }, { id: "system_tools", name: "System tools", tokens: 1200, kind: "used" }, { id: "system_tools_deferred", name: "System tools (deferred)", tokens: 8000, kind: "deferred", deferred: true as const },
      { id: "skills", name: "Skills", tokens: 2000, kind: "used" }, { id: "messages", name: "Messages", tokens: 6000, kind: "used" }, { id: "moods", name: "Moods", tokens: 600, kind: "used" }, { id: "autocompact_buffer", name: "Autocompact buffer", tokens: 33_000, kind: "buffer" }, { id: "free_space", name: "Free space", tokens: 946_200, kind: "free" },
    ],
    tools: [{ name: "report", tokens: 90 }], calls: [{ name: "Read", call: 10, result: 1500 }, { name: "Bash", call: 10, result: 700 }], attachments: [{ name: "environment", tokens: 71 }],
  };

  it("is Claude Code's count in shares, whose sum is its total", () => {
    const { context, own } = look({ usage: USAGE, opening: { at: 1, preset: true, pieces: [] } });
    expect(context?.shares).toEqual([
      { kind: "instructions", name: "Instructions", tokens: 11_000 }, { kind: "tools", name: "Tools", tokens: 3200 }, { kind: "files", name: "Files it read", tokens: 1500 },
      { kind: "messages", name: "Messages", tokens: 4500 }, { kind: "other", name: "Moods", tokens: 600 },
    ]);
    expect(context?.shares.reduce((sum, { tokens }) => sum + tokens, 0)).toBe(USAGE.total);
    expect(context).toMatchObject({ buffer: 33_000, free: 946_200, deferred: 8000, foldsAt: 967_000, live: true });
    expect(own).toEqual({ preset: { tokens: 11_000 }, notes: [{ name: "environment", tokens: 71 }] });
  });

  it("knows the shares by their names where a client gives no ids", () => {
    const categories = USAGE.categories.map(({ id: _id, kind: _kind, ...each }) => each);
    expect(look({ usage: { ...USAGE, categories } }).context).toEqual(look({ usage: USAGE }).context);
  });
});

describe("its tools and files", () => {
  it("names Crew's tools and commands in the Owner's words, one without any by its first sentence, and Claude Code's own", () => {
    const { tools } = look({
      tools: [{ name: "emit_card", description: "Long.", way: "tool" }, { name: "fresh_tool", description: "Does a thing. And more.", way: "tool" }, { name: "report", description: "Hands over.", way: "command" }],
      client: { tools: ["Read", "Novelty", "emit_card"], skills: ["dataviz"] },
    });
    expect(tools.crew).toEqual([{ name: "emit_card", words: "puts up a card or changes it", text: "Long.", tokens: null }, { name: "fresh_tool", words: "Does a thing.", text: "Does a thing. And more.", tokens: null }]);
    expect(tools.commands).toMatchObject([{ name: "report", words: "hands over its work" }]);
    expect(tools.claude).toEqual([{ name: "Read", words: "reads a file", text: null, tokens: null }, { name: "Novelty", words: "", text: null, tokens: null }]);
    expect(tools.skills).toEqual(["dataviz"]);
  });

  it("gives each file as Pomade opens it: a copy's by its project's name, one outside by its whole path", () => {
    const folder = join(workspace, "Apps/Crew/.pomade/worktrees/t-1");
    const inCopy = put("Apps/Crew/.pomade/worktrees/t-1/src/a.ts", "a");
    put("Projects/QuizLab/README.md", "r");
    const { files } = look({ folder, reads: [inCopy, join(workspace, "Projects/QuizLab/README.md"), "/elsewhere/b.md"].map((path) => ({ path, times: 2, at: 3, tokens: 40, out: 1 })) });
    expect(files).toEqual([
      { path: "Apps/Crew/.pomade/worktrees/t-1/src/a.ts", projectId: "__workspace__", shown: "QuizLab/src/a.ts", gone: false, times: 2, at: 3, tokens: 40, out: 1 },
      { path: "Projects/QuizLab/README.md", projectId: "quizlab", shown: "Projects/QuizLab/README.md", gone: false, times: 2, at: 3, tokens: 40, out: 1 },
      { path: "/elsewhere/b.md", projectId: "__workspace__", shown: "/elsewhere/b.md", gone: true, times: 2, at: 3, tokens: 40, out: 1 },
    ]);
  });

  it("puts the file that takes the most of the context first, the others in the order they were read", () => {
    const read = (path: string, tokens: number | null): EngineInside["reads"][number] => ({ path, times: 1, at: 3, tokens, out: 0 });
    const { files } = look({ reads: [read("/none.md", 0), read("/small.md", 20), read("/untold.pdf", null), read("/large.md", 3000)] });
    expect(files.map(({ path }) => path)).toEqual(["/large.md", "/small.md", "/none.md", "/untold.pdf"]);
  });
});
