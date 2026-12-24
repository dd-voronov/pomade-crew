import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { SavedHooks } from "@shared/hooks";
import { afterEach, describe, expect, it } from "vitest";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import { nameHostClaudeFolder } from "../claude/hostFolder";
import { HomeHooks } from "./homeHooks";
import { hostHookRuns } from "./hostHooks";

describe("the hooks of the folder the host names", () => {
  afterEach(() => nameHostClaudeFolder(undefined));
  const settings = (hooks: unknown) => {
    const folder = scratchDir("crew-host-hooks-");
    writeFileSync(join(folder, "settings.json"), JSON.stringify({ hooks }));
    return folder;
  };
  const command = (words: string, more = {}) => ({ type: "command", command: words, ...more });

  it("are the only ones that run, as written, whatever was turned on before", () => {
    const folder = settings({
      PreToolUse: [{ matcher: "Bash", hooks: [command("node ~/check.js", { timeout: 5 })] }],
    });
    const approved = {
      id: "project-1",
      source: "project",
      event: "PreToolUse",
      matcher: "",
      command: "true",
      timeout: 60,
      files: [],
      parts: ["true"],
      project: { id: "quizlab", name: "QuizLab" },
      fingerprint: "x",
    };
    const hooks = new HomeHooks({
      saved: {
        get: () => ({ enabled: true, approved: [approved] }) as unknown as SavedHooks,
        set: () => {},
      },
      copies: scratchDir("crew-host-copies-"),
      home: "/Users/me",
      projects: () => [],
      now: () => 0,
    });
    expect(hooks.runsFor("quizlab").map(({ id }) => id)).toEqual(["project-1"]);
    nameHostClaudeFolder(folder);
    expect(hooks.runsFor("quizlab")).toEqual([
      {
        id: expect.any(String),
        name: "node ~/check.js",
        event: "PreToolUse",
        matcher: "Bash",
        timeout: 5,
        parts: ["node ~/check.js"],
        files: [],
      },
    ]);
  });

  it("leaves out one that cannot run, and says so once until the file changes", () => {
    const said: string[] = [];
    const note = (line: string) => void said.push(line);
    const folder = settings({
      Stop: [{ hooks: [command("true")] }],
      PreToolUse: [{ matcher: "(", hooks: [command("true")] }, { hooks: [{ type: "prompt" }] }],
      PostToolUse: [{ hooks: [command("echo done")] }],
    });
    const read = () => hostHookRuns(folder, "/Users/me", note).map(({ name }) => name);
    expect(read()).toEqual(["echo done"]);
    expect(read()).toEqual(["echo done"]);
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("Stop is not a moment");
    expect(said[0]).toContain("not a regular expression");
    expect(said[0]).toContain("type prompt");
    writeFileSync(join(folder, "settings.json"), "{");
    expect(read()).toEqual([]);
    expect(said[1]).toContain("it is not JSON");
    expect(hostHookRuns(scratchDir("crew-host-none-"), "/Users/me", note)).toEqual([]);
    expect(said).toHaveLength(2);
  });
});
