import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

import type { JsonValue } from "pomade-kit/protocol";

import { GENERAL_INSTRUCTIONS, KEEP_AWAKE } from "../../engine/fileSwitch.ts";
import { awakeSetting, firstMateIsOn, generalSetting } from "./fileSwitch.ts";
import { APP_SETTINGS, writeSessions } from "./sessions.ts";

let workspace = "";
let said: string[] = [];
let told = 0;
beforeEach(() => {
  workspace = mkdtempSync(join(tmpdir(), "crew-general-test-"));
  mkdirSync(join(workspace, "Apps/pomade-crew"), { recursive: true });
  [said, told] = [[], 0];
});
afterEach(() => rmSync(workspace, { recursive: true, force: true }));
const write = (text: string): void => writeFileSync(join(workspace, APP_SETTINGS), text);
const text = (): string => readFileSync(join(workspace, APP_SETTINGS), "utf8");
const made = () => {
  const { isOn, handlers } = generalSetting({ workspace, changed: () => void (told += 1), say: (words) => void said.push(words) });
  const call = async (method: string, params: JsonValue = null): Promise<JsonValue | undefined> => handlers[method]?.(params);
  return { isOn, call };
};

it("is on when nothing says otherwise, and is read anew each time", () => {
  const { isOn } = made();
  expect(isOn()).toBe(true);
  write('{ "sessions": "own" }');
  expect(isOn()).toBe(true);
  write('{ "generalInstructions": false }');
  expect(isOn()).toBe(false);
  write('{ "generalInstructions": true }');
  expect(isOn()).toBe(true);
  expect(said).toEqual([]);
});

it("is on where it can't be made sense of, and says so once", () => {
  const { isOn } = made();
  for (const [bad, why] of [['{ "generalInstructions": "off" }', '"generalInstructions" is "off", not true or false'], ["{ half", "it cannot be read"], ["[]", "it is not a JSON object"]] as const) {
    write(bad);
    said = [];
    expect([isOn(), isOn()], bad).toEqual([true, true]);
    expect(said, bad).toEqual([expect.stringContaining(why)]);
  }
});

it("is turned by the page, tells the others, and leaves the rest of the file as it was", async () => {
  const { isOn, call } = made();
  write('{ "crewmates": 2,\n   "sessions": "own", "mine": {"kept": [1, 2]} }\n');
  expect(await call(GENERAL_INSTRUCTIONS.set, { on: false })).toEqual({ on: false });
  expect(text()).toBe('{ "crewmates": 2,\n   "sessions": "own", "mine": {"kept": [1, 2]},\n  "generalInstructions": false }\n');
  expect([isOn(), told]).toEqual([false, 1]);
  await call(GENERAL_INSTRUCTIONS.set, { on: true });
  expect(text()).toBe('{ "crewmates": 2,\n   "sessions": "own", "mine": {"kept": [1, 2]},\n  "generalInstructions": true }\n');
  writeSessions(workspace, "terminals");
  expect(JSON.parse(text())).toEqual({ crewmates: 2, sessions: "terminals", mine: { kept: [1, 2] }, generalInstructions: true });
  expect(await call(GENERAL_INSTRUCTIONS.read)).toEqual({ on: true });
});

it("is written where there was no file, an empty one, or a value of another kind", async () => {
  const { call } = made();
  for (const before of [undefined, "{}\n", '{ "generalInstructions": null }', '{ "generalInstructions": {"a": "}"} }']) {
    rmSync(join(workspace, APP_SETTINGS), { force: true });
    if (before !== undefined) write(before);
    expect(await call(GENERAL_INSTRUCTIONS.set, { on: false }), before).toEqual({ on: false });
    expect(JSON.parse(text()), before).toEqual({ generalInstructions: false });
  }
});

it("leaves a file that can't be read to the Owner, and takes nothing but true and false", async () => {
  const { call } = made();
  write("{ half a file");
  await expect(call(GENERAL_INSTRUCTIONS.set, { on: false })).rejects.toThrow("was left as it is: it cannot be read");
  expect(text()).toBe("{ half a file");
  await expect(call(GENERAL_INSTRUCTIONS.set, { on: "off" })).rejects.toThrow("true or false");
  expect(told).toBe(0);
});

it("keeps each switch by its own key, and turns one alone", async () => {
  const given = { workspace, changed: () => void (told += 1), say: (words: string) => void said.push(words) };
  const [general, awake] = [generalSetting(given), awakeSetting(given)];
  write('{ "sessions": "own" }');
  expect([general.isOn(), awake.isOn()]).toEqual([true, true]);
  expect(await awake.handlers[KEEP_AWAKE.set]?.({ on: false })).toEqual({ on: false });
  expect(JSON.parse(text())).toEqual({ sessions: "own", keepAwake: false });
  expect([general.isOn(), awake.isOn(), told]).toEqual([true, false, 1]);
  write('{ "keepAwake": 1 }');
  expect(awake.isOn()).toBe(true);
  expect(said).toEqual([expect.stringContaining("the Mac is kept awake while the crew works")]);
});

it("leaves the First Mate off until the file says true", () => {
  const isOn = (): boolean => firstMateIsOn({ workspace, say: (words) => void said.push(words) });
  expect(isOn()).toBe(false);
  write('{ "sessions": "own" }');
  expect(isOn()).toBe(false);
  expect(said).toEqual([]);
  write('{ "firstMate": "yes" }');
  expect(isOn()).toBe(false);
  expect(said).toEqual([expect.stringContaining("the First Mate takes no messages")]);
  write('{ "firstMate": true }');
  expect(isOn()).toBe(true);
});
