// The lock is tried with the real `sandbox-exec`, on a program that opens whatever it is told to: what holds here holds
// for every tool of Claude Code's too. What its permissions add is tried by hand (`scripts/first-mate/ask.ts`).

import { spawnSync } from "node:child_process";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { describe, expect, it } from "vitest";

import { realOf } from "../engine/readOnlyFolders.ts";
import { tempFolder } from "../tasks.fixture.ts";
import { COPIES_FOLDER } from "./files.ts";
import { locked, readingOf } from "./readingLock.ts";

function world() {
  const root = realOf(tempFolder());
  const workspace = join(root, "ws (mine)");
  const at = (path: string): string => join(workspace, path);
  const put = (path: string, text = "secret"): void => {
    mkdirSync(dirname(at(path)), { recursive: true });
    writeFileSync(at(path), text);
  };
  for (const path of ["Projects/till/notes.md", "Projects/till-copy/notes.md", "Projects/quiz/notes.md", "Projects/loose/notes.md", "Recipes/rye.md", "Apps/pomade-crew/engine/g/talk.jsonl", "Apps/other/data.json", "Agents/claude/projects/talk.jsonl", "Agents/Crew-agent/login.json", "Agents/Crew-agent/projects/talk.jsonl", "Agents/Crew-agent/history.jsonl", "Recipes/.env", "Recipes/.env.local"]) put(path);
  put("Projects/till/.git/worktrees/till-copy/gitdir", `${at("Projects/till-copy/.git")}\n`);
  put("Projects/till/.git/worktrees/broken/HEAD", "");
  symlinkSync("../Projects/till", at("Recipes/link"));
  // The project itself is a link.
  mkdirSync(at("Linked"));
  symlinkSync("../Projects/quiz", at("Linked/quiz"));
  const project = (id: string, path: string) => ({ id, name: id, root: path });
  const groups = [{ id: "g", name: "G", projects: [project("till", "Projects/till"), project("quiz", "Linked/quiz"), project("gone", "Projects/gone")] }];
  const reading = readingOf(workspace, groups, "darwin");
  if (!reading) throw new Error("no lock");
  const run = locked({ program: "/bin/sh", env: { PATH: "/usr/bin:/bin" } }, ["-c"], { ...reading, login: at("Agents/Crew-agent") });
  /** Whether a program under the lock can do this. */
  const can = (command: string): boolean => {
    const [flag = "", profile = "", program = ""] = run.args;
    return spawnSync(run.claude.program, [flag, profile, program, "-c", command], { cwd: run.cwd }).status === 0;
  };
  return { workspace, at, put, groups, run, can };
}

it("shuts the groups' projects by any way to them, their working copies, and where the crew's and the agents' talks lie", () => {
  const { can } = world();
  for (const path of ["Projects/till/notes.md", "Recipes/link/notes.md", "PROJECTS/Till/notes.md", "Recipes/../Projects/till/notes.md", "Projects/till-copy/notes.md", "Projects/quiz/notes.md", "Linked/quiz/notes.md", "Apps/pomade-crew/engine/g/talk.jsonl", "Agents/claude/projects/talk.jsonl", "Agents/Crew-agent/projects/talk.jsonl", "Agents/Crew-agent/history.jsonl", "Recipes/.env", "Recipes/.env.local"]) expect([path, can(`cat '${path}'`)]).toEqual([path, false]);
  expect(can("ls Projects/till")).toBe(false);
  expect(can("grep -r secret Projects/till")).toBe(false);
});

it("leaves the rest of the workspace to read, the names of the projects too, and the login to Claude Code", () => {
  const { can } = world();
  for (const path of ["Recipes/rye.md", "Projects/loose/notes.md", "Apps/other/data.json", "Agents/Crew-agent/login.json"]) expect([path, can(`cat '${path}'`)]).toEqual([path, true]);
  expect(can("ls Projects Agents")).toBe(true);
  expect(can("echo new > Agents/Crew-agent/login.json")).toBe(true);
});

it("opens single files in a closed folder, and nothing beside them", () => {
  const { at, groups, put, workspace } = world();
  const files = COPIES_FOLDER;
  const mine = 'Bread "new" (2) [old] é.txt';
  for (const path of [`${files}/${mine}`, `${files}/other.txt`, `${files}/.env.txt`, "Apps/pomade-crew/first-mate/CAPTAIN.md", "Apps/pomade-crew/settings.json", "Apps/pomade-crew/tasks/p/task.json"]) put(path);
  symlinkSync(at("Apps/pomade-crew/first-mate/CAPTAIN.md"), at(`${files}/link.md`));
  const reading = readingOf(workspace, groups, "darwin");
  if (!reading) throw new Error("no lock");
  // The way a conversation's copies are given to it, and one that was put in the place of a copy since.
  const { claude, args, cwd } = locked({ program: "/bin/sh", env: { PATH: "/usr/bin:/bin" } }, ["-c"], { ...reading, open: [realOf(at(`${files}/${mine}`)), at(`${files}/link.md`)], login: at("Agents/Crew-agent") });
  const can = (command: string): boolean => spawnSync(claude.program, [...args.slice(0, 3), "-c", command], { cwd }).status === 0;
  // A refusal of Claude Code's own would hold for the open file too.
  expect(args.at(-1)).not.toContain("Apps/pomade-crew");
  expect(can(`cat '${files}/${mine}'`)).toBe(true);
  expect(can(`realpath '${files}/${mine}'`)).toBe(true);
  for (const command of [
    `cat ${files}/other.txt`,
    `cat ${files}/.env.txt`,
    `cat ${files}/link.md`,
    `ls ${files}`,
    "ls Apps/pomade-crew/first-mate",
    "ls Apps/pomade-crew",
    "cat Apps/pomade-crew/first-mate/CAPTAIN.md",
    "cat Apps/pomade-crew/settings.json",
    "cat Apps/pomade-crew/tasks/p/task.json",
    "cat Apps/pomade-crew/engine/g/talk.jsonl",
    `echo x > '${files}/${mine}'`,
  ])
    expect([command, can(command)]).toEqual([command, false]);
});

it("has nothing written in the workspace", () => {
  const { can } = world();
  for (const command of ["echo x > Recipes/new.md", "echo x >> Recipes/rye.md", "rm Recipes/rye.md", "mkdir New", "mv Recipes Bread", "echo x > Projects/till/new.md"]) expect([command, can(command)]).toEqual([command, false]);
});

describe("Claude Code under it", () => {
  it("is in the workspace with three tools that read, and refuses what it is not asked to allow", () => {
    const { run, workspace } = world();
    expect(run.cwd).toBe(workspace);
    expect(run.args.slice(run.args.indexOf("--tools"))).toEqual(["--tools", "Read,Glob,Grep", "--settings", expect.any(String)]);
    expect(run.args.at(-1)).toContain("Apps/pomade-crew/**");
    const { permissions, autoMemoryEnabled } = JSON.parse(run.args.at(-1) ?? "") as { autoMemoryEnabled: boolean; permissions: { defaultMode: string; deny: string[]; allow?: string[] } };
    expect({ mode: permissions.defaultMode, allow: permissions.allow, autoMemoryEnabled }).toEqual({ mode: "dontAsk", allow: undefined, autoMemoryEnabled: false });
    expect(permissions.deny[0]).toMatch(/^Read\(\/\/.*\/ws \\\(mine\\\)\/Agents\/Crew-agent\/\*\*\)$/);
  });
});

it("holds nothing but on a Mac", () => {
  const { workspace, groups } = world();
  expect(readingOf(workspace, groups, "linux")).toBeUndefined();
});
