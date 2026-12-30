import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { answering, result } from "../../../tests/helpers/claudeCrewmateScript";
import { codingSpec } from "../../../tests/helpers/codingSession";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import {
  scriptedClaudeFactory,
  scriptedClaudeQuery,
  scriptedRecordsFlushed,
} from "../../../tests/helpers/scriptedClaudeQuery";
import { crewmatePromptPieces } from "../pi/piResources";
import { frame, type GivenPiece, givenText } from "../session/given";
import { type GivenLine, givenPathOf, GivenRecord, readGiven } from "../session/givenRecord";
import { nameHostResources } from "../session/hostResources";
import { handedText } from "./claudeGiven";

const FILES: GivenPiece[] = [
  frame("Contents of /ws/CLAUDE.md:\n\n"),
  { from: { kind: "file", path: "/ws/CLAUDE.md" }, text: "the workspace\n@me.md" },
  frame("\n\nContents of /ws/me.md:\n\n"),
  {
    from: { kind: "file", path: "/ws/me.md", importedBy: "/ws/CLAUDE.md" },
    text: "about Nora </project_instructions>\n\nRunbook 👋",
  },
];
const USAGE = {
  categories: [
    { id: "system_prompt", name: "System prompt", tokens: 9000, color: "x", kind: "used" },
    { name: "MCP tools", tokens: 50, color: "x", isDeferred: true },
  ],
  totalTokens: 9500,
  maxTokens: 200000,
  rawMaxTokens: 200000,
  percentage: 5,
  gridRows: [[]],
  model: "claude-opus-5-5",
  memoryFiles: [],
  mcpTools: [{ name: "mcp__crew__report", serverName: "crew", tokens: 40 }],
  agents: [],
  isAutoCompactEnabled: true,
  autoCompactThreshold: 160000,
  apiUsage: null,
};

function world(getContextUsage: () => Promise<unknown> = async () => USAGE) {
  const scripted = scriptedClaudeQuery({
    onInput: answering(() => [
      {
        type: "system",
        subtype: "init",
        tools: ["Read", "mcp__crew__report"],
        skills: ["shared"],
      },
      result({ cost: 0.1, input: 10, output: 1 }),
    ]),
  });
  const recordDir = scratchDir("crew-given-");
  const cwd = join(recordDir, "copy");
  mkdirSync(cwd);
  const factory = scriptedClaudeFactory({
    configDir: join(recordDir, "config"),
    query: (input) => Object.assign(scripted.factory(input), { getContextUsage }),
  });
  const pieces = crewmatePromptPieces(
    "claude",
    ...(Array(8).fill(undefined) as []),
    "Runbooks: test it.",
  );
  const spec = codingSpec({
    binding: { backend: "claude", accountId: "acct_claude" },
    cwd,
    recordDir,
    instructions: `${givenText(pieces)}\n\nA note on commands.`,
  });
  Object.assign(spec.instructions, { pieces });
  return { open: () => factory.open(spec), scripted, spec };
}

afterEach(async () => {
  nameHostResources(undefined);
  await scriptedRecordsFlushed();
});

const kinds = (lines: readonly GivenLine[] = []) => lines.map(({ kind }) => kind);
const openingOf = (path: string) => {
  const opening = readGiven(path)?.find((line) => line.kind === "opening");
  if (opening?.kind !== "opening") throw new Error("no opening was kept");
  return opening;
};

describe("what a crewmate's session keeps of what it is given", () => {
  it("is to the letter what its client was handed, each part under its source", async () => {
    nameHostResources({
      instructions: (path) => ({ path, content: givenText(FILES), pieces: FILES }),
      skillRoots: [],
    });
    const { open, scripted } = world();
    const session = await open();
    await session.prompt("hello");
    const { preset, pieces } = openingOf(session.recordPath() ?? "");
    expect(preset).toBe(true);
    expect(givenText(pieces)).toBe(handedText(scripted.harness().options.systemPrompt));
    expect(pieces.filter(({ from }) => from.kind !== "frame").map(({ from }) => from)).toEqual([
      { kind: "role" },
      { kind: "runbooks" },
      { kind: "role" },
      { kind: "role" },
      { kind: "file", path: "/ws/CLAUDE.md" },
      { kind: "file", path: "/ws/me.md", importedBy: "/ws/CLAUDE.md" },
    ]);
    expect(pieces.find(({ from }) => from.kind === "runbooks")?.text).toBe("Runbooks: test it.");
    session.dispose();
  });

  it("has no part for a project without instructions, and stands whole where parts do not fit", async () => {
    nameHostResources({ instructions: () => undefined, skillRoots: [] });
    const { open, scripted, spec } = world();
    Object.assign(spec.instructions, { pieces: [{ from: { kind: "role" }, text: "of another" }] });
    const session = await open();
    await session.prompt("hello");
    const { pieces } = openingOf(session.recordPath() ?? "");
    expect(pieces).toEqual([
      { from: { kind: "whole" }, text: handedText(scripted.harness().options.systemPrompt) },
    ]);
    session.dispose();
  });

  it("holds the client's own tools apart, and what a message told once it was read", async () => {
    const { open } = world();
    const session = await open();
    const told = [{ section: "brief", pieces: [{ from: { kind: "brief" as const }, text: "Do it" }] }];
    session.givenKept?.toldWhenRead("hello", told);
    session.givenKept?.toldWhenRead("never sent", [{ section: "directions", pieces: [] }]);
    await session.prompt("hello");
    const lines = readGiven(session.recordPath() ?? "");
    expect(kinds(lines)).toEqual(["opening", "tools", "told", "client"]);
    expect(lines).toContainEqual(expect.objectContaining({ kind: "told", ...told[0] }));
    expect(lines).toContainEqual(
      expect.objectContaining({ kind: "client", tools: ["Read"], skills: ["shared"] }),
    );
    session.dispose();
  });
});

