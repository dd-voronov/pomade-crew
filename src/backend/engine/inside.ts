// What is inside a session, for the Owner: the engine's record of it, with each part under the source it came from, the
// files held against those of now, and Claude Code's count put into shares. It only reads.

import { existsSync } from "node:fs";
import { basename, dirname, join, sep } from "node:path";

import { WORKSPACE_PROJECT_ID } from "pomade-kit/protocol";

import type { EngineContextUsage, EngineGivenPiece, EngineInside, EngineInstructionsFile } from "../../engine/contract.ts";
import type { InsideAnswer, InsideContext, InsideFile, InsideKeptOut, InsidePart, InsideShare, InsideTold, InsideTool } from "../../engine/insideApi.ts";
import { CLAUDE_TOOL_WORDS, TOOL_WORDS } from "../../engine/toolWords.ts";
import type { GroupProject } from "../../groups/api.ts";
import { AGENT_FOLDER } from "./agentFolder.ts";
import { documentPieces, headOf } from "./groupTexts.ts";
import { ROLES_FOLDER, textAt, wayInto } from "./instructions.ts";
import { NOTES, SPECIALISTS_FOLDER } from "./specialists.ts";

/** The tools whose answers are files. */
const READING = ["Read", "read_project_file"];

export type InsideOptions = {
  workspace: string;
  mate: boolean;
  /** The projects of its group. */
  projects: readonly GroupProject[];
  /** The one a crewmate works in. */
  project: { id: string; name: string } | null;
};

function filer({ workspace, projects, project }: InsideOptions, folder: string | null): (path: string) => InsideFile {
  const roots = projects.map(({ id, root }) => ({ id, folder: join(workspace, root) })).sort((a, b) => b.folder.length - a.folder.length);
  return (path) => {
    const own = roots.find((root) => wayInto(root.folder, path) !== undefined);
    const inWorkspace = wayInto(workspace, path);
    // A working copy lies among the engine's data, a path nobody knows.
    const inCopy = folder === null || own ? undefined : wayInto(folder, path);
    return {
      path: inWorkspace ?? path,
      projectId: own?.id ?? WORKSPACE_PROJECT_ID,
      shown: inCopy !== undefined && project ? join(project.name, inCopy) : (inWorkspace ?? path),
      gone: !existsSync(path),
    };
  };
}

/** Whose file of instructions it is. */
function sourceWords({ path, importedBy, inBrief }: EngineInstructionsFile, { workspace, projects }: InsideOptions, folder: string | null, fileOf: (path: string) => InsideFile): string {
  if (inBrief) return "a document the task’s brief names";
  if (importedBy !== undefined) return `imported by ${fileOf(importedBy).shown}`;
  const at = basename(dirname(path)) === ".claude" ? dirname(dirname(path)) : dirname(path);
  if (at === join(workspace, AGENT_FOLDER)) return "for every agent of the crew";
  if (dirname(at) === join(workspace, SPECIALISTS_FOLDER)) return basename(path) === NOTES ? "the specialist’s notes from its earlier tasks" : "the specialist’s own";
  if (at === workspace) return "the workspace’s, for every agent in it";
  if (at.endsWith(`${sep}${ROLES_FOLDER}`)) return "the project’s own for this role, in place of its CLAUDE.md";
  const inProject = (folder !== null && (at === folder || wayInto(folder, at) !== undefined)) || projects.some(({ root }) => at === join(workspace, root));
  return inProject ? "the project’s own" : "a folder’s on the way to the project";
}

function partOf({ from, text }: EngineGivenPiece, options: InsideOptions, folder: string | null, fileOf: (path: string) => InsideFile): InsidePart | undefined {
  const { mate } = options;
  const as = (title: string, words: string, more: Partial<InsidePart> = {}): InsidePart => ({ kind: from.kind as InsidePart["kind"], title, from: words, before: "", text, after: "", ...more });
  switch (from.kind) {
    case "frame":
      return undefined;
    case "role":
      return as(mate ? "What a Group Leader does" : "What a crewmate does", "Crew’s own text, the same in every group");
    case "runbooks":
      return as("Runbooks", "the runbooks that are on in Crew’s settings");
    case "groups":
      return as("The other groups", "Crew, from Pomade’s list of groups");
    case "directions":
      return as("Your directions", "the standing directions that reach this agent");
    case "brief":
      return as("The task’s brief", "the task, as its crewmate was given it");
    case "state":
      return as("The group as it stood", "Crew: tasks, cards and crewmates at that moment");
    case "note":
      return as("About this Mac", "Crew");
    case "whole":
      return as("One text", "Crew couldn’t tell its parts apart");
    case "group": {
      const file = fileOf(from.path);
      const now = textAt(from.path);
      return as(file.shown, "the group’s document", { file, ...(now !== undefined && documentPieces(now, from.path)[0]?.text !== text ? { changed: true } : {}) });
    }
    case "file": {
      const file = fileOf(from.path);
      const now = textAt(from.path);
      return as(file.shown, sourceWords(from, options, folder, fileOf), { file, ...(now !== undefined && (from.inBrief ? headOf(now.trimEnd()) : now.trimEnd()) !== text ? { changed: true } : {}) });
    }
  }
}

