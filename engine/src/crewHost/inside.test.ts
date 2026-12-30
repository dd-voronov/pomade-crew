import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { crewmateSessionsDir } from "@core/paths";
import type { ContextUsage } from "@core/session/givenRecord";
import { GivenRecord } from "@core/session/givenRecord";
import { FIRSTMATE_SESSION_ID } from "@shared/observe";
import { describe, expect, it, vi } from "vitest";
import { scratchDir } from "../../tests/helpers/scratchDirs";
import { insideSessions } from "./inside";

const MATE = "11111111-1111-4111-8111-111111111111";
const ENDED = "22222222-2222-4222-8222-222222222222";
const CREW = "33333333-3333-4333-8333-333333333333";
const at = (minute: number) => Date.UTC(2026, 0, 1, 9, minute);

const line = (session: string, minute: number, role: "user" | "assistant", content: unknown, usage?: object) =>
  `${JSON.stringify({ type: role, uuid: `${session.slice(0, 4)}-${minute}`, sessionId: session, timestamp: new Date(at(minute)).toISOString(), message: { role, content, ...(role === "assistant" ? { id: `m-${minute}`, model: "claude-opus-5-5", ...(usage ? { usage } : {}) } : {}) } })}\n`;
const call = (id: string, name: string, input: object) => ({ type: "tool_use", id, name, input });
const answer = (id: string, content: string, error = false) => ({
  type: "tool_result",
  tool_use_id: id,
  content,
  ...(error ? { is_error: true } : {}),
});

const USAGE: ContextUsage = { model: "opus", total: 5, max: 10, percentage: 50, categories: [], tools: [], calls: [], attachments: [] };

function world() {
  const dir = scratchDir("crew-inside-");
  const paths = { firstmateClaudeDir: join(dir, "mate"), firstmateHomeDir: join(dir, "home"), crewmatesDir: join(dir, "crewmates") } as unknown as Parameters<typeof insideSessions>[0]["paths"];
  const crewDir = crewmateSessionsDir(paths, "t-1");
  mkdirSync(paths.firstmateClaudeDir, { recursive: true });
  mkdirSync(crewDir, { recursive: true });
  const mateFile = (id: string) => join(paths.firstmateClaudeDir, `${id}.jsonl`);
  const contextUsage = vi.fn(async (): Promise<ContextUsage | undefined> => undefined);
  const contextUsageOf = vi.fn(async (_id: string): Promise<ContextUsage | undefined> => undefined);
  const { of, count } = insideSessions({
    paths,
    tasks: { get: (id: string) => (id === "t-1" ? { id, sessionFile: CREW, worktreeDir: "/copy" } : undefined) },
    repos: { list: () => [{ id: "r-1", name: "QuizLab", path: "/ws/QuizLab" }] },
    firstmate: { sessionFile: () => mateFile(MATE), contextUsage },
    supervisor: { contextUsageOf },
  } as unknown as Parameters<typeof insideSessions>[0]);
  const given = (file: string) => new GivenRecord(() => file, () => at(0), () => {});
  return { of, count, mateFile, crewFile: join(crewDir, `${CREW}.jsonl`), contextUsage, contextUsageOf, given };
}