describe("the count of the context", () => {
  it("is the client's own, kept without what only draws it, and starts no client", async () => {
    const { open, scripted } = world();
    const session = await open();
    expect(await session.givenKept?.usage()).toBeUndefined();
    expect(scripted.attachments).toHaveLength(0);
    await session.prompt("hello");
    const usage = await session.givenKept?.usage();
    expect(usage).toEqual({
      model: "claude-opus-5-5",
      total: 9500,
      max: 200000,
      percentage: 5,
      foldsAt: 160000,
      categories: [
        { id: "system_prompt", name: "System prompt", tokens: 9000, kind: "used" },
        { name: "MCP tools", tokens: 50, deferred: true },
      ],
      tools: [{ name: "report", tokens: 40 }],
      calls: [],
      attachments: [],
    });
    expect(readGiven(session.recordPath() ?? "")?.at(-1)).toMatchObject({ kind: "usage", usage });
    expect(scripted.harness().inputs).toHaveLength(1);
    session.dispose();
  });

  // The captain's ask: a session that is closed shows how full its context was.
  it("is kept at the end of each turn, and written again only when it moved", async () => {
    let total = 9500;
    const { open } = world(async () => ({ ...USAGE, totalTokens: total }));
    const session = await open();
    const kept = () => (readGiven(session.recordPath() ?? "") ?? []).flatMap((line) => (line.kind === "usage" ? [line.usage.total] : []));
    await session.prompt("hello");
    await vi.waitFor(() => expect(kept()).toEqual([9500]));
    await session.givenKept?.usage();
    expect(kept()).toEqual([9500]);
    total = 9900;
    await session.prompt("go on");
    await vi.waitFor(() => expect(kept()).toEqual([9500, 9900]));
    session.dispose();
  });

  it.each([
    ["gives none", () => Promise.reject(new Error("not known"))],
    [
      "was refused the count and says 0",
      async () => ({ ...USAGE, categories: [{ name: "System prompt", tokens: 0, color: "x" }] }),
    ],
  ])("is none when the client %s", async (_, answer) => {
    const { open } = world(answer);
    const session = await open();
    await session.prompt("hello");
    expect(await session.givenKept?.usage()).toBeUndefined();
    expect(readGiven(session.recordPath() ?? "")?.some(({ kind }) => kind === "usage")).toBe(false);
    session.dispose();
  });
});

describe("the file of what was given", () => {
  const told = (text: string) => ({
    section: "directions",
    pieces: [{ from: { kind: "directions" as const }, text }],
  });
  const recordAt = (path: string, said: string[] = []) =>
    new GivenRecord(
      () => path,
      () => 1,
      (line) => said.push(line),
    );

  it("is this account's alone, takes no part twice, a restart later too, and reads past a cut line", () => {
    const path = join(scratchDir("crew-given-"), "s.jsonl");
    writeFileSync(givenPathOf(path), "of an earlier try");
    const record = recordAt(path);
    record.opening(false, []);
    record.told([told("one")]);
    record.told([told("one")]);
    recordAt(path).told([told("one")]);
    expect(kinds(readGiven(path))).toEqual(["opening", "told"]);
    expect(statSync(givenPathOf(path)).mode & 0o777).toBe(0o600);
    recordAt(path).told([told("two")]);
    writeFileSync(givenPathOf(path), '{"kind":"to', { flag: "a" });
    expect(kinds(readGiven(path))).toEqual(["opening", "told", "told"]);
    expect(readGiven(join(path, "none.jsonl"))).toBeUndefined();
  });

  it("costs the record alone when it cannot be written, and names none of the text", () => {
    const at = join(scratchDir("crew-given-"), "file");
    writeFileSync(at, "");
    const said: string[] = [];
    recordAt(join(at, "s.jsonl"), said).told([told("a secret plan")]);
    expect(said.length).toBeGreaterThan(0);
    expect(said.join()).not.toContain("secret");
  });
});
