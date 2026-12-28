/** No tool of the client's own writes in a folder the host locked (`readOnlyFolders.ts`), a helper's included. */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, expect, it } from "vitest";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import { nameReadOnlyFolders } from "../workspace/readOnlyFolders";
import { claudeReadOnlyHook, withShellLock } from "./claudeReadOnly";

afterEach(() => nameReadOnlyFolders(undefined));

const ask = (tool_name: string, tool_input: unknown) =>
  claudeReadOnlyHook("/work/copy")(
    { hook_event_name: "PreToolUse", tool_name, tool_input } as never,
    undefined,
    { signal: new AbortController().signal },
  );
const PROGRAMS = resolve("resources/axi-bin");
const lock = (shellPrograms = PROGRAMS, profile = "/data/copy.sb") =>
  nameReadOnlyFolders({
    lockOf: (path) => (path.startsWith("/notes/") ? "/notes" : undefined),
    shellLock: (cwd) => (cwd === "/work/copy" ? profile : undefined),
    shellPrograms,
  });

it("refuses every writing tool there, relative paths too, and lets reads and other files be", async () => {
  lock();
  for (const [tool, input] of [
    ["Write", { file_path: "/notes/rules.md" }],
    ["Edit", { file_path: "../../notes/rules.md" }],
    ["MultiEdit", { file_path: "/notes/rules.md" }],
    ["NotebookEdit", { notebook_path: "/notes/sums.ipynb" }],
  ] as const)
    expect(await ask(tool, input), tool).toMatchObject({
      hookSpecificOutput: {
        permissionDecision: "deny",
        permissionDecisionReason: expect.stringContaining("notes (/notes) is read-only"),
      },
    });
  expect(await ask("Read", { file_path: "/notes/rules.md" })).toEqual({});
  expect(await ask("Write", { file_path: "timer.ts" })).toEqual({});
});

it("has every session's commands go through the program that sets the lock, a person's own prefix included", () => {
  const env = { PATH: "/bin" };
  expect(withShellLock(env, "/work/copy")).toBe(env);
  lock();
  const locked = {
    CLAUDE_CODE_SHELL_PREFIX: join(PROGRAMS, "pomade-crew-shell"),
    INFINITARY_SHELL_LOCK: "/data/copy.sb",
  };
  expect(withShellLock(env, "/work/copy")).toMatchObject({ ...env, ...locked });
  expect(
    withShellLock({ ...env, CLAUDE_CODE_SHELL_PREFIX: "/own/prefix" }, "/work/copy"),
  ).toMatchObject(locked);
  expect(withShellLock(env, "/elsewhere")).toBe(env);
});

it("sets a session's own lock, wherever it works, and starts none that cannot have it", () => {
  const env = { PATH: "/bin" };
  expect(() => withShellLock(env, "/elsewhere", "/data/own.sb")).toThrow("cannot be locked");
  lock();
  for (const cwd of ["/work/copy", "/elsewhere"])
    expect(withShellLock(env, cwd, "/data/own.sb")).toMatchObject({
      CLAUDE_CODE_SHELL_PREFIX: join(PROGRAMS, "pomade-crew-shell"),
      INFINITARY_SHELL_LOCK: "/data/own.sb",
    });
  const empty = scratchDir("crew-shell-own-lock-");
  lock(empty);
  expect(() => withShellLock(env, "/elsewhere", "/data/own.sb")).toThrow("cannot be locked");
});

it("starts no session whose commands would run unlocked, unless nothing is locked", () => {
  const root = scratchDir("crew-shell-lock-");
  const [none, some] = [join(root, "none.sb"), join(root, "some.sb")];
  mkdirSync(join(root, "empty"));
  writeFileSync(none, "");
  writeFileSync(some, "(version 1)");
  const env = { PATH: "/bin" };
  lock(join(root, "empty"), some);
  expect(() => withShellLock(env, "/work/copy")).toThrow("cannot be locked");
  lock(join(root, "empty"), none);
  expect(withShellLock(env, "/work/copy")).toBe(env);
});
