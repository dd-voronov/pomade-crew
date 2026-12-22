import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vitest";

import { crewSettings } from "./crewFolder.ts";
import { tempFolder } from "./tasks.fixture.ts";

it("is made once, git does not see it, and a second start leaves its settings as they are", () => {
  const project = tempFolder();
  const git = (...args: string[]): string => execFileSync("git", ["-C", project, ...args], { encoding: "utf8" });
  git("init", "-q");
  expect(crewSettings(project)).toEqual({ ok: true, settings: { delivery: "local-only" } });
  expect(git("status", "--porcelain", "--untracked-files=all")).toBe("");
  const file = join(project, ".crew/settings.json");
  expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ delivery: "local-only" });
  const own = '{ "delivery": "direct-pr", "note": "mine" }';
  writeFileSync(file, own);
  writeFileSync(join(project, ".crew/.gitignore"), "*\n# mine\n");
  expect(crewSettings(project)).toEqual({ ok: true, settings: { delivery: "direct-pr" } });
  expect(readFileSync(file, "utf8")).toBe(own);
  expect(readFileSync(join(project, ".crew/.gitignore"), "utf8")).toBe("*\n# mine\n");
});

it.each([
  ["{}", { ok: true, settings: { delivery: "local-only" } }],
  ["{", { ok: false, reason: expect.stringContaining("cannot be read") }],
  ["[]", { ok: false, reason: expect.stringContaining("is not a JSON object") }],
  ['{ "delivery": "by-pigeon" }', { ok: false, reason: expect.stringContaining("one of local-only, direct-pr") }],
])("reads the settings %s", (text, expected) => {
  const project = tempFolder();
  mkdirSync(join(project, ".crew"));
  writeFileSync(join(project, ".crew/settings.json"), text);
  expect(crewSettings(project)).toEqual(expected);
});