/** Each source with the words that stand around it. */
function partsOf(pieces: readonly EngineGivenPiece[], options: InsideOptions, folder: string | null, fileOf: (path: string) => InsideFile): InsidePart[] {
  const parts: InsidePart[] = [];
  let before = "";
  for (const piece of pieces) {
    const part = partOf(piece, options, folder, fileOf);
    const last = parts.at(-1);
    if (part) {
      // Another source may stand in the middle of Crew's own text.
      const goesOn = part.kind === "role" && parts.some(({ kind }) => kind === "role");
      parts.push({ ...part, ...(goesOn ? { title: `${part.title}, continued` } : {}), before });
      before = "";
    } else if (last && before === "" && piece.from.kind === "frame" && piece.from.after) last.after += piece.text;
    else before += piece.text;
  }
  const last = parts.at(-1);
  if (last) last.after += before;
  // Nothing but words around no source, such as that a file can't be read now.
  else if (before !== "") parts.push({ kind: "note", title: "A note", from: "Crew", before: "", text: before, after: "" });
  return parts;
}

type Given = { parts: InsidePart[]; keptOut: InsideKeptOut[] };

function toldOf(told: EngineInside["told"], given: (pieces: readonly EngineGivenPiece[]) => Given): InsideTold[] {
  const last = new Map<string, EngineInside["told"][number] & { replaces: number }>();
  for (const each of told) {
    const before = last.get(each.section);
    last.delete(each.section);
    last.set(each.section, { ...each, replaces: before ? before.replaces + 1 : 0 });
  }
  return [...last.values()].map(({ at, section, replaces, pieces, without = [] }) => ({ section, at, replaces, ...given(pieces), without }));
}

const SHARES: Readonly<Record<string, InsideShare["kind"]>> = { system_prompt: "instructions", memory_files: "instructions", system_tools: "tools", mcp_tools: "tools", skills: "tools", custom_agents: "tools", slash_commands: "tools", messages: "messages" };
const NAMES: Record<Exclude<InsideShare["kind"], "other">, string> = { instructions: "Instructions", tools: "Tools", files: "Files it read", messages: "Messages" };

/** Claude Code's numbers under the Owner's words. What it names that Crew doesn't know stands under Claude Code's name. */
function contextOf({ at, live, model, total, max, foldsAt, categories, calls }: NonNullable<EngineInside["usage"]>): InsideContext {
  const idOf = ({ id, name }: EngineContextUsage["categories"][number]): string => id ?? name.toLowerCase().replace(/[^a-z]+/g, "_").replace(/_$/, "");
  const sums = { instructions: 0, tools: 0, files: 0, messages: 0 };
  const other: InsideShare[] = [];
  const context = { buffer: 0, free: 0, deferred: 0 };
  for (const category of categories) {
    const id = idOf(category);
    const kind = SHARES[id];
    if (category.deferred) context.deferred += category.tokens;
    else if (category.kind === "free" || id === "free_space") context.free += category.tokens;
    else if (category.kind === "buffer" || id === "autocompact_buffer") context.buffer += category.tokens;
    else if (kind !== undefined && kind !== "other") sums[kind] += category.tokens;
    else other.push({ kind: "other", name: category.name, tokens: category.tokens });
  }
  // Claude Code counts what its reading tool answered among the messages.
  sums.files = Math.min(sums.messages, calls.reduce((sum, { name, result }) => sum + (READING.includes(name) ? result : 0), 0));
  sums.messages -= sums.files;
  const shares = (["instructions", "tools", "files", "messages"] as const).map((kind) => ({ kind, name: NAMES[kind], tokens: sums[kind] }));
  return { model, total, max, foldsAt: foldsAt ?? null, shares: [...shares, ...other], ...context, live, at };
}

/** The first sentence, for a tool nobody wrote words for. */
const firstSentence = (text: string): string => (/^[\s\S]*?[.!?](?=\s|$)/.exec(text.trim())?.[0] ?? text.trim()).replace(/\s+/g, " ").slice(0, 160);

export function insideAnswer(found: EngineInside, options: InsideOptions): InsideAnswer {
  const { opening, told, tools, client, usage, full, reads, folder } = found;
  const fileOf = filer(options, folder);
  const given = (pieces: readonly EngineGivenPiece[]): Given => ({
    parts: partsOf(pieces, options, folder, fileOf),
    keptOut: pieces.flatMap(({ from }) => (from.kind === "frame" ? (from.keptOut ?? []) : [])).map((file) => ({ file: fileOf(file.path), from: sourceWords(file, options, folder, fileOf) })),
  });
  const sizes = new Map(usage?.tools.map(({ name, tokens }) => [name, tokens]));
  const crews = (way: "tool" | "command"): InsideTool[] =>
    (tools ?? []).filter((each) => each.way === way).map(({ name, description }) => ({ name, words: TOOL_WORDS[name] ?? firstSentence(description), text: description, tokens: sizes.get(name) ?? null }));
  const prompt = usage?.categories.find(({ id, name }) => id === "system_prompt" || name === "System prompt");
  return {
    status: "ok",
    context: usage && contextOf(usage),
    full,
    opening: opening && { at: opening.at, ...given(opening.pieces) },
    told: toldOf(told, given),
    own: { preset: opening?.preset ? { tokens: prompt?.tokens ?? null } : null, notes: usage?.attachments ?? [] },
    tools: {
      crew: tools && crews("tool"),
      commands: crews("command"),
      claude: (client?.tools ?? []).filter((name) => !(tools ?? []).some((each) => each.name === name)).map((name) => ({ name, words: CLAUDE_TOOL_WORDS[name] ?? "", text: null, tokens: null })),
      skills: client?.skills ?? [],
    },
    files: reads.map(({ path, ...read }) => ({ ...fileOf(path), ...read })).sort((a, b) => (b.tokens ?? 0) - (a.tokens ?? 0)),
  };
}
