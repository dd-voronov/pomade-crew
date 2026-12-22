// The ported tools as their readers are served them, and the inventory against the ported text:
// every tool the text names is inventoried, every served tool has its words, and no word names
// Infinitary.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import manifest from "../../../app/manifest.json" with { type: "json" };
import { diskFiles } from "../frame/diskFiles.ts";
import { loadManifest } from "../frame/records.ts";
import { BRIDGED_APP_TOOL_NAMES, inSeatCommands } from "../ported/core/axi/appToolWords.ts";
import { CREW_COMMAND_TABLE } from "../ported/core/axi/appToolRegistry.ts";
import { SEAT_COMMAND_TABLE } from "../ported/core/axi/seatRegistry.ts";
import { CARD_PARAMS } from "../ported/core/prompts/cardContract.ts";
import { SQL_VIEWS } from "../ported/shared/sql.ts";
import { applyWordMap } from "../wordMap.ts";
import { FOLD_COMMAND } from "../../mates/foldTexts.ts";
import { COMMAND_INVENTORY } from "./commands.ts";
import { TOOL_INVENTORY } from "./inventory.ts";
import { CREWMATE_TOOL_SET, SERVED_TOOLS, TOOL_DATA, toolData } from "./served.ts";
import type { Seat } from "./types.ts";

const repo = fileURLToPath(new URL("../../..", import.meta.url));

