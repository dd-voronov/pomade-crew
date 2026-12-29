import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { JsonValue } from "pomade-kit/protocol";

import { type CrewLimits, LIMIT_DEFAULTS, LIMIT_METHODS } from "../../engine/limits.ts";
import { limitSettings } from "./limits.ts";
import { APP_SETTINGS } from "./sessions.ts";

let workspace = "";
let said: string[] = [];
let told = 0;
beforeEach(() => {
  workspace = mkdtempSync(join(tmpdir(), "crew-limits-test-"));
  mkdirSync(join(workspace, "Apps/pomade-crew"), { recursive: true });
  [said, told] = [[], 0];
});
afterEach(() => rmSync(workspace, { recursive: true, force: true }));
const write = (text: string): void => writeFileSync(join(workspace, APP_SETTINGS), text);
const text = (): string => readFileSync(join(workspace, APP_SETTINGS), "utf8");
const made = () => {
  const limits = limitSettings({ workspace, changed: () => void (told += 1), say: (words) => void said.push(words) });
  return { ...limits, call: async (method: string, params: JsonValue = null): Promise<JsonValue | undefined> => limits.handlers[method]?.(params) };
};

describe("the limits in the settings file", () => {
  it("are Crew's own without one, and are read anew each time", async () => {
    const { read, call } = made();
    expect(read()).toEqual({ crewmates: 4, taskCostLimit: 50, leadCostLimit: 50, summaryPoint: "automatic" });
    write('{"sessions":"own","crewmates":2,"taskCostLimit":12.5,"leadCostLimit":200,"summaryPoint":150000}');
    expect(await call(LIMIT_METHODS.read)).toEqual({ crewmates: 2, taskCostLimit: 12.5, leadCostLimit: 200, summaryPoint: 150_000 });
    write('{"taskCostLimit":"none","leadCostLimit":"none","summaryPoint":"model"}');
    expect(read()).toEqual({ crewmates: 4, taskCostLimit: "none", leadCostLimit: "none", summaryPoint: "model" });
    expect(said).toEqual([]);
  });

  it.each([
    ["crewmates", [0, 1.5, "6", true]],
    ["taskCostLimit", [0, -5, 1.005, "50", "off", false]],
    ["leadCostLimit", [0, -5, 1.005, "50", "off", false]],
    ["summaryPoint", [250_000, "300000", "never", 0]],
  ] as [keyof CrewLimits, JsonValue[]][])("%s is Crew's own where it makes no sense, which is said once, and is refused from a page", async (key, wrong) => {
    const { read, call } = made();
    for (const value of wrong) {
      write(JSON.stringify({ [key]: value }));
      said = [];
      expect([read()[key], read()[key]]).toEqual([LIMIT_DEFAULTS[key], LIMIT_DEFAULTS[key]]);
      expect(said).toEqual([expect.stringContaining(`"${key}" is ${JSON.stringify(value)}, not `)]);
      const before = text();
      await expect(call(LIMIT_METHODS.set, { [key]: value })).rejects.toThrow(`"${key}" takes `);
      expect(text()).toBe(before);
    }
    write("{");
    expect(read()[key]).toBe(LIMIT_DEFAULTS[key]);
    expect(told).toBe(0);
  });

  it("hold as the file says them, also a number of agents no page may set", async () => {
    const { read, call } = made();
    write('{"crewmates":1500}');
    expect([read().crewmates, said]).toEqual([1500, []]);
    await expect(call(LIMIT_METHODS.set, { crewmates: 1000 })).rejects.toThrow("at most 999");
    expect(await call(LIMIT_METHODS.set, { crewmates: 999 })).toMatchObject({ crewmates: 999 });
  });

  it("are changed one by one, and the rest of the file stays as it was", async () => {
    const { call, onChange } = made();
    let heard = 0;
    const end = onChange(() => void (heard += 1));
    write('{ "crewmates": 4,\n   "sessions": "own" }\n');
    expect(await call(LIMIT_METHODS.set, { crewmates: 6 })).toEqual({ crewmates: 6, taskCostLimit: 50, leadCostLimit: 50, summaryPoint: "automatic" });
    expect(text()).toBe('{ "crewmates": 6,\n   "sessions": "own" }\n');
    await call(LIMIT_METHODS.set, { taskCostLimit: 12.5 });
    await call(LIMIT_METHODS.set, { taskCostLimit: "none" });
    await call(LIMIT_METHODS.set, { summaryPoint: 400_000 });
    await call(LIMIT_METHODS.set, { leadCostLimit: 200 });
    expect(text()).toBe('{ "crewmates": 6,\n   "sessions": "own",\n  "taskCostLimit": "none",\n  "summaryPoint": 400000,\n  "leadCostLimit": 200 }\n');
    end();
    await call(LIMIT_METHODS.set, { taskCostLimit: 75 });
    expect(JSON.parse(text())).toMatchObject({ taskCostLimit: 75 });
    expect([told, heard]).toEqual([6, 5]);
  });

  it("stay as they are when the file can't be read, or something else is asked", async () => {
    const { call } = made();
    for (const params of [null, {}, [1], { speed: 3 }, { crewmates: 3, speed: 3 }] as JsonValue[]) await expect(call(LIMIT_METHODS.set, params)).rejects.toThrow(/Give one or more|no limit/);
    write("{ half a file");
    await expect(call(LIMIT_METHODS.set, { crewmates: 3 })).rejects.toThrow("was left as it is: it cannot be read");
    expect([text(), told]).toEqual(["{ half a file", 0]);
  });
});

describe("the limits as the engines have them", () => {
  it("are the same for every group, whoever changes them, and each engine hears", () => {
    const { forEngine } = made();
    const [apps, shops] = [forEngine(() => "Apps"), forEngine(() => "Shops")];
    const heard: string[] = [];
    apps.onChange(() => void heard.push("Apps"));
    shops.onChange(() => void heard.push("Shops"));
    expect(apps.now()).toEqual({ taskCost: { usd: 50 }, leadCost: { usd: 50 }, summaryPoint: "automatic" });
    apps.save({ taskCost: { usd: 19.999 } });
    shops.save({ leadCost: { usd: 200 }, summaryPoint: 400_000 });
    expect(shops.now()).toEqual({ taskCost: { usd: 20 }, leadCost: { usd: 200 }, summaryPoint: 400_000 });
    expect(apps.now()).toEqual(shops.now());
    shops.save({ taskCost: { none: true } });
    expect(apps.now().taskCost).toEqual({ none: true });
    expect([heard, told]).toEqual([["Apps", "Shops", "Apps", "Shops", "Apps", "Shops"], 3]);
  });

  it("take what a group's engine kept before, where nobody chose yet", () => {
    const { forEngine, read } = made();
    write('{"sessions":"own","taskCostLimit":75}');
    forEngine(() => "Apps").had({});
    expect([text(), said]).toEqual(['{"sessions":"own","taskCostLimit":75}', []]);
    forEngine(() => "Apps").had({ taskCost: { usd: 10 }, summaryPoint: 150_000 });
    forEngine(() => "Shops").had({ taskCost: { none: true }, summaryPoint: "model" });
    expect(read()).toMatchObject({ taskCostLimit: 75, summaryPoint: 150_000 });
    expect(said).toEqual(["Apps: its own limits hold for all groups from now on: summaryPoint 150000"]);
  });
});
