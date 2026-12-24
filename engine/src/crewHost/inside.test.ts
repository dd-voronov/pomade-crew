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
  const { of } = insideSessions({
    paths,
    tasks: { get: (id: string) => (id === "t-1" ? { id, sessionFile: CREW, worktreeDir: "/copy" } : undefined) },
    repos: { list: () => [{ id: "r-1", name: "QuizLab", path: "/ws/QuizLab" }] },
    firstmate: { sessionFile: () => mateFile(MATE), contextUsage },
    supervisor: { contextUsageOf },
  } as unknown as Parameters<typeof insideSessions>[0]);
  const given = (file: string) => new GivenRecord(() => file, () => at(0), () => {});
  return { of, mateFile, crewFile: join(crewDir, `${CREW}.jsonl`), contextUsage, contextUsageOf, given };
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
        { path: "/copy/a.ts", times: 2, at: at(4) },
        { path: "/copy/b.ts", times: 1, at: at(2) },
      ],
    });
    expect(contextUsageOf).toHaveBeenCalledWith("t-1");
  });

  it("is the last count of one that does not run, and nothing of one that kept nothing", async () => {
    const { of, mateFile, given } = world();
    given(mateFile(MATE)).usage(USAGE);
    writeFileSync(mateFile(MATE), line(MATE, 1, "user", "Hello"));
    expect(await of(FIRSTMATE_SESSION_ID)).toMatchObject({ usage: { at: at(0), live: false }, full: null, opening: null, told: [] });
    expect(await of("t-none")).toBeUndefined();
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