/** Every text the ported process holds: each string and template of a ported code file, each plain file whole. */
function portedTexts(): { file: string; text: string }[] {
  const files = diskFiles(repo);
  const texts: { file: string; text: string }[] = [];
  for (const file of [...files.list("src/process/ported"), ...files.list("resources/process")]) {
    const text = readFileSync(`${repo}/${file}`, "utf8");
    if (!file.endsWith(".ts")) {
      texts.push({ file, text });
      continue;
    }
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node): void => {
      if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && !ts.isImportDeclaration(node.parent)) {
        texts.push({ file, text: node.text });
      } else if (ts.isTemplateExpression(node)) {
        for (const part of [node.head, ...node.templateSpans.map((span) => span.literal)]) texts.push({ file, text: part.text });
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return texts;
}

/** Every string a schema holds: descriptions, enum words, constants. */
function schemaStrings(schema: unknown, out: string[] = []): string[] {
  if (typeof schema === "string") out.push(schema);
  else if (Array.isArray(schema)) for (const item of schema) schemaStrings(item, out);
  else if (schema && typeof schema === "object") for (const value of Object.values(schema)) schemaStrings(value, out);
  return out;
}

/** Every parameter and field name a served tool's schema holds, at any depth. */
function fieldNames(schema: unknown, out = new Set<string>()): Set<string> {
  if (!schema || typeof schema !== "object") return out;
  const node = schema as { properties?: Record<string, unknown>; items?: unknown; anyOf?: unknown[] };
  for (const [name, value] of Object.entries(node.properties ?? {})) {
    out.add(name);
    fieldNames(value, out);
  }
  fieldNames(node.items, out);
  for (const member of node.anyOf ?? []) fieldNames(member, out);
  return out;
}

/**
 * The ported files of the tool area: the tools' own files and what their words read, and the card
 * contract. Their snake_case words are read one by one; other areas' texts (runbooks, skills, prompts)
 * use many snake_case field, column and error names, so in them only the names of Infinitary's tools
 * are looked for.
 */
const TOOL_AREA_MANIFESTS = ["src/process/manifest/tools.json", "src/process/manifest/card-contract.json"];

/**
 * The snake_case words the tool area's text uses that are neither a tool nor a field of a ported
 * tool's schema, each with what it is. A new upstream word lands here, or in the inventory if it is a
 * tool.
 */
const NOT_TOOLS: Readonly<Record<string, string>> = {
  ask_id: "an emit_card parameter (the card's schema, not held)",
  body_file: "an emit_card parameter",
  browser_button: "an emit_card parameter",
  browser_handoff: "an emit_card parameter",
  required_actions: "an emit_card parameter",
  validation_request: "an emit_card parameter",
  anything_else: "the field a card's choice carries the captain's own words in",
  card_words: "a field of a task read",
  carried_on: "a task's closing reason",
  at_merge: "a field of a required action's completion",
  first_tag: "a field of a tag read",
  first_tag_unread: "a field of a tag read",
  task_tagged: "an Automation event's name",
  request_write: "a card action's effect kind",
  retire_many: "an app action's mode",
  reader_account: "a card action's open field",
  reader_command: "a card action's open field",
  sign_in: "a card action's open field",
  saved_failed: "a browser hand-off card's field",
  browser_sign_in: "a browser hand-off card's field",
  node_modules: "a folder name",
  plan_parts: "a field of a task the tasks tool reads",
};

const SNAKE_WORD = /(?<![\w./-])[a-z][a-z0-9]*(?:_[a-z0-9]+)+(?![\w/-])/g;
const COMMAND_MENTION = /(?<![\w./-])pomade-crew(?:-[a-z]+)?(?![\w-])(?: ([a-z][a-z-]*))?/g;

const COMMAND_NAME = /(?<![\w./-])pomade-crew(?:-[a-z]+)*(?![\w-])|(?<![\w-])[a-z-]+-axi(?![\w-])/g;

const inventoried = new Map(TOOL_INVENTORY.map((entry) => [entry.name, entry]));
const PI_OWN = ["read", "edit", "write", "grep", "find", "ls"];

describe("the tool inventory", () => {
  it("lists each tool once", () => {
    expect(TOOL_INVENTORY.length).toBe(inventoried.size);
  });

  it("holds every snake_case tool name the tool area's text uses", () => {
    const fields = new Set<string>([...Object.keys(CARD_PARAMS), ...SQL_VIEWS]);
    for (const entries of Object.values(TOOL_DATA)) for (const entry of entries) fieldNames(toolData(entry).parameters, fields);
    const area = new Set(
      loadManifest(diskFiles(repo))
        .rows.filter((row) => TOOL_AREA_MANIFESTS.includes(row.source) && row.ported !== undefined)
        .map((row) => row.ported),
    );
    expect(area.size).toBeGreaterThan(50);
    const unknown = new Set<string>();
    for (const { file, text } of portedTexts().filter(({ file }) => area.has(file))) {
      for (const [word] of text.matchAll(SNAKE_WORD)) {
        if (!inventoried.has(word) && !fields.has(word) && !(word in NOT_TOOLS)) unknown.add(`${word} (${file})`);
      }
    }
    expect([...unknown]).toEqual([]);
  });

  it("holds every tool Infinitary declares, serves or registers, which is every name the ported text can use as a tool", () => {
    const universe = new Set([
      ...SERVED_TOOLS.map((tool) => tool.name),
      ...Object.values(TOOL_DATA).flatMap((entries) => entries.map((entry) => toolData(entry).name)),
      ...[CREW_COMMAND_TABLE, SEAT_COMMAND_TABLE].flatMap((table) => [...table.byTool.keys()]),
    ]);
    const used = new Set<string>();
    for (const { text } of portedTexts()) {
      for (const name of universe) if (new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(text)) used.add(name);
    }
    expect(used.size).toBeGreaterThan(40);
    expect([...universe].filter((name) => !inventoried.has(name))).toEqual([]);
  });

  it("holds every tool a command names, in the ported text or a description served in commands", () => {
    const missing = new Set<string>();
    let mentions = 0;
    const served = SERVED_TOOLS.flatMap((tool) => {
      const words = tool.words?.("commands");
      return words ? [words.description, ...schemaStrings(words.parameters)].map((text) => ({ file: `${tool.seat} ${tool.name}`, text })) : [];
    });
    for (const { file, text } of [...portedTexts(), ...served]) {
      for (const match of text.matchAll(COMMAND_MENTION)) {
        const command = match[0].split(" ")[0] ?? "";
        const verb = match[1];
        for (const table of [CREW_COMMAND_TABLE, SEAT_COMMAND_TABLE]) {
          const tool = table.byCommand.get(command)?.verbs.find((entry) => entry.verb === verb)?.tool;
          if (tool === undefined) continue;
          mentions += 1;
          if (!inventoried.has(tool)) missing.add(`${tool} (${match[0]}, ${file})`);
        }
      }
    }
    expect(mentions).toBeGreaterThan(20);
    expect([...missing]).toEqual([]);
  });

  it("has no ported text name a tool Crew does not port", () => {
    const left = TOOL_INVENTORY.filter((entry) => entry.replacedBy !== undefined).map((entry) => entry.name);
    expect(left).toEqual(["read_workflow", "download_artifact", "github_read", "github_write"]);
    const named = portedTexts().filter(({ text }) => left.some((name) => text.includes(name)));
    expect(named.map(({ file, text }) => `${file}: ${text.slice(0, 80)}`)).toEqual([]);
  });

  it("says who is served each tool as the served sets do", () => {
    for (const entry of TOOL_INVENTORY) {
      const seats = new Set<Seat>(SERVED_TOOLS.filter((tool) => tool.name === entry.name).map((tool) => tool.seat));
      // Pi's own tools and those Crew does not port carry no ported words; a crewmate's command tool waits (its manifest row).
      if (PI_OWN.includes(entry.name) || entry.replacedBy !== undefined) expect(seats.size, entry.name).toBe(0);
      else if (entry.name === "app_command") expect([...seats], entry.name).toEqual(["first mate"]);
      else expect([...seats].sort(), entry.name).toEqual([...entry.servedTo].sort());
    }
  });

  it("names the step for each tool, and the steps the task gives", () => {
    const step = (name: string) => inventoried.get(name)?.step;
    expect(step("app_change")).toBe("none");
    expect(step("start_program")).toBe("none");
    expect(step("app_state")).toBe("none");
    expect(inventoried.get("app_state")?.note).toContain("step 5 needs it");
  });
});

describe("the command inventory", () => {
  const listed = new Set(COMMAND_INVENTORY.map((entry) => entry.name));

  it("gives each of Infinitary's commands a name of its own, the one the word map writes", () => {
    expect(listed.size).toBe(COMMAND_INVENTORY.length);
    for (const { name, upstream } of COMMAND_INVENTORY) expect(applyWordMap(upstream), upstream).toBe(name);
  });

  it("holds every command the ported text names, and every one the manifest installs", () => {
    const named = new Map<string, string>();
    for (const { file, text } of portedTexts()) for (const [name] of text.matchAll(COMMAND_NAME)) named.set(name, file);
    expect(named.size).toBeGreaterThan(10);
    expect([...named].filter(([name]) => !listed.has(name))).toEqual([]);
    // Hooks run this one, so no text names it.
    expect(manifest.commands.filter(({ name }) => !listed.has(name)).map(({ name }) => name)).toEqual([FOLD_COMMAND]);
  });

  it("leaves a tool written as its command's verb alone when the first mate's text is reworded", () => {
    const once = inSeatCommands("Read tasks by key, then spawn_crewmate or steer_crewmate.");
    expect(once).toBe("Read pomade-crew-task tasks by key, then pomade-crew start or pomade-crew send.");
    expect(inSeatCommands(once)).toBe(once);
  });
});

describe("the served tools", () => {
  it("serves a crewmate upstream's crewmate tool set: the bridged app tools, web_search and generate_image", () => {
    const names = CREWMATE_TOOL_SET.map((tool) => tool.name);
    expect(names).toHaveLength(23);
    expect([...names].sort()).toEqual([...BRIDGED_APP_TOOL_NAMES, "web_search", "generate_image"].sort());
  });

  it("counts the tools each seat is served at the pin", () => {
    const names = (seat: Seat) => new Set(SERVED_TOOLS.filter((tool) => tool.seat === seat).map((tool) => tool.name));
    // 31 typed (upstream's FIRSTMATE_TOOLS), and on commands app_command plus its project command's two reads.
    expect(names("first mate").size).toBe(34);
    // 23 typed (upstream's 27 without the four Crew does not port) and Infinitary's bash; web_search has two declarations.
    expect(names("crewmate").size).toBe(24);
    expect(SERVED_TOOLS.filter((tool) => tool.seat === "crewmate")).toHaveLength(25);
  });

  it("gives every served tool its words, under its own name, in both words modes", () => {
    for (const tool of SERVED_TOOLS) {
      if (!tool.words) {
        expect(tool.note, tool.name).toBeDefined();
        continue;
      }
      for (const mode of ["tools", "commands"] as const) {
        const words = tool.words(mode);
        expect(words.name, `${tool.seat} ${tool.name}`).toBe(tool.name);
        expect(words.description.length, `${tool.seat} ${tool.name}`).toBeGreaterThan(20);
        if (!words.parameters) expect(tool.note, tool.name).toBeDefined();
      }
    }
  });

  it("renders a tool named in a description in the reader's words mode", () => {
    const report = SERVED_TOOLS.find((tool) => tool.seat === "crewmate" && tool.name === "report");
    expect(report?.words?.("tools").description).toContain("Not progress (note_progress)");
    expect(report?.words?.("commands").description).toContain("Not progress (pomade-crew-task progress)");
  });

  it("says no Infinitary and no infinitary- command in any description, label or parameter", () => {
    const leaks: string[] = [];
    for (const tool of SERVED_TOOLS) {
      for (const mode of ["tools", "commands"] as const) {
        const words = tool.words?.(mode);
        if (!words) continue;
        for (const text of [words.description, words.label ?? "", ...schemaStrings(words.parameters)]) {
          if (/Infinitary|infinitary-/i.test(text)) leaks.push(`${tool.seat} ${tool.name} (${mode}): ${text.slice(0, 80)}`);
        }
      }
    }
    expect(leaks).toEqual([]);
  });
});