describe("what is inside an agent's session", () => {
  it("is what a crewmate was given, the count of now, and the files it read", async () => {
    const { of, crewFile, contextUsageOf, given } = world();
    given(crewFile).opening(true, [{ from: { kind: "role" }, text: "Work." }]);
    given(crewFile).tools([{ name: "report", description: "Report.", way: "command" }]);
    writeFileSync(
      crewFile,
      line(CREW, 1, "user", "Do it") +
        line(CREW, 2, "assistant", [
          call("a", "Read", { file_path: "/copy/a.ts" }),
          call("b", "Read", { file_path: "b.ts" }),
          call("c", "Read", { file_path: "/copy/gone.ts" }),
          call("d", "Bash", { command: "cat /copy/d.ts" }),
        ]) +
        line(CREW, 3, "user", [answer("a", "1"), answer("b", "2"), answer("c", "no such file", true), answer("d", "3")]) +
        line(CREW, 4, "assistant", [call("e", "Read", { file_path: "/copy/a.ts" })], {
          input_tokens: 10,
          cache_read_input_tokens: 200,
          cache_creation_input_tokens: 3000,
          output_tokens: 40000,
        }) +
        line(CREW, 5, "user", [answer("e", "1")]),
    );
    contextUsageOf.mockResolvedValue(USAGE);
    expect(await of("t-1")).toMatchObject({
      session: CREW,
      opening: { at: at(0), preset: true, pieces: [{ text: "Work." }] },
      tools: [{ name: "report" }],
      usage: { ...USAGE, live: true },
      full: { tokens: 43210, at: at(4) },
      reads: [
        { path: "/copy/a.ts", times: 2, at: at(4), out: 0 },
        { path: "/copy/b.ts", times: 1, at: at(2), out: 0 },
      ],
    });
    expect(contextUsageOf).toHaveBeenCalledWith("t-1");
  });

  it("says of each file how much of the context it takes now: every reading that is still there, once", async () => {
    const { of, crewFile } = world();
    const text = (lines: number) => "1\tconst quiz = open(\"red\", 12);\n".repeat(lines);
    const took = (tokens: number) => ({ input_tokens: tokens, output_tokens: 100 });
    const read = (id: string, name: string) => call(id, "Read", { file_path: `/copy/${name}` });
    const system = (minute: number, more: object) => `${JSON.stringify({ uuid: `s-${minute}`, sessionId: CREW, timestamp: new Date(at(minute)).toISOString(), ...more })}\n`;
    const before =
      line(CREW, 1, "user", "Do it") +
      line(CREW, 2, "assistant", [read("a", "a.ts"), read("b", "b.ts"), read("c", "c.ts")], took(10_000)) +
      line(CREW, 3, "user", [answer("a", text(300)), answer("b", text(100)), answer("c", text(100))]);
    const after =
      line(CREW, 4, "assistant", [read("a2", "a.ts")], took(20_100)) +
      line(CREW, 5, "user", [answer("a2", text(300))]) +
      // The client wrote it a second time.
      line(CREW, 6, "user", [answer("a2", text(300))]) +
      line(CREW, 7, "assistant", "Done", took(26_200));
    writeFileSync(crewFile, before + after);
    const sizes = async () => (await of("t-1"))?.reads.map(({ path, times, tokens, out }) => [path, times, tokens, out]);
    expect(await sizes()).toEqual([
      ["/copy/a.ts", 2, 12_000, 0],
      ["/copy/b.ts", 1, 2_000, 0],
      ["/copy/c.ts", 1, 2_000, 0],
    ]);

    const fold = system(8, { type: "system", subtype: "compact_boundary", compactMetadata: { preTokens: 26_300, postTokens: 9_000 } });
    const back = system(9, { type: "attachment", attachment: { type: "file", filename: "/copy/b.ts", content: { type: "text", file: { filePath: "/copy/b.ts", content: text(100) } } } });
    writeFileSync(
      crewFile,
      before +
        after +
        fold +
        back +
        line(CREW, 10, "assistant", [read("a3", "a.ts")], took(9_000)) +
        line(CREW, 11, "user", [answer("a3", text(300))]) +
        line(CREW, 12, "assistant", "Done", took(15_100)),
    );
    expect(await sizes()).toEqual([
      ["/copy/a.ts", 3, 6_000, 2],
      // Claude Code gave it back by itself.
      ["/copy/b.ts", 1, expect.closeTo(2_000, -3), 0],
      ["/copy/c.ts", 1, 0, 1],
    ]);
  });

  it("is the last count of one that does not run, and nothing of one that kept nothing", async () => {
    const { of, mateFile, given } = world();
    given(mateFile(MATE)).usage(USAGE);
    writeFileSync(mateFile(MATE), line(MATE, 1, "user", "Hello"));
    expect(await of(FIRSTMATE_SESSION_ID)).toMatchObject({ usage: { at: at(0), live: false }, full: null, opening: null, told: [] });
    expect(await of("t-none")).toBeUndefined();
  });

  // The captain's ask: how full the context is, of any session that is opened.
  it("is counted now of one that runs, as it was last of one that ended, and never without a count", async () => {
    const { count, mateFile, crewFile, contextUsage, contextUsageOf, given } = world();
    given(crewFile).usage({ ...USAGE, total: 3 });
    contextUsageOf.mockResolvedValueOnce({ ...USAGE, total: 7 });
    expect(await count("t-1")).toEqual({ model: "opus", total: 7, max: 10 });
    expect(await count("t-1")).toEqual({ model: "opus", total: 3, max: 10 });
    writeFileSync(mateFile(ENDED), line(ENDED, 1, "user", "Look"));
    expect(await count(FIRSTMATE_SESSION_ID, ENDED)).toBeNull();
    given(mateFile(ENDED)).usage(USAGE);
    expect(await count(FIRSTMATE_SESSION_ID, ENDED)).toEqual({ model: "opus", total: 5, max: 10 });
    expect(contextUsage).not.toHaveBeenCalled();
    expect(await count("t-none")).toBeNull();
  });

  it("names the files a first mate read in its projects, as a command or a tool, and asks nothing of an ended one", async () => {
    const { of, mateFile, contextUsage } = world();
    const head = (path: string) => `project: QuizLab\npath: ${path}\nlines: 1-2 of 2\n1\tone\n2\ttwo`;
    writeFileSync(
      mateFile(ENDED),
      line(ENDED, 1, "user", "Look") +
        line(ENDED, 2, "assistant", [
          call("a", "mcp__crew__app_command", { command: "pomade-crew-project read --project QuizLab --path README.md" }),
          call("b", "mcp__crew__read_project_file", { project: "r-1", path: "src/a.ts" }),
          call("c", "mcp__crew__app_command", { command: "pomade-crew-project search --project QuizLab --names *.md" }),
        ]) +
        line(ENDED, 3, "user", [answer("a", head("README.md")), answer("b", head("src/a.ts")), answer("c", head("no.md"))]),
    );
    const inside = await of(FIRSTMATE_SESSION_ID, ENDED);
    expect(inside?.reads.map(({ path }) => path)).toEqual(["/ws/QuizLab/README.md", "/ws/QuizLab/src/a.ts"]);
    expect(contextUsage).not.toHaveBeenCalled();
  });
});
