import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { tempFolder } from "../tasks.fixture.ts";
import { putFoldSettings, SETTINGS_FILE, withFoldSettings } from "./foldSettings.ts";

type Hooks = Record<string, { matcher?: string; hooks: { command: string }[] }[]>;
const hooksOf = (settings: Record<string, unknown>): Hooks => settings.hooks as Hooks;

describe("the hooks of a Group Leader's folder", () => {
  it("run at each moment of a fold, and stand once however often they are put there", () => {
    const once = withFoldSettings({});
    expect(withFoldSettings(once)).toEqual(once);
    expect(Object.keys(hooksOf(once))).toEqual(["PreCompact", "SessionStart", "PostCompact"]);
    expect(hooksOf(once).SessionStart?.[0]?.matcher).toBe("compact");
    expect(once.precomputeCompactionEnabled).toBe(false);
  });

  it("leave what a person put there", () => {
    const theirs = { hooks: [{ type: "command", command: "say done" }] };
    const { model, hooks } = withFoldSettings({ model: "opus", hooks: { Stop: [theirs], PostCompact: [theirs] } }) as { model: string; hooks: Hooks };
    expect(model).toBe("opus");
    expect(hooks.Stop).toEqual([theirs]);
    expect(hooks.PostCompact).toHaveLength(2);
    expect(hooks.PostCompact?.[0]).toEqual(theirs);
  });

  it("leave a file they cannot read as it is", () => {
    const folder = tempFolder();
    const file = join(folder, SETTINGS_FILE);
    mkdirSync(join(folder, ".claude"));
    writeFileSync(file, "{ not json");
    const said: string[] = [];
    putFoldSettings(folder, (words) => said.push(words));
    expect(readFileSync(file, "utf8")).toBe("{ not json");
    expect(said).toHaveLength(1);
  });

  it("run Pomade's command where there is one, and nothing elsewhere", () => {
    const home = tempFolder();
    mkdirSync(join(home, "bin"));
    writeFileSync(join(home, "bin/pomade-crew-fold"), '#!/bin/sh\necho "at $1"\n');
    chmodSync(join(home, "bin/pomade-crew-fold"), 0o755);
    const command = hooksOf(withFoldSettings({})).PreCompact?.[0]?.hooks[0]?.command ?? "";
    const run = (env: Record<string, string>): string => execFileSync("/bin/sh", ["-c", command], { env, encoding: "utf8" });
    expect(run({ POMADE_HOME: home })).toBe("at before\n");
    expect(run({ POMADE_HOME: join(home, "gone") })).toBe("");
    expect(run({})).toBe("");
  });
});
