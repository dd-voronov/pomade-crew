import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { programRules } from "./programRules.ts";

describe("how many parts a program may have before the Owner is asked", () => {
  let workspace = "";
  beforeEach(() => {
    workspace = mkdtempSync(join(tmpdir(), "crew-program-rules-"));
    mkdirSync(join(workspace, "Apps/pomade-crew"), { recursive: true });
  });
  afterEach(() => rmSync(workspace, { recursive: true, force: true }));
  const set = (text: string): void => writeFileSync(join(workspace, "Apps/pomade-crew/settings.json"), text);

  it("is 8 until the setting lifts the question, from the next start on", () => {
    const { freeParts } = programRules(workspace, () => {});
    expect(freeParts()).toBe(8);
    set(`{"crewmates": 6}`);
    expect(freeParts()).toBe(8);
    set(`{"programsWithoutAsking": true}`);
    expect(freeParts()).toBe(Infinity);
    set(`{"programsWithoutAsking": false}`);
    expect(freeParts()).toBe(8);
  });

  it("stays 8 for what it can't make sense of, said once", () => {
    const said: string[] = [];
    const { freeParts } = programRules(workspace, (words) => void said.push(words));
    set(`{"programsWithoutAsking": "yes"}`);
    expect([freeParts(), freeParts()]).toEqual([8, 8]);
    set("{");
    expect(freeParts()).toBe(8);
    expect(said).toHaveLength(2);
    expect(said[0]).toBe(`Apps/pomade-crew/settings.json: "programsWithoutAsking" is "yes", not true or false; programs of more than 8 parts ask first`);
  });
});
